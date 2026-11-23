// =====================================================================
// Serviço de Proteção Civil — SIMULAÇÃO. Tudo o que aqui se faz é um
// EXERCÍCIO: nenhum aviso chega à população verdadeira.
//
// Conceitos (spec 02 §6.6 e pesquisa/protecao_civil.md):
//  - "alerta" na interface = AVISO de proteção civil à população (DL 2/2019):
//    preventivo ou de ação, com um nível de cor (azul/amarelo/laranja/vermelho).
//    Um técnico prepara um RASCUNHO; o Coordenador Municipal, o Vereador ou o
//    Presidente valida e emite. Depois de emitido pode ser terminado.
//  - "eventos" = decisões municipais registadas em pc_eventos: situação de alerta
//    (Lei 27/2006, art. 13.º), PMEPC (Lei 65/2007, art. 6.º), CMPC, CCOM, EPM...
//    O estado de cada "interruptor" (ativo/desativo) é o do evento mais recente.
//  - indicadores (pc_indicadores): EPM, perigo de incêndio rural e EPE.
// =====================================================================
import { umaLinha, todasLinhas, executar, transacao, marcadores } from '../bd/ligacao.js';
import * as dadosPC from '../bd/dados/protecao-civil.js';
import {
  PERFIS, PERMISSOES_PC, SIGLA_SMPC, NIVEIS_ALERTA, TIPOS_AVISO, RISCOS, TIPOS_EVENTO_PC, NIVEIS_EPM, NIVEIS_EPE,
  PARAMETROS_METEO, CLASSES_PERIGO_INCENDIO, FREGUESIAS, normalizarFreguesia
} from '../constantes.js';
import { agora, ErroHttp, texto, inteiro, dataValida, ehChave } from '../utils.js';
import { unidadesDescendentes } from './permissoes.js';
import { notificar, avisarAtualizacao } from './notificacoes.js';
import { enviarParaTodos } from './tempo-real.js';

/** Texto mostrado em todos os ecrãs de proteção civil. */
export const AVISO_EXERCICIO = 'EXERCÍCIO — Simulação para fins escolares (PAP). Nenhum aviso ou decisão é real.';

const TODO_O_CONCELHO = 'Todo o concelho';

// Chefes de divisão que fazem parte da Comissão Municipal de Proteção Civil (além do
// SMPC, da direção dos SMAS e do coordenador do Gabinete Técnico Florestal).
const DIVISOES_NA_CMPC = ['DOSUAQV', 'DPTU', 'DDSPS'];
const GABINETE_FLORESTAL = 'GTF';

// Decisões "liga/desliga": [evento que ativa, evento que desativa].
const INTERRUPTORES = {
  situacao_alerta: ['declarar_situacao_alerta', 'terminar_situacao_alerta'],
  pmepc: ['ativar_pmepc', 'desativar_pmepc'],
  ccom: ['ativar_ccom', 'desativar_ccom']
};
// Mensagens 409 de cada interruptor: [já está ativo, não está ativo].
const MENSAGENS_INTERRUPTORES = {
  situacao_alerta: ['A situação de alerta já está declarada.', 'A situação de alerta não está declarada.'],
  pmepc: ['O PMEPC já está ativado.', 'O PMEPC não está ativado.'],
  ccom: ['O CCOM já está ativado.', 'O CCOM não está ativado.']
};

// Decisões notificadas como urgentes.
const EVENTOS_URGENTES = ['declarar_situacao_alerta', 'ativar_pmepc', 'convocar_cmpc'];

// Texto registado quando quem decide não escreve uma mensagem.
const MENSAGENS_POR_OMISSAO = {
  declarar_situacao_alerta: 'EXERCÍCIO — Declarada a situação de alerta de âmbito municipal (Lei n.º 27/2006, art. 13.º).',
  terminar_situacao_alerta: 'EXERCÍCIO — Cessou a situação de alerta de âmbito municipal.',
  ativar_pmepc: 'EXERCÍCIO — Ativado o Plano Municipal de Emergência de Proteção Civil (Lei n.º 65/2007, art. 6.º).',
  desativar_pmepc: 'EXERCÍCIO — Desativado o Plano Municipal de Emergência de Proteção Civil: normalidade reposta.',
  convocar_cmpc: 'EXERCÍCIO — Convocada reunião extraordinária da Comissão Municipal de Proteção Civil.',
  ativar_ccom: 'EXERCÍCIO — Ativado o Centro de Coordenação Operacional Municipal.',
  desativar_ccom: 'EXERCÍCIO — Desativado o Centro de Coordenação Operacional Municipal.'
};
const MENSAGEM_CCOM_AUTOMATICO =
  'EXERCÍCIO — Ativação automática do CCOM na sequência da declaração da situação de alerta de âmbito municipal.';

// Marca de simulação: textos escritos por quem usa a consola levam sempre "EXERCÍCIO — "
// (avisos, decisões, comunicados) e os avisos meteorológicos introduzidos à mão "SIMULADO — ".
function comMarca(textoOriginal, marca = 'EXERCÍCIO') {
  if (!textoOriginal) return textoOriginal;
  return textoOriginal.toUpperCase().includes(marca) ? textoOriginal : `${marca} — ${textoOriginal}`;
}

// Garante o ponto final (para se poder acrescentar outra frase a seguir).
function comPontoFinal(frase) {
  return /[.!?…]$/.test(frase) ? frase : `${frase}.`;
}

// Nome do nível nos textos das notificações: "Aviso laranja" (minúscula, como na língua corrente).
function nomeNivel(nivel) {
  return String(nivel).toLowerCase();
}

// Nomes legíveis dos campos de data/hora (mensagens de erro).
const ROTULOS_DATAS = { valido_ate: 'válido até', inicio: 'início', fim: 'fim' };

// ---------------------------------------------------------------------
// Destinatários das notificações
// ---------------------------------------------------------------------
function ids(linhas) {
  return linhas.map((l) => l.id);
}

/** Ids de todos os funcionários ativos. */
function todosAtivos() {
  return ids(todasLinhas('SELECT id FROM funcionarios WHERE ativo = 1'));
}

/** Ids dos membros (ativos) do Serviço Municipal de Proteção Civil. */
export function membrosSMPC() {
  const smpc = umaLinha('SELECT id FROM unidades WHERE sigla = ?', SIGLA_SMPC);
  if (!smpc) return [];
  const unidades = unidadesDescendentes(smpc.id);
  return ids(todasLinhas(
    `SELECT id FROM funcionarios WHERE ativo = 1 AND unidade_id IN (${marcadores(unidades.length)})`, ...unidades));
}

// Todos os dirigentes de nível 1 (chefes de divisão, coordenadores, direção SMAS, eleitos...).
function dirigentesNivel1() {
  const perfis = Object.keys(PERFIS).filter((p) => PERFIS[p].nivel === 1);
  return ids(todasLinhas(
    `SELECT id FROM funcionarios WHERE ativo = 1 AND perfil IN (${marcadores(perfis.length)})`, ...perfis));
}

/**
 * Membros municipais da CMPC a convocar: SMPC, direção dos SMAS, chefes das divisões
 * DOSUAQV, DPTU e DDSPS e o coordenador do Gabinete Técnico Florestal.
 */
export function membrosCMPC() {
  const outros = todasLinhas(
    `SELECT f.id FROM funcionarios f JOIN unidades u ON u.id = f.unidade_id
     WHERE f.ativo = 1 AND (f.perfil = 'direcao_smas'
        OR (f.perfil = 'chefe_divisao' AND u.sigla IN (${marcadores(DIVISOES_NA_CMPC.length)}))
        OR (f.perfil = 'coordenador_gabinete' AND u.sigla = ?))`,
    ...DIVISOES_NA_CMPC, GABINETE_FLORESTAL
  );
  return [...new Set([...membrosSMPC(), ...ids(outros)])];
}

// Membros do SMPC que podem validar avisos deste nível.
function validadores(nivel) {
  const smpc = new Set(membrosSMPC());
  return todasLinhas('SELECT id, perfil FROM funcionarios WHERE ativo = 1')
    .filter((f) => smpc.has(f.id) && PERMISSOES_PC[f.perfil]?.pc_validar && PERMISSOES_PC[f.perfil].pc_niveis.includes(nivel))
    .map((f) => f.id);
}

// ---------------------------------------------------------------------
// Validação de dados
// ---------------------------------------------------------------------

// 'AAAA-MM-DD HH:MM' (ou com 'T' / segundos) → 'AAAA-MM-DD HH:MM:SS'; vazio → null.
function lerDataHora(valor, campo) {
  if (valor === undefined || valor === null || String(valor).trim() === '') return null;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(valor).trim());
  if (!m || !dataValida(m[1]) || Number(m[2]) > 23 || Number(m[3]) > 59) {
    throw new ErroHttp(400, `Data/hora inválida em «${ROTULOS_DATAS[campo] ?? campo}» (use AAAA-MM-DD HH:MM).`);
  }
  return `${m[1]} ${m[2]}:${m[3]}:${m[4] ?? '00'}`;
}

// Lista de freguesias (nome oficial ou curto) ou ["Todo o concelho"].
function lerFreguesias(lista) {
  if (!Array.isArray(lista) || !lista.length) {
    throw new ErroHttp(400, 'Indique as freguesias abrangidas (ou «Todo o concelho»).');
  }
  const nomes = [];
  for (const valor of lista) {
    if (String(valor).trim().toLowerCase() === TODO_O_CONCELHO.toLowerCase()) return [TODO_O_CONCELHO];
    const nome = normalizarFreguesia(valor);
    if (!nome) throw new ErroHttp(400, `Freguesia desconhecida: «${valor}».`);
    if (!nomes.includes(nome)) nomes.push(nome);
  }
  return nomes;
}

// Área do aviso em texto curto: 'Canha, Pegões' ou 'Todo o concelho'.
function areaDoAviso(freguesias) {
  return freguesias.map((f) => FREGUESIAS.find((x) => x.nome === f)?.nome_curto ?? f).join(', ');
}

/**
 * Lê os campos de um aviso. Com "base" (aviso existente) os campos em falta
 * mantêm o valor atual — usado para corrigir o rascunho no momento da emissão.
 * A mensagem leva sempre a marca "EXERCÍCIO".
 */
function lerDadosAlerta(dados, base = null) {
  const campo = (nome) => (dados[nome] !== undefined ? dados[nome] : base?.[nome]);
  const tipoAviso = texto(campo('tipo_aviso')) ?? 'preventivo';
  if (!ehChave(TIPOS_AVISO, tipoAviso)) throw new ErroHttp(400, 'Tipo de aviso inválido (preventivo ou de ação).');
  const nivel = texto(campo('nivel'));
  if (!ehChave(NIVEIS_ALERTA, nivel)) throw new ErroHttp(400, 'Nível de aviso inválido (azul, amarelo, laranja ou vermelho).');
  const tipoRisco = texto(campo('tipo_risco'));
  if (!ehChave(RISCOS, tipoRisco)) throw new ErroHttp(400, 'Tipo de risco inválido.');
  const titulo = texto(campo('titulo'), 150);
  if (!titulo) throw new ErroHttp(400, 'Indique o título do aviso.');
  let mensagem = texto(campo('mensagem'), 2000);
  if (!mensagem) throw new ErroHttp(400, 'Escreva a mensagem do aviso.');
  mensagem = comMarca(mensagem);
  return {
    tipo_aviso: tipoAviso, nivel, tipo_risco: tipoRisco, titulo, mensagem,
    medidas: texto(campo('medidas'), 2000),
    freguesias: lerFreguesias(campo('freguesias')),
    valido_ate: lerDataHora(campo('valido_ate'), 'valido_ate')
  };
}

function verificarValidade(validoAte) {
  if (validoAte && validoAte <= agora()) throw new ErroHttp(400, 'A validade do aviso tem de ser posterior ao momento atual.');
}

function verificarNivel(utilizador, nivel) {
  if (!utilizador.permissoes.pc_niveis.includes(nivel)) {
    throw new ErroHttp(403, `Não tem competência para emitir avisos de nível ${NIVEIS_ALERTA[nivel].rotulo.toLowerCase()}.`);
  }
}

// ---------------------------------------------------------------------
// Avisos à população ("alertas")
// ---------------------------------------------------------------------
const SELECT_ALERTA = `
  SELECT a.*, fc.nome AS criado_por_nome, fe.nome AS emitido_por_nome, fe.cargo AS emitido_por_cargo,
         ft.nome AS terminado_por_nome
  FROM alertas a
  LEFT JOIN funcionarios fc ON fc.id = a.criado_por
  LEFT JOIN funcionarios fe ON fe.id = a.emitido_por
  LEFT JOIN funcionarios ft ON ft.id = a.terminado_por`;

// Mais graves primeiro.
const ORDEM_GRAVIDADE = "CASE a.nivel WHEN 'vermelho' THEN 4 WHEN 'laranja' THEN 3 WHEN 'amarelo' THEN 2 ELSE 1 END";

/** Linha da tabela alertas → objeto "alerta" da API (freguesias em array). */
export function formatarAlerta(l) {
  let freguesias;
  try { freguesias = JSON.parse(l.freguesias); } catch { freguesias = [l.freguesias]; }
  if (!Array.isArray(freguesias)) freguesias = [String(freguesias)];
  return {
    id: l.id, codigo: l.codigo, tipo_aviso: l.tipo_aviso, nivel: l.nivel, tipo_risco: l.tipo_risco,
    titulo: l.titulo, mensagem: l.mensagem, medidas: l.medidas, freguesias, estado: l.estado,
    criado_por: l.criado_por, criado_por_nome: l.criado_por_nome, criado_em: l.criado_em,
    emitido_por: l.emitido_por, emitido_por_nome: l.emitido_por_nome, emitido_por_cargo: l.emitido_por_cargo,
    emitido_em: l.emitido_em, valido_ate: l.valido_ate,
    terminado_em: l.terminado_em, terminado_por_nome: l.terminado_por_nome,
    // aviso ainda ativo mas com a validade ultrapassada (quem o emitiu deve terminá-lo)
    expirado: l.estado === 'ativo' && Boolean(l.valido_ate) && l.valido_ate < agora()
  };
}

/** Um aviso (404 se não existir; os rascunhos só são visíveis para os membros do SMPC). */
export function obterAlerta(id, utilizador = null) {
  const n = inteiro(id);
  const linha = n === null ? null : umaLinha(`${SELECT_ALERTA} WHERE a.id = ?`, n);
  if (!linha || (linha.estado === 'rascunho' && utilizador && !utilizador.permissoes.protecao_civil)) {
    throw new ErroHttp(404, 'Aviso não encontrado.');
  }
  return formatarAlerta(linha);
}

/** Avisos ativos, mais graves primeiro (banner global, painel, app). */
export function alertasAtivos() {
  return todasLinhas(`${SELECT_ALERTA} WHERE a.estado = 'ativo' ORDER BY ${ORDEM_GRAVIDADE} DESC, a.emitido_em DESC, a.id DESC`)
    .map(formatarAlerta);
}

/**
 * Lista de avisos por estado ('ativo' | 'terminado' | 'rascunho' | 'todos').
 * Os rascunhos só aparecem aos membros do SMPC.
 */
export function listarAlertas(utilizador, { estado = 'todos', limite = 100 } = {}) {
  if (!['ativo', 'terminado', 'rascunho', 'todos'].includes(estado)) {
    throw new ErroHttp(400, 'Estado inválido (ativo, terminado, rascunho ou todos).');
  }
  const verRascunhos = utilizador.permissoes.protecao_civil;
  if (estado === 'rascunho' && !verRascunhos) return [];
  let where = 'a.estado = ?';
  let params = [estado];
  if (estado === 'todos') {
    where = verRascunhos ? '1 = 1' : "a.estado <> 'rascunho'";
    params = [];
  }
  return todasLinhas(
    `${SELECT_ALERTA} WHERE ${where}
     ORDER BY CASE a.estado WHEN 'rascunho' THEN 0 WHEN 'ativo' THEN 1 ELSE 2 END,
              COALESCE(a.emitido_em, a.criado_em) DESC, a.id DESC
     LIMIT ?`,
    ...params, limite
  ).map(formatarAlerta);
}

// Próximo código de aviso: 'AV-2026-001' (continua depois do maior existente nesse ano).
function proximoCodigoAlerta(ano) {
  const base = `AV-${ano}-`;
  const linha = umaLinha('SELECT MAX(CAST(substr(codigo, ?) AS INTEGER)) AS ultimo FROM alertas WHERE codigo LIKE ?',
    base.length + 1, `${base}%`);
  return `${base}${String((linha?.ultimo ?? 0) + 1).padStart(3, '0')}`;
}

// Emissão: notifica TODOS os funcionários ativos e avisa os clientes ligados (banner).
function divulgarEmissao(alerta) {
  notificar(todosAtivos(), {
    tipo: 'alerta',
    titulo: `EXERCÍCIO · Aviso ${nomeNivel(alerta.nivel)} — ${alerta.titulo}`,
    mensagem: `${comPontoFinal(alerta.mensagem)} Área: ${areaDoAviso(alerta.freguesias)}.`,
    ref_tipo: 'alerta', ref_id: alerta.id,
    urgente: ['laranja', 'vermelho'].includes(alerta.nivel) ? 1 : 0
  });
  enviarParaTodos({ tipo: 'alerta', acao: 'emitido', alerta });
  avisarAtualizacao('alerta', alerta.id);
  avisarAtualizacao('pc');
}

/**
 * Cria um aviso (POST /api/pc/alertas). Fica em RASCUNHO se for pedido (rascunho: true)
 * ou se quem o prepara não puder validar (técnicos) — nesse caso os validadores são
 * notificados. Caso contrário é logo emitido (o nível tem de estar em pc_niveis).
 */
export function criarAlerta(utilizador, dados = {}) {
  if (!utilizador.permissoes.protecao_civil) throw new ErroHttp(403, 'Só os membros do SMPC podem preparar avisos.');
  const d = lerDadosAlerta(dados);
  const rascunho = [true, 1, 'true', '1'].includes(dados.rascunho) || !utilizador.permissoes.pc_validar;
  verificarValidade(d.valido_ate);
  if (!rascunho) verificarNivel(utilizador, d.nivel);

  const quando = agora();
  const id = transacao(() => executar(
    `INSERT INTO alertas (codigo, tipo_aviso, nivel, tipo_risco, titulo, mensagem, medidas, freguesias, estado,
       criado_por, criado_em, emitido_por, emitido_em, valido_ate)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    proximoCodigoAlerta(quando.slice(0, 4)), d.tipo_aviso, d.nivel, d.tipo_risco, d.titulo, d.mensagem, d.medidas,
    JSON.stringify(d.freguesias), rascunho ? 'rascunho' : 'ativo', utilizador.id, quando,
    rascunho ? null : utilizador.id, rascunho ? null : quando, d.valido_ate
  ).lastInsertRowid);

  const alerta = obterAlerta(id);
  if (rascunho) {
    notificar(validadores(alerta.nivel).filter((v) => v !== utilizador.id), {
      tipo: 'protecao_civil',
      titulo: `EXERCÍCIO · Aviso para validação: ${alerta.titulo}`,
      mensagem: `${alerta.codigo} · ${TIPOS_AVISO[alerta.tipo_aviso].rotulo} de nível ${nomeNivel(alerta.nivel)}, ` +
        `preparado por ${utilizador.nome}. Área: ${areaDoAviso(alerta.freguesias)}.`,
      ref_tipo: 'alerta', ref_id: alerta.id
    });
    avisarAtualizacao('pc');
  } else {
    divulgarEmissao(alerta);
  }
  return alerta;
}

/**
 * Valida e emite um rascunho (POST /api/pc/alertas/:id/emitir). O validador pode
 * corrigir os campos no mesmo pedido (os que não enviar ficam como estavam).
 */
export function emitirAlerta(utilizador, id, dados = {}) {
  if (!utilizador.permissoes.pc_validar) {
    throw new ErroHttp(403, 'Só o Coordenador Municipal, o Vereador ou o Presidente podem validar e emitir avisos.');
  }
  const atual = obterAlerta(id, utilizador);
  if (atual.estado !== 'rascunho') throw new ErroHttp(409, 'Este aviso já foi emitido.');
  const d = lerDadosAlerta(dados, atual);
  verificarNivel(utilizador, d.nivel);
  verificarValidade(d.valido_ate);

  const quando = agora();
  executar(
    `UPDATE alertas SET tipo_aviso = ?, nivel = ?, tipo_risco = ?, titulo = ?, mensagem = ?, medidas = ?, freguesias = ?,
       valido_ate = ?, estado = 'ativo', emitido_por = ?, emitido_em = ?
     WHERE id = ? AND estado = 'rascunho'`,
    d.tipo_aviso, d.nivel, d.tipo_risco, d.titulo, d.mensagem, d.medidas, JSON.stringify(d.freguesias),
    d.valido_ate, utilizador.id, quando, atual.id
  );
  const alerta = obterAlerta(atual.id);
  divulgarEmissao(alerta);
  return alerta;
}

/** Termina um aviso ativo ("fim de situação"): notificação não urgente a todos + banner. */
export function terminarAlerta(utilizador, id, dados = {}) {
  if (!utilizador.permissoes.pc_terminar_alertas) {
    throw new ErroHttp(403, 'Só o Coordenador Municipal, o Vereador ou o Presidente podem terminar avisos.');
  }
  const atual = obterAlerta(id, utilizador);
  if (atual.estado !== 'ativo') throw new ErroHttp(409, 'Só é possível terminar um aviso ativo.');
  const mensagem = texto(dados.mensagem, 1000);

  executar("UPDATE alertas SET estado = 'terminado', terminado_por = ?, terminado_em = ? WHERE id = ? AND estado = 'ativo'",
    utilizador.id, agora(), atual.id);
  const alerta = obterAlerta(atual.id);
  notificar(todosAtivos(), {
    tipo: 'alerta',
    titulo: `EXERCÍCIO · Fim de situação — ${alerta.titulo}`,
    mensagem: `EXERCÍCIO — Terminou o aviso ${alerta.codigo} (nível ${nomeNivel(alerta.nivel)}).${mensagem ? ` ${comPontoFinal(mensagem)}` : ''}`,
    ref_tipo: 'alerta', ref_id: alerta.id, urgente: 0
  });
  enviarParaTodos({ tipo: 'alerta', acao: 'terminado', alerta });
  avisarAtualizacao('alerta', alerta.id);
  avisarAtualizacao('pc');
  return alerta;
}

/** Apaga um rascunho (só quem o preparou ou quem valida avisos). */
export function apagarRascunho(utilizador, id) {
  if (!utilizador.permissoes.protecao_civil) throw new ErroHttp(403, 'Não tem permissão para esta operação.');
  const atual = obterAlerta(id, utilizador);
  if (atual.estado !== 'rascunho') throw new ErroHttp(409, 'Só é possível apagar avisos em rascunho.');
  if (atual.criado_por !== utilizador.id && !utilizador.permissoes.pc_validar) {
    throw new ErroHttp(403, 'Só quem preparou o rascunho (ou quem valida avisos) o pode apagar.');
  }
  executar("DELETE FROM alertas WHERE id = ? AND estado = 'rascunho'", atual.id);
  avisarAtualizacao('pc');
}

// ---------------------------------------------------------------------
// Decisões municipais (pc_eventos)
// ---------------------------------------------------------------------
const SELECT_EVENTO = `
  SELECT e.id, e.tipo, e.valor, e.mensagem, e.funcionario_id, f.nome AS por_nome, f.cargo AS por_cargo, e.criado_em
  FROM pc_eventos e LEFT JOIN funcionarios f ON f.id = e.funcionario_id`;

/** Últimos eventos (mais recentes primeiro). */
export function listarEventos(limite = 20) {
  return todasLinhas(`${SELECT_EVENTO} ORDER BY e.criado_em DESC, e.id DESC LIMIT ?`, limite);
}

function obterEvento(id) {
  return umaLinha(`${SELECT_EVENTO} WHERE e.id = ?`, id);
}

// Evento mais recente de um dos tipos indicados (ou null).
function ultimoEvento(tipos) {
  return umaLinha(
    `${SELECT_EVENTO} WHERE e.tipo IN (${marcadores(tipos.length)}) ORDER BY e.criado_em DESC, e.id DESC LIMIT 1`, ...tipos);
}

// Estado de um interruptor = o do último evento de ativação/desativação.
function estadoInterruptor(chave) {
  const [ativar, desativar] = INTERRUPTORES[chave];
  const e = ultimoEvento([ativar, desativar]);
  return {
    ativo: e?.tipo === ativar, desde: e?.criado_em ?? null, por_nome: e?.por_nome ?? null,
    por_cargo: e?.por_cargo ?? null, mensagem: e?.mensagem ?? null
  };
}

// Interruptor a que pertence um tipo de evento (ou null: convocar_cmpc, alterar_epm, ponto_situacao).
function interruptorDe(tipo) {
  return Object.keys(INTERRUPTORES).find((chave) => INTERRUPTORES[chave].includes(tipo)) ?? null;
}

// Indicador (pc_indicadores) com o nome de quem o alterou.
function indicador(chave) {
  return umaLinha(
    `SELECT i.chave, i.valor, i.atualizado_em, f.nome AS atualizado_por_nome
     FROM pc_indicadores i LEFT JOIN funcionarios f ON f.id = i.atualizado_por WHERE i.chave = ?`, chave);
}

function epmAtual() {
  const n = Number(indicador('epm')?.valor ?? 0);
  return Number.isInteger(n) && NIVEIS_EPM[n] ? n : 0;
}

function inserirEvento(tipo, valor, mensagem, funcionarioId, quando) {
  return executar('INSERT INTO pc_eventos (tipo, valor, mensagem, funcionario_id, criado_em) VALUES (?, ?, ?, ?, ?)',
    tipo, valor, mensagem, funcionarioId, quando).lastInsertRowid;
}

// Confirma a competência para a decisão (403) e se faz sentido no estado atual (409).
function verificarEvento(utilizador, tipo, valor) {
  const p = utilizador.permissoes;
  const def = TIPOS_EVENTO_PC[tipo];
  if (tipo === 'alterar_epm') {
    if (!p.protecao_civil) throw new ErroHttp(403, 'Não tem competência para alterar o Estado de Prontidão Municipal.');
    if (!/^[0-4]$/.test(valor ?? '')) throw new ErroHttp(400, 'Indique o nível do Estado de Prontidão Municipal (0 a 4).');
    const novo = Number(valor);
    const atual = epmAtual();
    if (novo > p.pc_epm_max) {
      throw new ErroHttp(403, `Só pode definir o Estado de Prontidão Municipal até ao nível ${p.pc_epm_max}; ` +
        'os níveis acima são decididos pelo Presidente da Câmara.');
    }
    if (atual > p.pc_epm_max) {
      throw new ErroHttp(403, `O Estado de Prontidão Municipal está no nível ${atual}, acima da sua competência: ` +
        'só o Presidente da Câmara o pode alterar.');
    }
    if (novo === atual) throw new ErroHttp(409, `O Estado de Prontidão Municipal já está no nível ${novo}.`);
    return;
  }
  if (!p[def.permissao]) throw new ErroHttp(403, `Não tem competência para esta decisão (${def.rotulo}).`);
  const chave = interruptorDe(tipo);
  if (chave) {
    const ativo = estadoInterruptor(chave).ativo;
    const ativar = INTERRUPTORES[chave][0] === tipo;
    if (ativar && ativo) throw new ErroHttp(409, MENSAGENS_INTERRUPTORES[chave][0]);
    if (!ativar && !ativo) throw new ErroHttp(409, MENSAGENS_INTERRUPTORES[chave][1]);
  }
}

// Título da notificação de uma decisão.
function tituloEvento(evento) {
  if (evento.tipo === 'alterar_epm') {
    return `EXERCÍCIO · Estado de Prontidão Municipal: nível ${evento.valor} — ${NIVEIS_EPM[evento.valor].rotulo}`;
  }
  return `EXERCÍCIO · ${TIPOS_EVENTO_PC[evento.tipo].rotulo}`;
}

/**
 * Regista uma decisão municipal (POST /api/pc/eventos) depois de verificar a competência
 * de quem decide (matriz da spec 05) e se o "interruptor" pode mudar (409).
 * Efeitos: declarar a situação de alerta ativa também o CCOM (evento automático);
 * alterar_epm atualiza o indicador 'epm'.
 * Notifica: convocar_cmpc → membros municipais da CMPC; restantes → SMPC + dirigentes de nível 1.
 * @param {{tipo:string, valor?:string, mensagem?:string}} dados
 * @returns {object} evento criado + "efeitos" (eventos automáticos)
 */
export function registarEvento(utilizador, dados = {}) {
  const tipo = texto(dados.tipo);
  if (!ehChave(TIPOS_EVENTO_PC, tipo)) throw new ErroHttp(400, 'Tipo de decisão inválido.');
  const valor = tipo === 'alterar_epm' ? String(dados.valor ?? '').trim() : null;
  verificarEvento(utilizador, tipo, valor);
  // O texto escrito por quem decide também leva a marca "EXERCÍCIO — " (é uma simulação).
  const escrita = comMarca(texto(dados.mensagem, 2000));
  if (tipo === 'ponto_situacao' && !escrita) throw new ErroHttp(400, 'Escreva o texto do comunicado de ponto de situação.');
  const mensagem = escrita ?? (tipo === 'alterar_epm'
    ? `EXERCÍCIO — Estado de Prontidão Municipal alterado para o nível ${valor} (${NIVEIS_EPM[valor].rotulo}).`
    : MENSAGENS_POR_OMISSAO[tipo]);

  const quando = agora();
  const { principal, automaticos } = transacao(() => {
    const novoId = inserirEvento(tipo, valor, mensagem, utilizador.id, quando);
    const extra = [];
    if (tipo === 'alterar_epm') {
      executar('INSERT OR REPLACE INTO pc_indicadores (chave, valor, atualizado_por, atualizado_em) VALUES (?, ?, ?, ?)',
        'epm', valor, utilizador.id, quando);
    }
    // Lei 27/2006, art. 14.º: a declaração da situação de alerta aciona o CCOM.
    if (tipo === 'declarar_situacao_alerta' && !estadoInterruptor('ccom').ativo) {
      extra.push(inserirEvento('ativar_ccom', null, MENSAGEM_CCOM_AUTOMATICO, utilizador.id, quando));
    }
    return { principal: novoId, automaticos: extra };
  });

  const evento = obterEvento(principal);
  const efeitos = automaticos.map(obterEvento);
  const destinatarios = tipo === 'convocar_cmpc' ? membrosCMPC() : [...membrosSMPC(), ...dirigentesNivel1()];
  notificar(destinatarios.filter((id) => id !== utilizador.id), {
    tipo: 'protecao_civil',
    titulo: tituloEvento(evento),
    mensagem: efeitos.length ? `${comPontoFinal(evento.mensagem)} O CCOM foi ativado automaticamente.` : evento.mensagem,
    ref_tipo: 'pc_evento', ref_id: evento.id,
    urgente: EVENTOS_URGENTES.includes(tipo) || (tipo === 'alterar_epm' && Number(valor) >= 3) ? 1 : 0
  });
  for (const e of [evento, ...efeitos]) enviarParaTodos({ tipo: 'pc_evento', evento: e });
  avisarAtualizacao('pc');
  return { ...evento, efeitos };
}

// ---------------------------------------------------------------------
// Avisos meteorológicos do IPMA e indicadores externos (entradas simuladas)
// ---------------------------------------------------------------------
const SELECT_AVISO_METEO = `
  SELECT m.id, m.parametro, m.nivel, m.inicio, m.fim, m.descricao, m.registado_por, f.nome AS registado_por_nome, m.criado_em
  FROM avisos_meteorologicos m LEFT JOIN funcionarios f ON f.id = m.registado_por`;

function formatarAvisoMeteo(l, momento) {
  return { ...l, ativo: l.inicio <= momento && l.fim > momento };
}

/**
 * Avisos do IPMA. Por omissão: os que ainda não terminaram (ativos e previstos).
 * apenasAtivos → só os que estão a decorrer agora; todos → inclui os já terminados.
 */
export function listarAvisosMeteo({ apenasAtivos = false, todos = false } = {}) {
  const momento = agora();
  let linhas;
  if (apenasAtivos) {
    linhas = todasLinhas(`${SELECT_AVISO_METEO} WHERE m.inicio <= ? AND m.fim > ? ORDER BY m.inicio, m.id`, momento, momento);
  } else if (todos) {
    linhas = todasLinhas(`${SELECT_AVISO_METEO} ORDER BY m.inicio DESC, m.id DESC`);
  } else {
    linhas = todasLinhas(`${SELECT_AVISO_METEO} WHERE m.fim > ? ORDER BY m.inicio, m.id`, momento);
  }
  return linhas.map((l) => formatarAvisoMeteo(l, momento));
}

/** Regista um aviso meteorológico do IPMA (introduzido à mão para a simulação: a descrição leva "SIMULADO — "). */
export function criarAvisoMeteo(utilizador, dados = {}) {
  const parametro = texto(dados.parametro);
  if (!ehChave(PARAMETROS_METEO, parametro)) throw new ErroHttp(400, 'Parâmetro meteorológico inválido.');
  const nivel = texto(dados.nivel);
  if (!['amarelo', 'laranja', 'vermelho'].includes(nivel)) throw new ErroHttp(400, 'Nível inválido (amarelo, laranja ou vermelho).');
  const inicio = lerDataHora(dados.inicio, 'inicio');
  const fim = lerDataHora(dados.fim, 'fim');
  if (!inicio || !fim) throw new ErroHttp(400, 'Indique o início e o fim do aviso (AAAA-MM-DD HH:MM).');
  if (fim <= inicio) throw new ErroHttp(400, 'O fim do aviso tem de ser posterior ao início.');

  const { lastInsertRowid } = executar(
    `INSERT INTO avisos_meteorologicos (parametro, nivel, inicio, fim, descricao, registado_por, criado_em)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    parametro, nivel, inicio, fim, comMarca(texto(dados.descricao, 500), 'SIMULADO'), utilizador.id, agora()
  );
  avisarAtualizacao('pc');
  return formatarAvisoMeteo(umaLinha(`${SELECT_AVISO_METEO} WHERE m.id = ?`, lastInsertRowid), agora());
}

export function apagarAvisoMeteo(id) {
  const n = inteiro(id);
  if (n === null || !umaLinha('SELECT id FROM avisos_meteorologicos WHERE id = ?', n)) {
    throw new ErroHttp(404, 'Aviso meteorológico não encontrado.');
  }
  executar('DELETE FROM avisos_meteorologicos WHERE id = ?', n);
  avisarAtualizacao('pc');
}

// Indicadores que podem ser alterados à mão (entradas externas simuladas) e os valores aceites.
const INDICADORES_EXTERNOS = { perigo_incendio: CLASSES_PERIGO_INCENDIO, epe: NIVEIS_EPE };

/** Altera o perigo de incêndio rural (IPMA) ou o EPE (ANEPC) — PUT /api/pc/indicadores/:chave. */
export function atualizarIndicador(utilizador, chave, valor) {
  if (chave === 'epm') {
    throw new ErroHttp(400, 'O Estado de Prontidão Municipal só pode ser alterado através da decisão ' +
      '«Alteração do Estado de Prontidão Municipal».');
  }
  if (!ehChave(INDICADORES_EXTERNOS, chave)) throw new ErroHttp(400, 'Indicador inválido (perigo de incêndio rural ou EPE).');
  const valores = INDICADORES_EXTERNOS[chave];
  const v = texto(valor);
  if (!ehChave(valores, v)) throw new ErroHttp(400, 'Valor inválido para este indicador.');
  executar('INSERT OR REPLACE INTO pc_indicadores (chave, valor, atualizado_por, atualizado_em) VALUES (?, ?, ?, ?)',
    chave, v, utilizador.id, agora());
  avisarAtualizacao('pc');
  return indicador(chave);
}

// ---------------------------------------------------------------------
// Estado geral (sala de operações, banner, painel)
// ---------------------------------------------------------------------

/** Resumo para o painel: { situacao_alerta, pmepc_ativo, epm }. */
export function situacaoPC() {
  return {
    situacao_alerta: estadoInterruptor('situacao_alerta').ativo,
    pmepc_ativo: estadoInterruptor('pmepc').ativo,
    epm: epmAtual()
  };
}

/** Estado completo (GET /api/pc/estado). Os rascunhos só contam para os membros do SMPC. */
export function estadoPC(utilizador) {
  const situacao = estadoInterruptor('situacao_alerta');
  const pmepc = estadoInterruptor('pmepc');
  const ccom = estadoInterruptor('ccom');

  const nivelEpm = epmAtual();
  const indicadorEpm = indicador('epm');
  const ultimoEpm = ultimoEvento(['alterar_epm']);
  const eventoEpm = ultimoEpm && Number(ultimoEpm.valor) === nivelEpm ? ultimoEpm : null;
  const cmpc = ultimoEvento(['convocar_cmpc']);
  const epe = indicador('epe');
  const perigo = indicador('perigo_incendio');

  return {
    exercicio: AVISO_EXERCICIO,
    situacao_alerta: {
      ativa: situacao.ativo, desde: situacao.desde, por_nome: situacao.por_nome,
      por_cargo: situacao.por_cargo, mensagem: situacao.mensagem
    },
    pmepc,
    ccom,
    epm: {
      nivel: nivelEpm, rotulo: NIVEIS_EPM[nivelEpm].rotulo,
      desde: eventoEpm?.criado_em ?? indicadorEpm?.atualizado_em ?? null,
      por_nome: eventoEpm?.por_nome ?? indicadorEpm?.atualizado_por_nome ?? null
    },
    cmpc: {
      ultima_convocacao: cmpc ? { criado_em: cmpc.criado_em, por_nome: cmpc.por_nome, mensagem: cmpc.mensagem } : null
    },
    epe: { nivel: epe?.valor ?? 'normal', atualizado_em: epe?.atualizado_em ?? null },
    perigo_incendio: { classe: perigo?.valor ?? 'reduzido', atualizado_em: perigo?.atualizado_em ?? null },
    avisos_meteo: listarAvisosMeteo({ apenasAtivos: true }),
    alertas_ativos: alertasAtivos(),
    rascunhos: utilizador.permissoes.protecao_civil
      ? umaLinha("SELECT COUNT(*) AS n FROM alertas WHERE estado = 'rascunho'").n
      : 0,
    eventos: listarEventos(20)
  };
}

// ---------------------------------------------------------------------
// Informação de referência (cargos, contactos, modelos de aviso)
// ---------------------------------------------------------------------

/** Cargos e competências (módulo de dados) + quem os ocupa agora (pelo perfil). */
export function cargosPC() {
  const lista = Array.isArray(dadosPC.cargosPC) ? dadosPC.cargosPC : [];
  return lista.map((cargo) => ({
    ...cargo,
    competencias: cargo.competencias ?? [],
    ocupantes: cargo.perfil
      ? todasLinhas('SELECT id, nome, cargo FROM funcionarios WHERE ativo = 1 AND perfil = ? ORDER BY nome', cargo.perfil)
      : []
  }));
}

/** Agentes de proteção civil e entidades de apoio (contactos fictícios, exceto o 112). */
export function contactosPC() {
  return todasLinhas('SELECT id, entidade, tipo, contacto, observacoes FROM pc_contactos ORDER BY ordem, id');
}

/** Modelos de aviso por risco (preenchem o formulário "Emitir aviso"). */
export function modelosAlerta() {
  return dadosPC.modelosAlerta ?? {};
}
