// =====================================================================
// Motor das ocorrências — UM só motor usado pela API e pela semente.
// Aqui estão todas as regras do fluxo (spec 02 §4): criar, encaminhar,
// devolver, enviar equipa, progresso da equipa, informar estado, resolver,
// encerrar, arquivar, reabrir, notas e fotografias, e as vistorias às obras.
//
// Cada operação:
//   1. valida os dados recebidos (ErroHttp 400 com mensagem em português);
//   2. confirma que a ação é permitida (403 sem permissão / 409 estado errado);
//   3. grava tudo numa transação (ocorrência, histórico, equipa);
//   4. depois de gravado, cria as notificações e avisa os clientes por WebSocket
//      (a semente desliga este passo com opcoes.notificar = false);
//   5. devolve o detalhe completo da ocorrência (o mesmo de GET /api/ocorrencias/:id).
//
// "opcoes" (último parâmetro das funções públicas):
//   quando      'AAAA-MM-DD HH:MM:SS' a usar em vez de agora() (a semente reconstrói o passado)
//   notificar   false → não cria notificações nem envia avisos (por omissão: true)
//   semDetalhe  true  → devolve a linha da tabela em vez do detalhe (mais rápido, usado na semente)
//
// Com a extensão das fotografias e GPS (E2) desligada (CMM_MODULOS): o detalhe não mostra
// fotografias e as coordenadas GPS juntas ao «Cheguei ao local» são ignoradas.
// =====================================================================
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { umaLinha, todasLinhas, executar, transacao, marcadores } from '../bd/ligacao.js';
import { PASTA_UPLOADS, MODULOS } from '../config.js';
import {
  ESTADOS_OCORRENCIA, ESTADOS_EQUIPA, ESTADOS_ASSIDUIDADE, PRIORIDADES, CANAIS, TIPOS_VISTORIA,
  RESULTADOS_VISTORIA, SITUACOES_DERIVADAS, ESTADOS_DISPONIVEIS, HORA_LIMITE_ATRASO, normalizarFreguesia
} from '../constantes.js';
import {
  agora, hoje, horaAtual, ErroHttp, texto, inteiro, decimal, dataValida, dataCurta, dataLegivel, nomeCurto, somarMinutos,
  ehChave
} from '../utils.js';
import {
  podeVerOcorrencia, acoesPermitidas, temPapelParaAcao, chefesDaUnidade, unidadesDescendentes,
  nivelDoPerfil, ehUnidadeRecetora, unidadesRecetorasDe, filtroVisibilidade
} from './permissoes.js';
import { notificar, avisarAtualizacao } from './notificacoes.js';
import { aplicarResultadoVistoria, prepararObraParaVistoria, obterObra } from './obras.js';

// Prefixo do número de cada tipo de ocorrência.
const PREFIXOS = { queixa: 'OC', interna: 'OC', vistoria: 'VT', protecao_civil: 'PC' };

// Canal por omissão de cada tipo.
const CANAL_POR_OMISSAO = { queixa: 'presencial', interna: 'interno', protecao_civil: 'protecao_civil', vistoria: 'interno' };

// Estados em que o processo está fechado.
const ESTADOS_FECHADOS = ['encerrada', 'arquivada'];

// Ordem dos passos de cada elemento da equipa (só se pode avançar).
const ORDEM_EQUIPA = ['notificado', 'a_caminho', 'no_local', 'concluido'];

// Tamanho máximo de uma fotografia (depois de descodificada) e número máximo por ocorrência.
const MAX_FOTO_BYTES = 8 * 1024 * 1024;
const MAX_FOTOS_POR_OCORRENCIA = 20;

/** Ordenação por omissão das listas: urgentes e altas primeiro, depois as mais recentes. */
export const ORDEM_PADRAO =
  "CASE o.prioridade WHEN 'urgente' THEN 0 WHEN 'alta' THEN 1 ELSE 2 END, o.atualizada_em DESC, o.id DESC";

/** Ações aceites por executarAcao (e os sinónimos 'resolver', 'estado', 'notas', 'equipa'). */
export const ACOES = [
  'encaminhar', 'devolver', 'enviar_equipa', 'remover_membro', 'progresso', 'informar_estado',
  'marcar_resolvida', 'encerrar', 'arquivar', 'reabrir', 'nota', 'anexo'
];

// =====================================================================
// Funções base (numeração, histórico, estado)
// =====================================================================

/**
 * Próximo número livre para o prefixo e o ano: 'OC' → 'OC-2026-0007'.
 * A sequência é calculada a partir do maior número já existente, por isso
 * continua sempre depois dos números criados pela semente.
 * @param {'OC'|'VT'|'PC'} prefixo
 * @param {string} [ano] por omissão, o ano atual
 */
export function proximoNumero(prefixo, ano = hoje().slice(0, 4)) {
  const base = `${prefixo}-${ano}-`;
  const linha = umaLinha(
    'SELECT MAX(CAST(substr(numero, ?) AS INTEGER)) AS ultimo FROM ocorrencias WHERE numero LIKE ?',
    base.length + 1, `${base}%`
  );
  return `${base}${String((linha?.ultimo ?? 0) + 1).padStart(4, '0')}`;
}

/**
 * Acrescenta uma linha à linha do tempo da ocorrência.
 * @param {number} ocorrenciaId
 * @param {{funcionario_id?:number|null, acao:string, estado_anterior?:string|null, estado_novo?:string|null,
 *          unidade_de_id?:number|null, unidade_para_id?:number|null, mensagem?:string|null, criado_em?:string|null}} dados
 */
export function registarHistorico(ocorrenciaId, {
  funcionario_id = null, acao, estado_anterior = null, estado_novo = null,
  unidade_de_id = null, unidade_para_id = null, mensagem = null, criado_em = null
}) {
  executar(
    `INSERT INTO ocorrencia_historico
       (ocorrencia_id, funcionario_id, acao, estado_anterior, estado_novo, unidade_de_id, unidade_para_id, mensagem, criado_em)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ocorrenciaId, funcionario_id, acao, estado_anterior, estado_novo, unidade_de_id, unidade_para_id, mensagem, criado_em ?? agora()
  );
}

/** Linha da ocorrência ou ErroHttp(404). */
export function obterOcorrencia(id) {
  const n = inteiro(id);
  const oc = n === null ? null : umaLinha('SELECT * FROM ocorrencias WHERE id = ?', n);
  if (!oc) throw new ErroHttp(404, 'Ocorrência não encontrada.');
  return oc;
}

/**
 * Muda o estado da ocorrência e regista-o no histórico.
 * encerrada_em é preenchido ao encerrar/arquivar e limpo quando volta a abrir.
 * Atualiza também o objeto "oc" recebido.
 */
export function mudarEstado(oc, novoEstado, {
  funcionario_id = null, acao, mensagem = null, unidade_de_id = null, unidade_para_id = null, quando = null
} = {}) {
  const data = quando ?? agora();
  const encerradaEm = ESTADOS_FECHADOS.includes(novoEstado) ? data : null;
  executar('UPDATE ocorrencias SET estado = ?, atualizada_em = ?, encerrada_em = ? WHERE id = ?',
    novoEstado, data, encerradaEm, oc.id);
  registarHistorico(oc.id, {
    funcionario_id, acao, estado_anterior: oc.estado, estado_novo: novoEstado,
    unidade_de_id, unidade_para_id, mensagem, criado_em: data
  });
  oc.estado = novoEstado;
  oc.atualizada_em = data;
  oc.encerrada_em = encerradaEm;
  return oc;
}

// Marca a ocorrência como atualizada (para subir nas listas) sem mudar o estado.
function tocar(oc, quando) {
  executar('UPDATE ocorrencias SET atualizada_em = ? WHERE id = ?', quando, oc.id);
  oc.atualizada_em = quando;
}

// A equipa ativa deixa de estar ativa (fica no histórico). Devolve os ids de quem
// ainda não tinha concluído a sua parte (para serem avisados de que a tarefa terminou).
function desativarEquipa(ocorrenciaId, quando) {
  const porConcluir = todasLinhas(
    "SELECT funcionario_id FROM ocorrencia_equipa WHERE ocorrencia_id = ? AND ativo = 1 AND estado <> 'concluido'",
    ocorrenciaId
  ).map((l) => l.funcionario_id);
  executar('UPDATE ocorrencia_equipa SET ativo = 0, atualizado_em = ? WHERE ocorrencia_id = ? AND ativo = 1',
    quando, ocorrenciaId);
  return porConcluir;
}

// Ids das pessoas da equipa ativa.
function equipaAtiva(ocorrenciaId) {
  return todasLinhas('SELECT funcionario_id FROM ocorrencia_equipa WHERE ocorrencia_id = ? AND ativo = 1', ocorrenciaId)
    .map((l) => l.funcionario_id);
}

// O tipo de vistoria não tem coluna própria: está no assunto gerado pelo servidor
// ('<rótulo do tipo> — <designação da obra>', ex.: 'Vistoria de receção provisória — …').
// Também reconhece o formato antigo 'Vistoria (<rótulo>) — …' (bases de dados anteriores).
// Exportada porque o «Mapa do concelho» (rotas/mapa.js) também mostra o tipo de vistoria.
const ROTULOS_ANTIGOS_VISTORIA = { fiscalizacao: ['Fiscalização de obra'] };
export function tipoVistoriaDe(oc) {
  if (oc.tipo !== 'vistoria') return null;
  const assunto = String(oc.assunto);
  const par = Object.entries(TIPOS_VISTORIA).find(([chave, t]) =>
    [t.rotulo, ...(ROTULOS_ANTIGOS_VISTORIA[chave] ?? [])].some((rotulo) =>
      assunto.startsWith(`${rotulo} — `) || assunto.startsWith(`Vistoria (${rotulo})`)));
  return par ? par[0] : null;
}

// =====================================================================
// Consultas: resumo, detalhe e membros de uma unidade
// =====================================================================

/**
 * Lista ocorrências no formato "resumo" (spec 02 §6.4).
 * @param {string} whereSql  condição SQL CONSTANTE sobre o alias "o" (ex.: 'o.estado = ? AND o.unidade_atual_id = ?')
 * @param {Array} params     valores para os "?" da condição
 * @param {string} [ordem]   ORDER BY constante (por omissão ORDEM_PADRAO)
 * @param {number} [limite]  número máximo de linhas (por omissão 200; -1 = sem limite)
 * @param {number|null} [funcionarioId] para preencher "minha_participacao"
 */
export function listarResumo(whereSql = '1 = 1', params = [], ordem = ORDEM_PADRAO, limite = 200, funcionarioId = null) {
  const linhas = todasLinhas(
    `SELECT o.id, o.numero, o.tipo, o.assunto, o.categoria_id, c.nome AS categoria_nome, c.grupo AS categoria_grupo,
            o.prioridade, o.estado, o.morada, o.freguesia, o.latitude, o.longitude,
            o.unidade_atual_id, ua.sigla AS unidade_atual_sigla, o.unidade_origem_id, uo.sigla AS unidade_origem_sigla,
            o.criada_em, o.atualizada_em, o.previsao_conclusao, o.data_agendada, o.obra_id, o.resultado_vistoria,
            (SELECT COUNT(*) FROM ocorrencia_equipa e WHERE e.ocorrencia_id = o.id AND e.ativo = 1) AS equipa_total,
            (SELECT COUNT(*) FROM ocorrencia_equipa e WHERE e.ocorrencia_id = o.id AND e.ativo = 1
                AND e.estado = 'concluido') AS equipa_concluidos,
            me.estado AS minha_estado, me.ativo AS minha_ativo, me.visto_em AS minha_visto_em
     FROM ocorrencias o
     JOIN unidades ua ON ua.id = o.unidade_atual_id
     JOIN unidades uo ON uo.id = o.unidade_origem_id
     LEFT JOIN categorias c ON c.id = o.categoria_id
     LEFT JOIN ocorrencia_equipa me ON me.ocorrencia_id = o.id AND me.funcionario_id = ?
     WHERE ${whereSql}
     ORDER BY ${ordem}
     LIMIT ?`,
    funcionarioId, ...params, limite
  );
  return linhas.map((l) => {
    const { minha_estado, minha_ativo, minha_visto_em, ...resumo } = l;
    resumo.tipo_vistoria = tipoVistoriaDe(l);
    resumo.minha_participacao = minha_estado
      ? { estado: minha_estado, ativo: minha_ativo, visto_em: minha_visto_em }
      : null;
    return resumo;
  });
}

// ---------------------------------------------------------------------
// Vistas das listas (spec 02 §6.4) — usadas por GET /api/ocorrencias e pelo
// painel, para que os números do painel batam certo com as listas.
// ---------------------------------------------------------------------

/** Vistas possíveis da lista de ocorrências. */
export const VISTAS = ['caixa', 'triagem', 'acompanhamento', 'tarefas', 'todas'];

// Condição que não devolve nada (ex.: caixa de entrada de quem não chefia).
const NENHUMA = { sql: '0 = 1', params: [] };

/** Vista por omissão: chefes → caixa de entrada; recetores → triagem; restantes → as minhas tarefas. */
export function vistaPorOmissao(utilizador) {
  if (utilizador.permissoes.chefiar) return 'caixa';
  if (utilizador.permissoes.receber_queixas) return 'triagem';
  return 'tarefas';
}

/**
 * Condição SQL (alias "o") de uma vista, já combinada com a visibilidade do utilizador:
 *   caixa           ocorrências que estão nas unidades que chefio (não encerradas/arquivadas)
 *   triagem         registadas nas unidades recetoras a que pertenço/que gero (à espera de encaminhamento)
 *   acompanhamento  todas as que as minhas unidades recetoras registaram (qualquer estado)
 *   tarefas         sou elemento ATIVO da equipa e não está fechada; as resolvidas
 *                   ficam visíveis durante 24 h depois da última atualização
 *   todas           tudo o que posso ver
 * @param {string} vista uma de VISTAS
 * @param {object} utilizador
 * @returns {{sql:string, params:Array}}
 */
export function condicaoDaVista(vista, utilizador) {
  let condicao;
  const geridas = utilizador.unidades_geridas;
  const recetoras = ['triagem', 'acompanhamento'].includes(vista) ? unidadesRecetorasDe(utilizador) : [];

  if (vista === 'caixa') {
    condicao = geridas.length
      ? { sql: `o.unidade_atual_id IN (${marcadores(geridas.length)}) AND o.estado NOT IN ('encerrada', 'arquivada')`, params: geridas }
      : NENHUMA;
  } else if (vista === 'triagem') {
    condicao = recetoras.length
      ? { sql: `o.estado = 'registada' AND o.unidade_origem_id IN (${marcadores(recetoras.length)})`, params: recetoras }
      : NENHUMA;
  } else if (vista === 'acompanhamento') {
    condicao = recetoras.length
      ? { sql: `o.unidade_origem_id IN (${marcadores(recetoras.length)})`, params: recetoras }
      : NENHUMA;
  } else if (vista === 'tarefas') {
    condicao = {
      sql: `EXISTS (SELECT 1 FROM ocorrencia_equipa te
                    WHERE te.ocorrencia_id = o.id AND te.funcionario_id = ? AND te.ativo = 1
                      AND (o.estado NOT IN ('resolvida', 'encerrada', 'arquivada')
                           OR (o.estado = 'resolvida' AND MAX(te.atualizado_em, o.atualizada_em) >= ?)))`,
      params: [utilizador.id, somarMinutos(agora(), -24 * 60)]
    };
  } else if (vista === 'todas') {
    condicao = { sql: '1 = 1', params: [] };
  } else {
    throw new ErroHttp(400, `Vista inválida (use ${VISTAS.join(', ')}).`);
  }

  // Defesa extra: mesmo que uma vista mude no futuro, nunca mostra o que a pessoa não pode ver.
  const visivel = filtroVisibilidade(utilizador);
  return { sql: `${condicao.sql} AND ${visivel.sql}`, params: [...condicao.params, ...visivel.params] };
}

/**
 * "As minhas tarefas POR FAZER" — a MESMA definição no painel (minhas_tarefas), no
 * contador da lista (tarefas_por_fazer) e nos clientes: sou elemento ATIVO da equipa,
 * ainda não concluí a minha parte e a ocorrência está a decorrer.
 * (A vista "tarefas" mostra mais: também as que já concluí e, durante 24 h, as resolvidas.)
 * @returns {{sql:string, params:Array}} condição sobre o alias "o"
 */
export function condicaoTarefasPorFazer(funcionarioId) {
  return {
    sql: `EXISTS (SELECT 1 FROM ocorrencia_equipa pf
                  WHERE pf.ocorrencia_id = o.id AND pf.funcionario_id = ? AND pf.ativo = 1 AND pf.estado <> 'concluido')
           AND o.estado IN ('encaminhada', 'atribuida', 'em_curso', 'em_espera')`,
    params: [funcionarioId]
  };
}

/** Número de tarefas por fazer da pessoa (ver condicaoTarefasPorFazer). */
export function contarTarefasPorFazer(funcionarioId) {
  const c = condicaoTarefasPorFazer(funcionarioId);
  return umaLinha(`SELECT COUNT(*) AS n FROM ocorrencias o WHERE ${c.sql}`, ...c.params).n;
}

/**
 * Número de ocorrências por estado que cumprem a condição (alias "o").
 * Devolve sempre todos os estados: { registada: 0, encaminhada: 3, ... }.
 */
export function contarPorEstado(whereSql = '1 = 1', params = []) {
  const contagens = Object.fromEntries(Object.keys(ESTADOS_OCORRENCIA).map((e) => [e, 0]));
  const linhas = todasLinhas(`SELECT o.estado, COUNT(*) AS n FROM ocorrencias o WHERE ${whereSql} GROUP BY o.estado`, ...params);
  for (const l of linhas) contagens[l.estado] = l.n;
  return contagens;
}

/**
 * Regista que o elemento da equipa abriu a tarefa (visto_em), se ainda não estava registado.
 * @returns {boolean} true se mudou alguma coisa
 */
export function marcarVisto(ocorrenciaId, funcionarioId, quando = null, opcoes = {}) {
  const { changes } = executar(
    `UPDATE ocorrencia_equipa SET visto_em = ?
     WHERE ocorrencia_id = ? AND funcionario_id = ? AND ativo = 1 AND visto_em IS NULL`,
    quando ?? agora(), ocorrenciaId, funcionarioId
  );
  if (changes && opcoes.notificar !== false) avisarAtualizacao('ocorrencia', ocorrenciaId);
  return changes > 0;
}

/**
 * Detalhe completo de uma ocorrência (spec 02 §6.4) com as ações permitidas ao utilizador.
 * Lança 403 se o utilizador não a puder ver.
 * @param {number} id
 * @param {object|null} utilizador  objeto de construirUtilizador (null = uso interno, sem verificações)
 * @param {{marcarVisto?:boolean}} [opcoes] marcarVisto: usado por GET /api/ocorrencias/:id
 */
export function carregarDetalhe(id, utilizador, opcoes = {}) {
  const oc = obterOcorrencia(id);
  if (utilizador && !podeVerOcorrencia(utilizador, oc)) {
    throw new ErroHttp(403, 'Não tem permissão para ver esta ocorrência.');
  }
  if (utilizador && opcoes.marcarVisto) marcarVisto(oc.id, utilizador.id);

  const [resumo] = listarResumo('o.id = ?', [oc.id], ORDEM_PADRAO, 1, utilizador?.id ?? null);
  const unidade = (uid) => umaLinha('SELECT id, sigla, nome FROM unidades WHERE id = ?', uid);

  const equipa = todasLinhas(
    `SELECT e.funcionario_id, f.nome, f.cargo, u.sigla AS unidade_sigla, f.telefone, e.estado, e.ativo,
            e.atribuido_em, e.visto_em, e.atualizado_em, e.instrucoes
     FROM ocorrencia_equipa e
     JOIN funcionarios f ON f.id = e.funcionario_id
     JOIN unidades u ON u.id = f.unidade_id
     WHERE e.ocorrencia_id = ?
     ORDER BY e.ativo DESC, e.atribuido_em, e.id`,
    oc.id
  );
  // Fotografias desligadas (E2): nem as fotografias nem as linhas «Fotografia adicionada».
  const historico = todasLinhas(
    `SELECT h.id, h.acao, h.mensagem, h.estado_anterior, h.estado_novo,
            ud.sigla AS unidade_de_sigla, up.sigla AS unidade_para_sigla, f.nome AS funcionario_nome, h.criado_em
     FROM ocorrencia_historico h
     LEFT JOIN unidades ud ON ud.id = h.unidade_de_id
     LEFT JOIN unidades up ON up.id = h.unidade_para_id
     LEFT JOIN funcionarios f ON f.id = h.funcionario_id
     WHERE h.ocorrencia_id = ?
     ORDER BY h.criado_em, h.id`,
    oc.id
  ).filter((h) => MODULOS.fotografias || h.acao !== 'anexo');
  const anexos = !MODULOS.fotografias ? [] : todasLinhas(
    `SELECT a.id, a.ficheiro, a.legenda, f.nome AS funcionario_nome, a.criado_em
     FROM ocorrencia_anexos a LEFT JOIN funcionarios f ON f.id = a.funcionario_id
     WHERE a.ocorrencia_id = ?
     ORDER BY a.criado_em, a.id`,
    oc.id
  ).map(({ ficheiro, ...a }) => ({ ...a, url: `/uploads/${ficheiro}` }));

  return {
    ...resumo,
    descricao: oc.descricao,
    canal: oc.canal,
    municipe_nome: oc.municipe_nome,
    municipe_contacto: oc.municipe_contacto,
    resposta_municipe: oc.resposta_municipe,
    resultado_vistoria: oc.resultado_vistoria,
    encerrada_em: oc.encerrada_em,
    criada_por: oc.criada_por,
    criada_por_nome: oc.criada_por ? umaLinha('SELECT nome FROM funcionarios WHERE id = ?', oc.criada_por)?.nome ?? null : null,
    unidade_atual: unidade(oc.unidade_atual_id),
    unidade_origem: unidade(oc.unidade_origem_id),
    obra: oc.obra_id ? umaLinha('SELECT id, codigo, designacao FROM obras WHERE id = ?', oc.obra_id) : null,
    equipa,
    historico,
    anexos,
    acoes_permitidas: utilizador ? acoesPermitidas(utilizador, oc) : []
  };
}

// Tarefas ativas (ainda não concluídas) das pessoas indicadas, mais recentes primeiro.
function tarefasAtivasPorPessoa(funcionarioIds) {
  const mapa = new Map();
  if (!funcionarioIds.length) return mapa;
  const linhas = todasLinhas(
    `SELECT e.funcionario_id, e.estado, e.atualizado_em, o.id AS ocorrencia_id, o.numero
     FROM ocorrencia_equipa e JOIN ocorrencias o ON o.id = e.ocorrencia_id
     WHERE e.ativo = 1 AND e.estado <> 'concluido'
       AND o.estado IN ('encaminhada', 'atribuida', 'em_curso', 'em_espera')
       AND e.funcionario_id IN (${marcadores(funcionarioIds.length)})
     ORDER BY e.atualizado_em DESC, e.id DESC`,
    ...funcionarioIds
  );
  for (const l of linhas) {
    if (!mapa.has(l.funcionario_id)) mapa.set(l.funcionario_id, []);
    mapa.get(l.funcionario_id).push(l);
  }
  return mapa;
}

// "Situação" mostrada ao chefe: registo de assiduidade do dia + tarefa em curso no terreno.
function calcularSituacao(registo, tarefas, ehHoje) {
  if (!registo) {
    const atrasado = ehHoje && horaAtual() > HORA_LIMITE_ATRASO;
    const s = SITUACOES_DERIVADAS.sem_registo;
    return {
      codigo: 'sem_registo', rotulo: atrasado ? s.rotulo_atraso : s.rotulo, cor: s.cor, detalhe: null,
      atrasado, disponivel: false, justificacao_pendente: false
    };
  }
  // Disponível = de serviço (ou serviço externo / piquete) e ainda não registou a saída.
  const disponivel = ESTADOS_DISPONIVEIS.includes(registo.estado) && !registo.hora_saida;
  const noTerreno = tarefas.find((t) => t.estado === 'a_caminho' || t.estado === 'no_local');
  if (ehHoje && disponivel && noTerreno) {
    const s = SITUACOES_DERIVADAS.no_terreno;
    return {
      codigo: 'no_terreno', rotulo: s.rotulo, cor: s.cor,
      detalhe: `${noTerreno.numero} — ${ESTADOS_EQUIPA[noTerreno.estado].rotulo.toLowerCase()}`,
      atrasado: false, disponivel: true, justificacao_pendente: false,
      // a tarefa em causa (a consola liga o detalhe a #/ocorrencias/:id)
      ocorrencia_id: noTerreno.ocorrencia_id, numero: noTerreno.numero
    };
  }
  // Justificação à espera da decisão da chefia: o chip mostra "Justificação pendente"
  // (o código continua a ser o estado guardado, para as contagens).
  if (registo.justificacao_estado === 'pendente') {
    const s = SITUACOES_DERIVADAS.justificacao_pendente;
    return {
      codigo: registo.estado, rotulo: s.rotulo, cor: s.cor, detalhe: 'Por decidir pela chefia',
      atrasado: false, disponivel, justificacao_pendente: true
    };
  }
  const info = ESTADOS_ASSIDUIDADE[registo.estado] ?? { rotulo: registo.estado, cor: '#94a3b8' };
  let detalhe = registo.observacoes ?? null;
  if (registo.hora_saida) detalhe = `Saída às ${registo.hora_saida}`;
  else if (registo.hora_entrada) detalhe = `Entrada às ${registo.hora_entrada}`;
  return { codigo: registo.estado, rotulo: info.rotulo, cor: info.cor, detalhe, atrasado: false, disponivel, justificacao_pendente: false };
}

/**
 * Membros da unidade e de todas as unidades abaixo dela, com o registo de
 * assiduidade do dia e a "situação" (spec 02 §5 e §6.3). Chefes primeiro.
 * @param {number} unidadeId
 * @param {string} [data] 'AAAA-MM-DD' (por omissão, hoje)
 * @returns {object[]} lista de objetos "membro"
 */
export function membrosDaUnidade(unidadeId, data = hoje()) {
  const ids = unidadesDescendentes(unidadeId);
  const linhas = todasLinhas(
    `SELECT f.id, f.nome, f.numero_mecanografico, f.cargo, f.perfil, f.unidade_id, u.sigla AS unidade_sigla,
            u.ordem AS unidade_ordem, f.trabalho_terreno, f.telefone,
            a.id AS registo_id, a.estado AS registo_estado, a.hora_entrada, a.hora_saida, a.justificacao,
            a.justificacao_estado, a.observacoes
     FROM funcionarios f
     JOIN unidades u ON u.id = f.unidade_id
     LEFT JOIN assiduidade a ON a.funcionario_id = f.id AND a.data = ?
     WHERE f.ativo = 1 AND f.unidade_id IN (${marcadores(ids.length)})`,
    data, ...ids
  );
  const tarefas = tarefasAtivasPorPessoa(linhas.map((l) => l.id));
  const ehHoje = data === hoje();

  const membros = linhas.map((l) => {
    const registo = l.registo_id ? {
      estado: l.registo_estado, hora_entrada: l.hora_entrada, hora_saida: l.hora_saida,
      justificacao: l.justificacao, justificacao_estado: l.justificacao_estado, observacoes: l.observacoes
    } : null;
    const minhas = tarefas.get(l.id) ?? [];
    return {
      id: l.id, nome: l.nome, numero_mecanografico: l.numero_mecanografico, cargo: l.cargo, perfil: l.perfil,
      unidade_id: l.unidade_id, unidade_sigla: l.unidade_sigla, trabalho_terreno: l.trabalho_terreno, telefone: l.telefone,
      registo,
      situacao: calcularSituacao(registo, minhas, ehHoje),
      tarefas_ativas: minhas.length,
      _ordem: [nivelDoPerfil(l.perfil), l.unidade_id === unidadeId ? 0 : 1, l.unidade_ordem]
    };
  });

  // Chefes primeiro, depois a própria unidade, depois as subunidades; dentro de cada grupo por nome.
  membros.sort((a, b) => {
    for (let i = 0; i < 3; i++) if (a._ordem[i] !== b._ordem[i]) return a._ordem[i] - b._ordem[i];
    return a.nome.localeCompare(b.nome, 'pt');
  });
  return membros.map(({ _ordem, ...m }) => m);
}

// =====================================================================
// Notificações pendentes (só enviadas depois de a transação ser gravada)
// =====================================================================

// Junta uma notificação à lista, excluindo quem fez a ação.
function juntarNotificacao(pendentes, ids, autorId, dados) {
  const destinatarios = [...new Set(ids.filter((id) => id && id !== autorId))];
  if (destinatarios.length) pendentes.push({ ids: destinatarios, dados });
}

/**
 * Texto curto da ocorrência para as notificações: 'Assunto — Morada' (ou só o assunto).
 * Nas vistorias não se repete o tipo nem a morada (a designação da obra já a costuma ter):
 * 'Vistoria de receção provisória — obra EMP-19/2026, 15/10/2026 às 10:30'.
 */
export function assuntoEMorada(oc) {
  if (oc.tipo === 'vistoria') {
    const tipo = TIPOS_VISTORIA[tipoVistoriaDe(oc)]?.rotulo ?? 'Vistoria';
    const obra = oc.obra_id ? umaLinha('SELECT codigo FROM obras WHERE id = ?', oc.obra_id) : null;
    const quando = oc.data_agendada ? `, ${dataLegivel(oc.data_agendada)}` : '';
    return obra ? `${tipo} — obra ${obra.codigo}${quando}` : `${tipo}${quando}`;
  }
  return oc.morada ? `${oc.assunto} — ${oc.morada}` : oc.assunto;
}

// Dados base de uma notificação sobre a ocorrência. As ocorrências de proteção civil
// são sempre de EXERCÍCIO (simulação): o título diz isso mesmo.
function dadosNotificacao(oc, titulo, mensagem, tipo = 'ocorrencia', urgente = 0) {
  const tituloFinal = oc.tipo === 'protecao_civil' && !titulo.startsWith('EXERCÍCIO') ? `EXERCÍCIO · ${titulo}` : titulo;
  return { tipo, titulo: tituloFinal, mensagem, ref_tipo: 'ocorrencia', ref_id: oc.id, urgente: urgente ? 1 : 0 };
}

// Avisa quem deixou de fazer parte da equipa (encaminhada, devolvida ou retirado pela chefia).
function notificarSaidaDaEquipa(pendentes, oc, ids, autorId, motivo) {
  juntarNotificacao(pendentes, ids, autorId,
    dadosNotificacao(oc, `Tarefa terminada: ${oc.numero}`, `${motivo} Já não precisa de intervir nesta ocorrência.`, 'tarefa'));
}

// Notificação "nova ocorrência encaminhada" para os chefes da unidade de destino.
function notificarEncaminhamento(pendentes, oc, autorId) {
  juntarNotificacao(pendentes, chefesDaUnidade(oc.unidade_atual_id), autorId,
    dadosNotificacao(oc, `Nova ocorrência encaminhada: ${oc.numero}`, assuntoEMorada(oc), 'ocorrencia', oc.prioridade === 'urgente'));
}

// Depois de gravar: cria as notificações e avisa os clientes ligados.
function despachar(pendentes, atualizacoes, ocorrenciaId, opcoes) {
  if (opcoes.notificar === false) return;
  for (const p of pendentes) notificar(p.ids, p.dados);
  avisarAtualizacao('ocorrencia', ocorrenciaId);
  for (const [recurso, id] of atualizacoes) avisarAtualizacao(recurso, id);
}

// Resultado final das funções públicas.
function resultado(ocorrenciaId, utilizador, opcoes) {
  return opcoes.semDetalhe ? obterOcorrencia(ocorrenciaId) : carregarDetalhe(ocorrenciaId, utilizador);
}

// =====================================================================
// Validações partilhadas
// =====================================================================

// Lê e valida os campos comuns de uma nova ocorrência.
function lerDadosOcorrencia(dados) {
  const assunto = texto(dados.assunto, 200);
  const descricao = texto(dados.descricao, 4000);
  if (!assunto) throw new ErroHttp(400, 'Indique o assunto.');
  if (!descricao) throw new ErroHttp(400, 'Descreva a ocorrência.');

  let categoria = null;
  if (texto(dados.categoria_id) !== null) {
    const cid = inteiro(dados.categoria_id);
    categoria = cid === null ? null : umaLinha('SELECT * FROM categorias WHERE id = ?', cid);
    if (!categoria) throw new ErroHttp(400, 'Categoria inválida.');
  }

  const prioridade = texto(dados.prioridade) ?? categoria?.prioridade_sugerida ?? 'normal';
  if (!ehChave(PRIORIDADES, prioridade)) throw new ErroHttp(400, 'Prioridade inválida.');

  const canal = texto(dados.canal);
  if (canal !== null && !ehChave(CANAIS, canal)) throw new ErroHttp(400, 'Canal de entrada inválido.');

  let freguesia = null;
  if (texto(dados.freguesia) !== null) {
    freguesia = normalizarFreguesia(dados.freguesia);
    if (!freguesia) throw new ErroHttp(400, 'Freguesia desconhecida.');
  }

  const latitude = decimal(dados.latitude);
  const longitude = decimal(dados.longitude);
  if ((latitude !== null && Math.abs(latitude) > 90) || (longitude !== null && Math.abs(longitude) > 180)) {
    throw new ErroHttp(400, 'Coordenadas inválidas.');
  }

  return {
    categoria, assunto, descricao, prioridade, canal, freguesia, latitude, longitude,
    morada: texto(dados.morada, 300),
    municipe_nome: texto(dados.municipe_nome, 150),
    municipe_contacto: texto(dados.municipe_contacto, 100)
  };
}

// Valida a lista de pessoas de uma equipa: têm de existir, estar ativas e
// pertencer às unidades que o chefe gere.
function validarPessoasDaEquipa(utilizador, funcionarioIds) {
  const lista = Array.isArray(funcionarioIds) ? funcionarioIds.map(inteiro) : [];
  const ids = [...new Set(lista)];
  if (!ids.length || ids.includes(null)) throw new ErroHttp(400, 'Selecione pelo menos uma pessoa para a equipa.');
  return ids.map((id) => {
    const pessoa = umaLinha('SELECT id, nome, unidade_id FROM funcionarios WHERE id = ? AND ativo = 1', id);
    if (!pessoa || !utilizador.unidades_geridas.includes(pessoa.unidade_id)) {
      throw new ErroHttp(400, 'Só pode enviar pessoas das unidades que chefia.');
    }
    return pessoa;
  });
}

// Junta pessoas à equipa (sem duplicar). Quem já esteve na equipa e foi retirado
// volta a ficar ativo na mesma linha. Devolve as pessoas realmente acrescentadas.
function adicionarPessoas(oc, pessoas, utilizador, instrucoes, quando) {
  const novos = [];
  for (const pessoa of pessoas) {
    const existente = umaLinha('SELECT id, ativo FROM ocorrencia_equipa WHERE ocorrencia_id = ? AND funcionario_id = ?',
      oc.id, pessoa.id);
    if (existente?.ativo) continue;
    if (existente) {
      executar(
        `UPDATE ocorrencia_equipa SET ativo = 1, estado = 'notificado', unidade_id = ?, atribuido_por = ?, instrucoes = ?,
                atribuido_em = ?, visto_em = NULL, atualizado_em = ? WHERE id = ?`,
        oc.unidade_atual_id, utilizador.id, instrucoes, quando, quando, existente.id
      );
    } else {
      executar(
        `INSERT INTO ocorrencia_equipa (ocorrencia_id, funcionario_id, unidade_id, estado, ativo, atribuido_por, instrucoes, atribuido_em, atualizado_em)
         VALUES (?, ?, ?, 'notificado', 1, ?, ?, ?, ?)`,
        oc.id, pessoa.id, oc.unidade_atual_id, utilizador.id, instrucoes, quando, quando
      );
    }
    novos.push(pessoa);
  }
  return novos;
}

// Texto do histórico quando se envia uma equipa.
function mensagemEquipa(pessoas, instrucoes) {
  const nomes = pessoas.map((p) => nomeCurto(p.nome)).join(', ');
  return `Equipa: ${nomes}.${instrucoes ? ` Instruções: ${instrucoes}` : ''}`;
}

// Notificação de tarefa para as pessoas acabadas de juntar à equipa.
function notificarTarefa(pendentes, oc, pessoas, autorId) {
  const titulo = oc.tipo === 'vistoria' ? `Vistoria agendada: ${oc.numero}` : `Nova tarefa: ${oc.numero}`;
  juntarNotificacao(pendentes, pessoas.map((p) => p.id), autorId,
    dadosNotificacao(oc, titulo, assuntoEMorada(oc), 'tarefa', ['alta', 'urgente'].includes(oc.prioridade)));
}

// Primeiro minuto em que se pode agendar: o próprio minuto de "quando" (sem os segundos).
function inicioDoMinuto(quando) {
  return `${quando.slice(0, 16)}:00`;
}

// Converte 'AAAA-MM-DD HH:MM' (ou com 'T' / segundos) em 'AAAA-MM-DD HH:MM:SS'.
function normalizarDataHora(valor) {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(valor ?? '').trim());
  if (!m || !dataValida(m[1]) || Number(m[2]) > 23 || Number(m[3]) > 59) return null;
  return `${m[1]} ${m[2]}:${m[3]}:${m[4] ?? '00'}`;
}

// Confirma que o utilizador pode fazer a ação: 403 (não pode ver / sem papel) ou 409 (estado errado).
function verificarAcao(utilizador, oc, acao) {
  if (!podeVerOcorrencia(utilizador, oc)) {
    throw new ErroHttp(403, 'Não tem permissão para aceder a esta ocorrência.');
  }
  if (acoesPermitidas(utilizador, oc).includes(acao)) return;
  if (temPapelParaAcao(utilizador, oc, acao)) {
    throw new ErroHttp(409, 'Esta ação não é possível no estado atual.');
  }
  throw new ErroHttp(403, 'Não tem permissão para esta operação.');
}

// =====================================================================
// Criação de ocorrências
// =====================================================================

// Unidade recetora onde o utilizador regista as queixas (a sua, ou a primeira que gere).
function unidadeRecetoraDoUtilizador(utilizador) {
  if (ehUnidadeRecetora(utilizador.unidade.id)) return utilizador.unidade.id;
  return unidadesRecetorasDe(utilizador)[0];
}

/**
 * Cria uma ocorrência. O tipo depende de quem a cria (spec 02 §4):
 *  - membro do SMPC          → 'protecao_civil' (PC-…), encaminhada ao destino ou ao próprio SMPC;
 *  - unidade recetora (GM…)  → 'queixa' (OC-…), 'registada' na triagem; com unidade_destino_id é logo encaminhada;
 *  - chefe de outra unidade  → 'interna' (OC-…), 'encaminhada' ao destino ou à própria unidade.
 * As vistorias NÃO se criam aqui: agendam-se em POST /api/obras/:id/vistorias (criarVistoria),
 * que confirma a unidade da obra e o estado (dados.tipo = 'vistoria' → 400).
 * @param {object} utilizador objeto de construirUtilizador
 * @param {{categoria_id?, assunto, descricao, morada?, freguesia?, latitude?, longitude?, prioridade?, canal?,
 *          municipe_nome?, municipe_contacto?, unidade_destino_id?, mensagem?}} dados
 * @param {{quando?:string, notificar?:boolean, semDetalhe?:boolean}} [opcoes]
 * @returns {object} detalhe da ocorrência criada
 */
export function criarOcorrencia(utilizador, dados = {}, opcoes = {}) {
  dados = dados ?? {};
  if (dados.tipo === 'vistoria') throw new ErroHttp(400, 'As vistorias agendam-se em /api/obras/:id/vistorias.');

  const p = utilizador.permissoes;
  if (!p.criar_ocorrencias) throw new ErroHttp(403, 'Não tem permissão para registar ocorrências.');
  const base = lerDadosOcorrencia(dados);
  const quando = opcoes.quando ?? agora();

  let destino = null;
  if (texto(dados.unidade_destino_id) !== null) {
    const did = inteiro(dados.unidade_destino_id);
    destino = did === null ? null : umaLinha('SELECT id, sigla FROM unidades WHERE id = ?', did);
    if (!destino) throw new ErroHttp(400, 'Unidade de destino inválida.');
  }

  // Tipo, unidades e estado inicial conforme o papel de quem cria.
  let tipo; let origemId; let atualId; let estado;
  if (p.protecao_civil) {
    tipo = 'protecao_civil'; origemId = utilizador.unidade.id; atualId = destino?.id ?? origemId; estado = 'encaminhada';
  } else if (p.receber_queixas) {
    tipo = 'queixa'; origemId = unidadeRecetoraDoUtilizador(utilizador); atualId = origemId; estado = 'registada';
  } else {
    tipo = 'interna'; origemId = utilizador.unidade.id; atualId = destino?.id ?? origemId; estado = 'encaminhada';
  }

  const pendentes = [];
  const id = transacao(() => {
    const numero = proximoNumero(PREFIXOS[tipo], quando.slice(0, 4));
    const { lastInsertRowid } = executar(
      `INSERT INTO ocorrencias (numero, tipo, categoria_id, assunto, descricao, morada, freguesia, latitude, longitude,
         prioridade, estado, canal, municipe_nome, municipe_contacto, unidade_origem_id, unidade_atual_id, criada_por,
         criada_em, atualizada_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      numero, tipo, base.categoria?.id ?? null, base.assunto, base.descricao, base.morada, base.freguesia,
      base.latitude, base.longitude, base.prioridade, estado, base.canal ?? CANAL_POR_OMISSAO[tipo],
      base.municipe_nome, base.municipe_contacto, origemId, atualId, utilizador.id, quando, quando
    );
    registarHistorico(lastInsertRowid, {
      funcionario_id: utilizador.id, acao: 'criada', estado_novo: estado,
      unidade_de_id: atualId !== origemId ? origemId : null, unidade_para_id: atualId, criado_em: quando
    });
    const oc = obterOcorrencia(lastInsertRowid);

    if (estado === 'encaminhada') notificarEncaminhamento(pendentes, oc, utilizador.id);
    // Queixa registada e logo encaminhada ("Registar e encaminhar").
    if (tipo === 'queixa' && destino) {
      acaoEncaminhar({ oc, u: utilizador, dados: { unidade_id: destino.id, mensagem: dados.mensagem }, quando, pendentes });
    }
    return oc.id;
  });

  despachar(pendentes, [], id, opcoes);
  return resultado(id, utilizador, opcoes);
}

/**
 * Agenda uma vistoria a uma obra (POST /api/obras/:id/vistorias). Cria uma ocorrência do
 * tipo 'vistoria' (VT-…) já 'atribuida' com a equipa escolhida; origem = atual = unidade do chefe.
 * Se a obra estiver 'em_curso' passa a 'aguarda_vistoria'. Requer permissoes.gerir_obras e que a
 * obra seja acompanhada por uma das unidades que o chefe gere (403); obra arquivada → 409;
 * data no passado → 400. As verificações estão AQUI (e não só na rota) porque a semente
 * também agenda vistorias por esta função.
 * @param {object} utilizador
 * @param {number} obraId
 * @param {{tipo_vistoria:string, data_agendada:'AAAA-MM-DD HH:MM', funcionario_ids:number[],
 *          instrucoes?:string, descricao?:string, prioridade?:string}} dados
 * @param {{quando?:string, notificar?:boolean, semDetalhe?:boolean}} [opcoes]
 * @returns {{obra:object, vistoria:object}} obra = linha da tabela obras; vistoria = detalhe
 */
export function criarVistoria(utilizador, obraId, dados = {}, opcoes = {}) {
  dados = dados ?? {};
  if (!utilizador.permissoes.gerir_obras) throw new ErroHttp(403, 'Não tem permissão para agendar vistorias.');
  const obra = obterObra(inteiro(obraId));
  if (!utilizador.unidades_geridas.includes(obra.unidade_id)) {
    throw new ErroHttp(403, 'Só pode agendar vistorias às obras acompanhadas pelas unidades que chefia.');
  }
  if (obra.estado === 'arquivada') throw new ErroHttp(409, 'Não é possível agendar vistorias a uma obra arquivada.');
  if (!ehChave(TIPOS_VISTORIA, dados.tipo_vistoria)) throw new ErroHttp(400, 'Tipo de vistoria inválido.');
  const tipoVistoria = TIPOS_VISTORIA[dados.tipo_vistoria];
  const quando = opcoes.quando ?? agora();
  const dataAgendada = normalizarDataHora(dados.data_agendada);
  if (!dataAgendada) throw new ErroHttp(400, 'Data/hora da vistoria inválida (use AAAA-MM-DD HH:MM).');
  if (dataAgendada < inicioDoMinuto(quando)) throw new ErroHttp(400, 'A data da vistoria não pode ser no passado.');
  const pessoas = validarPessoasDaEquipa(utilizador, dados.funcionario_ids);
  const prioridade = texto(dados.prioridade) ?? (dados.tipo_vistoria === 'seguranca' ? 'alta' : 'normal');
  if (!ehChave(PRIORIDADES, prioridade)) throw new ErroHttp(400, 'Prioridade inválida.');
  const instrucoes = texto(dados.instrucoes, 2000);
  const unidadeId = utilizador.unidade.id;

  const pendentes = [];
  const id = transacao(() => {
    const numero = proximoNumero('VT', quando.slice(0, 4));
    const assunto = `${tipoVistoria.rotulo} — ${obra.designacao}`.slice(0, 200);
    const descricao = texto(dados.descricao, 4000) ??
      `${tipoVistoria.rotulo} à obra ${obra.codigo} — ${obra.designacao}, agendada para ${dataLegivel(dataAgendada)}.`;
    const { lastInsertRowid } = executar(
      `INSERT INTO ocorrencias (numero, tipo, assunto, descricao, morada, freguesia, latitude, longitude, prioridade, estado,
         canal, unidade_origem_id, unidade_atual_id, criada_por, obra_id, data_agendada, criada_em, atualizada_em)
       VALUES (?, 'vistoria', ?, ?, ?, ?, ?, ?, ?, 'atribuida', 'interno', ?, ?, ?, ?, ?, ?, ?)`,
      numero, assunto, descricao, obra.morada, obra.freguesia, obra.latitude, obra.longitude, prioridade,
      unidadeId, unidadeId, utilizador.id, obra.id, dataAgendada, quando, quando
    );
    const oc = obterOcorrencia(lastInsertRowid);
    registarHistorico(oc.id, {
      funcionario_id: utilizador.id, acao: 'criada', estado_novo: 'atribuida', unidade_para_id: unidadeId,
      mensagem: `Vistoria agendada para ${dataLegivel(dataAgendada)}.`, criado_em: quando
    });
    const novos = adicionarPessoas(oc, pessoas, utilizador, instrucoes, quando);
    registarHistorico(oc.id, {
      funcionario_id: utilizador.id, acao: 'equipa_enviada', mensagem: mensagemEquipa(novos, instrucoes), criado_em: quando
    });
    prepararObraParaVistoria(obra.id, {
      funcionario_id: utilizador.id, quando,
      mensagem: `Vistoria agendada (${numero}): ${tipoVistoria.rotulo.toLowerCase()} em ${dataLegivel(dataAgendada)}.`
    });
    notificarTarefa(pendentes, oc, novos, utilizador.id);
    return oc.id;
  });

  despachar(pendentes, [['obra', obra.id]], id, opcoes);
  return { obra: obterObra(obra.id), vistoria: resultado(id, utilizador, opcoes) };
}

// =====================================================================
// Ações sobre uma ocorrência existente (cada uma recebe o "contexto")
//   ctx = { oc, u, dados, quando, pendentes, atualizacoes }
// =====================================================================

function acaoEncaminhar({ oc, u, dados, quando, pendentes }) {
  const destinoId = inteiro(dados.unidade_id);
  if (destinoId === null) throw new ErroHttp(400, 'Indique a unidade de destino.');
  const destino = umaLinha('SELECT id, sigla FROM unidades WHERE id = ?', destinoId);
  if (!destino) throw new ErroHttp(400, 'Unidade de destino inválida.');
  if (destino.id === oc.unidade_atual_id) throw new ErroHttp(400, 'A ocorrência já está nessa unidade.');

  const de = oc.unidade_atual_id;
  const saem = desativarEquipa(oc.id, quando); // a equipa anterior deixa de estar ativa
  // a previsão de conclusão era da unidade anterior: a nova unidade dará a sua
  executar('UPDATE ocorrencias SET unidade_atual_id = ?, previsao_conclusao = NULL WHERE id = ?', destino.id, oc.id);
  oc.unidade_atual_id = destino.id;
  oc.previsao_conclusao = null;
  mudarEstado(oc, 'encaminhada', {
    funcionario_id: u.id, acao: 'encaminhada', mensagem: texto(dados.mensagem),
    unidade_de_id: de, unidade_para_id: destino.id, quando
  });
  notificarEncaminhamento(pendentes, oc, u.id);
  notificarSaidaDaEquipa(pendentes, oc, saem, u.id, `A ocorrência foi encaminhada para ${destino.sigla}.`);
}

function acaoDevolver({ oc, u, dados, quando, pendentes }) {
  const motivo = texto(dados.motivo);
  if (!motivo) throw new ErroHttp(400, 'Indique o motivo da devolução.');
  const de = oc.unidade_atual_id;
  const saem = desativarEquipa(oc.id, quando);
  executar('UPDATE ocorrencias SET unidade_atual_id = ?, previsao_conclusao = NULL WHERE id = ?', oc.unidade_origem_id, oc.id);
  oc.unidade_atual_id = oc.unidade_origem_id;
  oc.previsao_conclusao = null;
  mudarEstado(oc, 'registada', {
    funcionario_id: u.id, acao: 'devolvida', mensagem: motivo, unidade_de_id: de, unidade_para_id: oc.unidade_origem_id, quando
  });
  juntarNotificacao(pendentes, [...chefesDaUnidade(oc.unidade_origem_id), oc.criada_por], u.id,
    dadosNotificacao(oc, `Ocorrência devolvida à triagem: ${oc.numero}`, motivo));
  notificarSaidaDaEquipa(pendentes, oc, saem, u.id, 'A ocorrência foi devolvida à triagem.');
}

function acaoEnviarEquipa({ oc, u, dados, quando, pendentes }) {
  const pessoas = validarPessoasDaEquipa(u, dados.funcionario_ids);
  const instrucoes = texto(dados.instrucoes, 2000);
  const novos = adicionarPessoas(oc, pessoas, u, instrucoes, quando);
  if (!novos.length) throw new ErroHttp(400, 'As pessoas selecionadas já fazem parte da equipa.');

  const mensagem = mensagemEquipa(novos, instrucoes);
  if (['encaminhada', 'em_espera'].includes(oc.estado)) {
    mudarEstado(oc, 'atribuida', { funcionario_id: u.id, acao: 'equipa_enviada', mensagem, quando });
  } else {
    registarHistorico(oc.id, { funcionario_id: u.id, acao: 'equipa_enviada', mensagem, criado_em: quando });
    tocar(oc, quando);
  }
  notificarTarefa(pendentes, oc, novos, u.id);
}

/**
 * Retira uma pessoa da equipa ativa. Depois conta quem fica:
 *  - ninguém e a equipa ainda não tinha terminado (equipa enviada / em curso) → volta a
 *    "encaminhada" (a chefia decide quem envia); em "em espera" continua à espera;
 *  - todos os que ficam já concluíram → "resolvida" (nas vistorias aplica o resultado à obra).
 * A pessoa retirada é avisada.
 */
function acaoRemoverMembro({ oc, u, dados, quando, pendentes, atualizacoes }) {
  const funcionarioId = inteiro(dados.funcionario_id);
  const linha = funcionarioId === null ? null : umaLinha(
    `SELECT e.id, e.estado, f.nome FROM ocorrencia_equipa e JOIN funcionarios f ON f.id = e.funcionario_id
     WHERE e.ocorrencia_id = ? AND e.funcionario_id = ? AND e.ativo = 1`,
    oc.id, funcionarioId
  );
  if (!linha) throw new ErroHttp(404, 'Esta pessoa não faz parte da equipa ativa.');
  executar('UPDATE ocorrencia_equipa SET ativo = 0, atualizado_em = ? WHERE id = ?', quando, linha.id);
  const mensagem = `Retirado(a) da equipa: ${linha.nome}.`;
  const restantes = umaLinha(
    `SELECT COUNT(*) AS total, COALESCE(SUM(estado = 'concluido'), 0) AS concluidos
     FROM ocorrencia_equipa WHERE ocorrencia_id = ? AND ativo = 1`, oc.id
  );
  if (restantes.total === 0 && ['atribuida', 'em_curso'].includes(oc.estado)) {
    mudarEstado(oc, 'encaminhada', { funcionario_id: u.id, acao: 'membro_removido', mensagem, quando });
  } else {
    registarHistorico(oc.id, { funcionario_id: u.id, acao: 'membro_removido', mensagem, criado_em: quando });
    tocar(oc, quando);
    if (restantes.total > 0 && restantes.concluidos === restantes.total && ESTADOS_DAS_TAREFAS.includes(oc.estado)) {
      concluirOcorrencia({ oc, u, quando, pendentes, atualizacoes });
    }
  }
  if (linha.estado !== 'concluido') {
    notificarSaidaDaEquipa(pendentes, oc, [funcionarioId], u.id, 'A chefia retirou-o(a) da equipa.');
  }
}

// Estados em que a equipa está a trabalhar (a ocorrência pode ficar "resolvida").
const ESTADOS_DAS_TAREFAS = ['atribuida', 'em_curso', 'em_espera'];

/**
 * Todos os elementos ativos da equipa concluíram: a ocorrência fica "resolvida"
 * (nas vistorias, com o resultado final aplicado à obra) e as chefias são avisadas.
 */
function concluirOcorrencia({ oc, u, quando, pendentes, atualizacoes }) {
  const vistoria = oc.tipo === 'vistoria' ? resultadoFinal(resultadosDaEquipa(oc.id)) : null;
  mudarEstado(oc, 'resolvida', {
    funcionario_id: u.id, acao: 'resolvida', quando,
    mensagem: `Todos os elementos da equipa concluíram o trabalho.${vistoria ? ` ${fraseResultadoFinal(vistoria)}` : ''}`
  });
  if (vistoria) resolverVistoria(oc, vistoria, u, quando, atualizacoes);
  juntarNotificacao(pendentes, chefesDaUnidade(oc.unidade_atual_id), u.id,
    dadosNotificacao(oc, `Trabalho concluído em ${oc.numero} — ocorrência pronta para encerramento`, oc.assunto));
}

// Texto da notificação ao chefe para cada passo do elemento da equipa.
const FRASES_PROGRESSO = { a_caminho: 'está a caminho', no_local: 'chegou ao local', concluido: 'concluiu o trabalho' };
const ACOES_PROGRESSO = { a_caminho: 'a_caminho', no_local: 'no_local', concluido: 'trabalho_concluido' };

// Coordenadas que a app junta ao «Cheguei ao local»: '(GPS: 38.70681, -8.97394), precisão ± 12 m'.
const TEXTO_GPS = /\s*\(GPS:[^)]*\)(?:,\s*precisão\s*±?\s*[\d.,]+\s*m)?/gi;

// Mensagem sem as coordenadas GPS (com a extensão E2 desligada não ficam no histórico).
// 'Chegada ao local (GPS: 38.70681, -8.97394), precisão ± 12 m.' → 'Chegada ao local.'
function semGps(mensagem) {
  if (!mensagem) return mensagem;
  const limpa = mensagem.replace(TEXTO_GPS, '').trim();
  return limpa && limpa !== '.' ? limpa : null;
}

function acaoProgresso({ oc, u, dados, quando, pendentes, atualizacoes }) {
  const novo = dados.estado;
  if (!ehChave(FRASES_PROGRESSO, novo)) throw new ErroHttp(400, 'Estado de progresso inválido (a caminho, no local ou concluído).');
  const membro = umaLinha('SELECT * FROM ocorrencia_equipa WHERE ocorrencia_id = ? AND funcionario_id = ? AND ativo = 1',
    oc.id, u.id);
  if (ORDEM_EQUIPA.indexOf(novo) <= ORDEM_EQUIPA.indexOf(membro.estado)) {
    throw new ErroHttp(409, 'Esse passo já foi registado.');
  }
  // Vistorias: ao concluir é obrigatório indicar o resultado.
  const resultadoVistoria = novo === 'concluido' && oc.tipo === 'vistoria' ? dados.resultado_vistoria : null;
  if (novo === 'concluido' && oc.tipo === 'vistoria' && !ehChave(RESULTADOS_VISTORIA, resultadoVistoria)) {
    throw new ErroHttp(400, 'Indique o resultado da vistoria (aprovada, aprovada com reservas ou reprovada).');
  }

  // GPS do «Cheguei ao local»: só com a extensão das fotografias e GPS (E2) ligada.
  const mensagem = novo === 'no_local' && !MODULOS.fotografias ? semGps(texto(dados.mensagem)) : texto(dados.mensagem);
  executar('UPDATE ocorrencia_equipa SET estado = ?, atualizado_em = ?, visto_em = COALESCE(visto_em, ?) WHERE id = ?',
    novo, quando, quando, membro.id);
  // Chegar ao local põe a ocorrência "em curso" (também quando estava "em espera": o trabalho recomeçou).
  if (novo === 'no_local' && ['atribuida', 'em_espera'].includes(oc.estado)) {
    mudarEstado(oc, 'em_curso', { funcionario_id: u.id, acao: 'no_local', mensagem, quando });
  } else {
    registarHistorico(oc.id, { funcionario_id: u.id, acao: ACOES_PROGRESSO[novo], mensagem, criado_em: quando });
    tocar(oc, quando);
  }
  const chefes = chefesDaUnidade(oc.unidade_atual_id);
  juntarNotificacao(pendentes, chefes, u.id,
    dadosNotificacao(oc, `${nomeCurto(u.nome)} ${FRASES_PROGRESSO[novo]} — ${oc.numero}`, mensagem ?? oc.assunto));

  if (resultadoVistoria) {
    // O resultado de CADA elemento fica no histórico da ocorrência. A coluna resultado_vistoria
    // mostra, até lá, o mais grave dos resultados já indicados; a obra só muda quando a
    // vistoria fica resolvida (ver resolverVistoria).
    const rotulo = RESULTADOS_VISTORIA[resultadoVistoria].rotulo;
    registarHistorico(oc.id, {
      funcionario_id: u.id, acao: 'vistoria_resultado', mensagem: mensagem ? `${rotulo}: ${mensagem}` : rotulo, criado_em: quando
    });
    const parcial = resultadoFinal(resultadosDaEquipa(oc.id));
    executar('UPDATE ocorrencias SET resultado_vistoria = ? WHERE id = ?', parcial?.resultado ?? resultadoVistoria, oc.id);
  }

  // Quando todos os elementos ativos concluíram, a ocorrência fica "resolvida".
  if (novo === 'concluido') {
    const faltam = umaLinha(
      "SELECT COUNT(*) AS n FROM ocorrencia_equipa WHERE ocorrencia_id = ? AND ativo = 1 AND estado <> 'concluido'", oc.id
    ).n;
    if (faltam === 0) concluirOcorrencia({ oc, u, quando, pendentes, atualizacoes });
  }
}

// ---------------------------------------------------------------------
// Vistorias: o resultado é aplicado à obra UMA só vez, quando a vistoria fica resolvida
// ---------------------------------------------------------------------

// Gravidade de cada resultado: quando a equipa não está de acordo prevalece o mais grave.
const GRAVIDADE_RESULTADO = { aprovada: 0, aprovada_reservas: 1, reprovada: 2 };

// 'Aprovada com reservas: texto' → { resultado: 'aprovada_reservas', relatorio: 'texto' } (ou null).
// Os rótulos mais compridos são testados primeiro ('Aprovada com reservas' antes de 'Aprovada').
function lerResultadoDoHistorico(mensagem) {
  const textoMsg = String(mensagem ?? '');
  const chaves = Object.keys(RESULTADOS_VISTORIA)
    .sort((a, b) => RESULTADOS_VISTORIA[b].rotulo.length - RESULTADOS_VISTORIA[a].rotulo.length);
  for (const chave of chaves) {
    const rotulo = RESULTADOS_VISTORIA[chave].rotulo;
    if (textoMsg === rotulo) return { resultado: chave, relatorio: null };
    if (textoMsg.startsWith(`${rotulo}: `)) return { resultado: chave, relatorio: textoMsg.slice(rotulo.length + 2) };
  }
  return null;
}

// Resultado indicado por cada elemento ATIVO da equipa que já concluiu (o último registo de cada um),
// do mais antigo para o mais recente: [{ funcionario_id, nome, resultado, relatorio }].
function resultadosDaEquipa(ocorrenciaId) {
  const linhas = todasLinhas(
    `SELECT h.funcionario_id, f.nome, h.mensagem
     FROM ocorrencia_historico h
     JOIN ocorrencia_equipa e ON e.ocorrencia_id = h.ocorrencia_id AND e.funcionario_id = h.funcionario_id
                             AND e.ativo = 1 AND e.estado = 'concluido'
     LEFT JOIN funcionarios f ON f.id = h.funcionario_id
     WHERE h.ocorrencia_id = ? AND h.acao = 'vistoria_resultado'
     ORDER BY h.criado_em, h.id`,
    ocorrenciaId
  );
  const porPessoa = new Map();
  for (const l of linhas) {
    const lido = lerResultadoDoHistorico(l.mensagem);
    if (!lido) continue;
    porPessoa.delete(l.funcionario_id);                  // fica na posição do registo mais recente
    porPessoa.set(l.funcionario_id, { funcionario_id: l.funcionario_id, nome: l.nome, ...lido });
  }
  return [...porPessoa.values()];
}

// Resultado final: o comum a todos ou, se forem diferentes, o mais grave.
// → { resultado, diferentes, resultados, relatorio } ou null se ninguém indicou resultado.
function resultadoFinal(resultados) {
  if (!resultados.length) return null;
  const resultado = resultados.reduce((pior, r) =>
    (GRAVIDADE_RESULTADO[r.resultado] > GRAVIDADE_RESULTADO[pior] ? r.resultado : pior), resultados[0].resultado);
  const diferentes = new Set(resultados.map((r) => r.resultado)).size > 1;
  // relatório: o mais recente de quem indicou o resultado que prevalece
  const relatorio = [...resultados].reverse().find((r) => r.resultado === resultado && r.relatorio)?.relatorio ?? null;
  return { resultado, diferentes, resultados, relatorio };
}

// 'Resultado da vistoria: Aprovada.' (+ nota quando os resultados da equipa foram diferentes)
function fraseResultadoFinal(final) {
  const rotulo = RESULTADOS_VISTORIA[final.resultado].rotulo;
  return final.diferentes
    ? `Resultado da vistoria: ${rotulo} (resultados diferentes na equipa — prevalece o mais grave).`
    : `Resultado da vistoria: ${rotulo}.`;
}

// A vistoria ficou resolvida: grava o resultado final e aplica-o à obra (uma única entrada
// "Vistoria <resultado>" no histórico da obra, que explica se os resultados foram diferentes).
function resolverVistoria(oc, final, u, quando, atualizacoes) {
  executar('UPDATE ocorrencias SET resultado_vistoria = ? WHERE id = ?', final.resultado, oc.id);
  oc.resultado_vistoria = final.resultado;
  if (!oc.obra_id) return;
  let relatorio = final.relatorio;
  if (final.diferentes) {
    const lista = final.resultados
      .map((r) => `${nomeCurto(r.nome ?? '')}: ${RESULTADOS_VISTORIA[r.resultado].rotulo.toLowerCase()}`).join('; ');
    relatorio = `resultados diferentes na equipa (${lista}) — prevalece o mais grave.${relatorio ? ` ${relatorio}` : ''}`;
  }
  aplicarResultadoVistoria(oc.obra_id, {
    resultado: final.resultado, tipo_vistoria: tipoVistoriaDe(oc), relatorio, numero: oc.numero, funcionario_id: u.id, quando
  });
  atualizacoes.push(['obra', oc.obra_id]);
}

function acaoInformarEstado({ oc, u, dados, quando, pendentes }) {
  const novo = dados.estado;
  if (!['em_curso', 'em_espera'].includes(novo)) throw new ErroHttp(400, 'Indique o estado: em curso ou em espera.');
  const mensagem = texto(dados.mensagem);
  if (!mensagem) throw new ErroHttp(400, 'Descreva a situação (a mensagem é obrigatória).');
  let previsao = null;
  if (texto(dados.previsao_conclusao) !== null) {
    previsao = String(dados.previsao_conclusao).trim();
    if (!dataValida(previsao)) throw new ErroHttp(400, 'Data de previsão inválida (use AAAA-MM-DD).');
    if (previsao < quando.slice(0, 10)) throw new ErroHttp(400, 'A previsão de conclusão não pode ser uma data passada.');
    executar('UPDATE ocorrencias SET previsao_conclusao = ? WHERE id = ?', previsao, oc.id);
  }
  // Destinatários calculados antes da mudança: chefes atuais, equipa ativa, quem criou e chefes da origem.
  const destinatarios = [
    ...chefesDaUnidade(oc.unidade_atual_id), ...equipaAtiva(oc.id), oc.criada_por, ...chefesDaUnidade(oc.unidade_origem_id)
  ];
  const textoHistorico = previsao ? `${mensagem} (Previsão de conclusão: ${dataLegivel(previsao)}.)` : mensagem;
  mudarEstado(oc, novo, { funcionario_id: u.id, acao: 'estado_atualizado', mensagem: textoHistorico, quando });

  const sufixo = previsao ? ` (previsão ${dataCurta(previsao)})` : '';
  juntarNotificacao(pendentes, destinatarios, u.id,
    dadosNotificacao(oc, `Atualização: ${oc.numero} — ${ESTADOS_OCORRENCIA[novo].rotulo}${sufixo}`, mensagem));
}

function acaoMarcarResolvida({ oc, u, dados, quando, atualizacoes }) {
  // Vistoria dada por resolvida pelo chefe: aplica à obra o resultado de quem já o indicou (se houver).
  const vistoria = oc.tipo === 'vistoria' ? resultadoFinal(resultadosDaEquipa(oc.id)) : null;
  const mensagem = [texto(dados.mensagem), vistoria ? fraseResultadoFinal(vistoria) : null].filter(Boolean).join(' ') || null;
  mudarEstado(oc, 'resolvida', { funcionario_id: u.id, acao: 'resolvida', mensagem, quando });
  if (vistoria) resolverVistoria(oc, vistoria, u, quando, atualizacoes);
}

// Destinatários do encerramento/arquivamento/reabertura: quem criou, chefes da origem e equipa ativa.
function destinatariosDoFecho(oc) {
  return [oc.criada_por, ...chefesDaUnidade(oc.unidade_origem_id), ...equipaAtiva(oc.id)];
}

function acaoEncerrar({ oc, u, dados, quando, pendentes }) {
  const resposta = texto(dados.resposta_municipe, 4000);
  if (oc.tipo === 'queixa' && !resposta) throw new ErroHttp(400, 'Escreva a resposta a dar ao munícipe.');
  if (resposta) executar('UPDATE ocorrencias SET resposta_municipe = ? WHERE id = ?', resposta, oc.id);
  mudarEstado(oc, 'encerrada', { funcionario_id: u.id, acao: 'encerrada', mensagem: texto(dados.mensagem) ?? resposta, quando });
  juntarNotificacao(pendentes, destinatariosDoFecho(oc), u.id,
    dadosNotificacao(oc, `Ocorrência encerrada: ${oc.numero}`, oc.assunto));
}

function acaoArquivar({ oc, u, dados, quando, pendentes }) {
  const motivo = texto(dados.motivo);
  if (!motivo) throw new ErroHttp(400, 'Indique o motivo do arquivamento.');
  mudarEstado(oc, 'arquivada', { funcionario_id: u.id, acao: 'arquivada', mensagem: motivo, quando });
  juntarNotificacao(pendentes, destinatariosDoFecho(oc), u.id,
    dadosNotificacao(oc, `Ocorrência arquivada: ${oc.numero}`, motivo));
}

/**
 * Reabre uma ocorrência encerrada ou arquivada. Volta a "encaminhada" na unidade onde
 * estava (a chefia decide de novo quem envia) — exceto uma queixa arquivada na própria
 * triagem (ainda na unidade recetora onde foi registada), que volta a "registada".
 * São avisados: quem criou, as chefias da origem, a equipa e as chefias da unidade atual.
 */
function acaoReabrir({ oc, u, dados, quando, pendentes }) {
  const motivo = texto(dados.motivo);
  if (!motivo) throw new ErroHttp(400, 'Indique o motivo da reabertura.');
  const destinatarios = [...destinatariosDoFecho(oc), ...chefesDaUnidade(oc.unidade_atual_id)];
  // A equipa anterior já terminou e a previsão antiga já não vale.
  desativarEquipa(oc.id, quando);
  executar('UPDATE ocorrencias SET previsao_conclusao = NULL WHERE id = ?', oc.id);
  oc.previsao_conclusao = null;
  const naTriagem = oc.unidade_atual_id === oc.unidade_origem_id && ehUnidadeRecetora(oc.unidade_origem_id);
  mudarEstado(oc, naTriagem ? 'registada' : 'encaminhada', {
    funcionario_id: u.id, acao: 'reaberta', mensagem: motivo, unidade_para_id: oc.unidade_atual_id, quando
  });
  juntarNotificacao(pendentes, destinatarios, u.id,
    dadosNotificacao(oc, `Ocorrência reaberta: ${oc.numero}`, motivo));
}

function acaoNota({ oc, u, dados, quando, pendentes }) {
  const mensagem = texto(dados.mensagem);
  if (!mensagem) throw new ErroHttp(400, 'Escreva a nota.');
  registarHistorico(oc.id, { funcionario_id: u.id, acao: 'nota', mensagem, criado_em: quando });
  tocar(oc, quando);
  juntarNotificacao(pendentes, [...chefesDaUnidade(oc.unidade_atual_id), ...equipaAtiva(oc.id)], u.id,
    dadosNotificacao(oc, `Nova nota em ${oc.numero}`, mensagem.slice(0, 200)));
}

const ACOES_INTERNAS = {
  encaminhar: acaoEncaminhar,
  devolver: acaoDevolver,
  enviar_equipa: acaoEnviarEquipa,
  remover_membro: acaoRemoverMembro,
  progresso: acaoProgresso,
  informar_estado: acaoInformarEstado,
  marcar_resolvida: acaoMarcarResolvida,
  encerrar: acaoEncerrar,
  arquivar: acaoArquivar,
  reabrir: acaoReabrir,
  nota: acaoNota
};

// Nomes alternativos (iguais aos caminhos da API).
const SINONIMOS = { resolver: 'marcar_resolvida', estado: 'informar_estado', notas: 'nota', equipa: 'enviar_equipa', anexos: 'anexo' };

// Retirar alguém da equipa exige o mesmo papel que enviar a equipa (chefe da unidade atual).
const PERMISSAO_DA_ACAO = { remover_membro: 'enviar_equipa' };

/**
 * Executa uma ação do fluxo sobre uma ocorrência.
 *   encaminhar       { unidade_id, mensagem? }
 *   devolver         { motivo }
 *   enviar_equipa    { funcionario_ids: number[], instrucoes? }
 *   remover_membro   { funcionario_id }
 *   progresso        { estado: 'a_caminho'|'no_local'|'concluido', mensagem?, resultado_vistoria? }
 *   informar_estado  { estado: 'em_curso'|'em_espera', mensagem, previsao_conclusao?: 'AAAA-MM-DD' }
 *   marcar_resolvida { mensagem? }               (sinónimo: 'resolver')
 *   encerrar         { resposta_municipe? (obrigatória nas queixas), mensagem? }
 *   arquivar         { motivo }
 *   reabrir          { motivo }
 *   nota             { mensagem }
 *   anexo            { imagem, legenda? }        (→ guardarAnexo)
 * Erros: 400 dados inválidos, 403 sem permissão, 404 não existe, 409 estado não permite.
 * @param {string} acao
 * @param {number} ocorrenciaId
 * @param {object} utilizador objeto de construirUtilizador
 * @param {object} [dados]
 * @param {{quando?:string, notificar?:boolean, semDetalhe?:boolean}} [opcoes]
 * @returns {object} detalhe atualizado da ocorrência
 */
export function executarAcao(acao, ocorrenciaId, utilizador, dados = {}, opcoes = {}) {
  const nome = ehChave(SINONIMOS, acao) ? SINONIMOS[acao] : acao;
  if (nome === 'anexo') return guardarAnexo(ocorrenciaId, utilizador, dados, opcoes);
  if (!ehChave(ACOES_INTERNAS, nome)) throw new ErroHttp(400, 'Ação desconhecida.');
  const funcao = ACOES_INTERNAS[nome];

  const quando = opcoes.quando ?? agora();
  const pendentes = [];
  const atualizacoes = [];
  const id = transacao(() => {
    const oc = obterOcorrencia(ocorrenciaId);
    verificarAcao(utilizador, oc, ehChave(PERMISSAO_DA_ACAO, nome) ? PERMISSAO_DA_ACAO[nome] : nome);
    funcao({ oc, u: utilizador, dados: dados ?? {}, quando, pendentes, atualizacoes });
    return oc.id;
  });
  despachar(pendentes, atualizacoes, id, opcoes);
  return resultado(id, utilizador, opcoes);
}

// =====================================================================
// Fotografias
// =====================================================================

// Descobre o formato pelos primeiros bytes do ficheiro (não confiamos no que o cliente diz).
function extensaoDaImagem(buffer) {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// Converte 'data:image/jpeg;base64,...' (ou só o base64) em { buffer, extensao }.
function descodificarImagem(imagem) {
  if (typeof imagem !== 'string' || !imagem.trim()) {
    throw new ErroHttp(400, 'Envie a fotografia (campo «imagem»).');
  }
  let base64 = imagem.trim();
  const m = /^data:[\w/+.-]+;base64,/i.exec(base64);
  if (m) base64 = base64.slice(m[0].length);
  base64 = base64.replace(/\s/g, '');
  if (!/^[A-Za-z0-9+/_-]+=*$/.test(base64)) throw new ErroHttp(400, 'A fotografia não está num formato válido.');
  if (base64.length * 0.75 > MAX_FOTO_BYTES + 4) throw new ErroHttp(400, 'A fotografia excede o tamanho máximo de 8 MB.');

  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length > MAX_FOTO_BYTES) throw new ErroHttp(400, 'A fotografia excede o tamanho máximo de 8 MB.');
  const extensao = extensaoDaImagem(buffer);
  if (!extensao) throw new ErroHttp(400, 'Formato de imagem não suportado (use JPEG, PNG ou WebP).');
  return { buffer, extensao };
}

/**
 * Guarda uma fotografia tirada no local: valida (JPEG/PNG/WebP até 8 MB; no máximo 20 por
 * ocorrência), grava em
 * PASTA_UPLOADS/ocorrencias/<uuid aleatório>.<ext>, regista no histórico e notifica
 * os chefes da unidade atual e a equipa ativa.
 * @param {number} ocorrenciaId
 * @param {object} utilizador
 * @param {{imagem:string, legenda?:string}} dados imagem = data URL ou base64
 * @param {{quando?:string, notificar?:boolean, semDetalhe?:boolean}} [opcoes]
 * @returns {object} detalhe atualizado da ocorrência
 */
export function guardarAnexo(ocorrenciaId, utilizador, { imagem, legenda } = {}, opcoes = {}) {
  const ocInicial = obterOcorrencia(ocorrenciaId);
  verificarAcao(utilizador, ocInicial, 'anexo');
  const { buffer, extensao } = descodificarImagem(imagem);
  const textoLegenda = texto(legenda, 300);
  const quando = opcoes.quando ?? agora();

  // Nome aleatório: ninguém consegue adivinhar o endereço das fotografias.
  const relativo = `ocorrencias/${crypto.randomUUID()}.${extensao}`;
  const caminho = path.join(PASTA_UPLOADS, relativo);
  fs.mkdirSync(path.dirname(caminho), { recursive: true });
  fs.writeFileSync(caminho, buffer);

  const pendentes = [];
  try {
    transacao(() => {
      const oc = obterOcorrencia(ocInicial.id);
      verificarAcao(utilizador, oc, 'anexo');
      const n = umaLinha('SELECT COUNT(*) AS n FROM ocorrencia_anexos WHERE ocorrencia_id = ?', oc.id).n;
      if (n >= MAX_FOTOS_POR_OCORRENCIA) {
        throw new ErroHttp(409, `Esta ocorrência já tem o número máximo de fotografias (${MAX_FOTOS_POR_OCORRENCIA}).`);
      }
      executar('INSERT INTO ocorrencia_anexos (ocorrencia_id, funcionario_id, ficheiro, legenda, criado_em) VALUES (?, ?, ?, ?, ?)',
        oc.id, utilizador.id, relativo, textoLegenda, quando);
      registarHistorico(oc.id, { funcionario_id: utilizador.id, acao: 'anexo', mensagem: textoLegenda, criado_em: quando });
      tocar(oc, quando);
      juntarNotificacao(pendentes, [...chefesDaUnidade(oc.unidade_atual_id), ...equipaAtiva(oc.id)], utilizador.id,
        dadosNotificacao(oc, `Nova fotografia em ${oc.numero}`, textoLegenda ?? oc.assunto));
    });
  } catch (erro) {
    fs.rmSync(caminho, { force: true }); // não deixar ficheiros órfãos
    throw erro;
  }
  despachar(pendentes, [], ocInicial.id, opcoes);
  return resultado(ocInicial.id, utilizador, opcoes);
}
