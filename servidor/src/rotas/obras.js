// =====================================================================
// Rotas das obras do concelho (montadas em /api/obras, com sessão).
// Todas exigem a permissão ver_obras. Alterar obras e agendar vistorias exige
// gerir_obras E que a obra seja acompanhada por uma das unidades que o chefe gere.
//   GET  /?estado=&tipo=&freguesia=&unidade_id=&q=&atrasadas=1
//        estado aceita um estado (em_curso), uma lista (em_curso,suspensa) ou um GRUPO
//        com o prefixo "grupo:" (grupo:vistoria, grupo:parada...) — ver GRUPOS_OBRA.
//   GET  /:id                 detalhe + histórico + vistorias + ações permitidas
//   POST /                    nova obra (código gerado se faltar: EMP-, PROC-, LOT-, SMAS-<n>/<ano>)
//   PUT  /:id                 atualizar obra (mensagem obrigatória → histórico)
//   POST /:id/vistorias       agendar vistoria (cria a ocorrência VT- com a equipa)
// =====================================================================
import express from 'express';
import { umaLinha, todasLinhas, executar, transacao, marcadores } from '../bd/ligacao.js';
import { ESTADOS_OBRA, GRUPOS_OBRA, TIPOS_OBRA, FREGUESIAS, normalizarFreguesia } from '../constantes.js';
import { exigirPermissao, unidadesDescendentes } from '../servicos/permissoes.js';
import {
  obterObra, registarHistoricoObra, obraAtrasada, resumoObras, aguardarRececaoDefinitiva
} from '../servicos/obras.js';
import { criarVistoria, listarResumo } from '../servicos/ocorrencias.js';
import { notificar, avisarAtualizacao } from '../servicos/notificacoes.js';
import { agora, hoje, ErroHttp, texto, inteiro, decimal, dataValida, ehChave } from '../utils.js';

const router = express.Router();
router.use(exigirPermissao('ver_obras'));

// Estado inicial de uma obra nova, conforme o tipo (percursos típicos da spec 05).
const ESTADO_INICIAL = { empreitada: 'em_projeto', particular: 'em_apreciacao', loteamento: 'em_apreciacao', rede_smas: 'em_projeto' };

// Nomes legíveis dos campos de data (para as mensagens de erro).
const ROTULOS_DATAS = { data_inicio: 'data de início', data_fim_prevista: 'data de fim prevista', data_conclusao: 'data de conclusão' };

// Nomes dos campos para o texto automático do histórico ("Alterado: fim previsto, técnico...").
const ROTULOS_CAMPOS = {
  designacao: 'designação', descricao: 'descrição', morada: 'morada', freguesia: 'freguesia',
  latitude: 'localização', longitude: 'localização', entidade: 'entidade', valor: 'valor',
  data_inicio: 'data de início', data_fim_prevista: 'fim previsto', data_conclusao: 'data de conclusão',
  tecnico_id: 'técnico responsável'
};

// Linha "resumo" de uma obra (lista e detalhe). vistorias_pendentes = vistorias ainda por concluir.
const SELECT_OBRA = `
  SELECT o.id, o.codigo, o.designacao, o.tipo, o.estado, o.morada, o.freguesia, o.latitude, o.longitude, o.entidade,
         o.valor, o.percentagem, o.data_inicio, o.data_fim_prevista, o.data_conclusao, o.unidade_id,
         u.sigla AS unidade_sigla, o.tecnico_id, t.nome AS tecnico_nome, o.atualizada_em,
         (SELECT COUNT(*) FROM ocorrencias v WHERE v.obra_id = o.id AND v.tipo = 'vistoria'
             AND v.estado NOT IN ('resolvida', 'encerrada', 'arquivada')) AS vistorias_pendentes
  FROM obras o
  JOIN unidades u ON u.id = o.unidade_id
  LEFT JOIN funcionarios t ON t.id = o.tecnico_id`;

function formatarObra(linha, dataHoje = hoje()) {
  return { ...linha, atrasada: obraAtrasada(linha, dataHoje) };
}

// ---------------------------------------------------------------------
// Permissões sobre uma obra
// ---------------------------------------------------------------------
function podeGerirObra(utilizador, obra) {
  return utilizador.permissoes.gerir_obras && utilizador.unidades_geridas.includes(obra.unidade_id);
}

function acoesObra(utilizador, obra) {
  if (!podeGerirObra(utilizador, obra)) return [];
  return obra.estado === 'arquivada' ? ['editar'] : ['editar', 'agendar_vistoria'];
}

function exigirGestao(utilizador, obra) {
  if (!utilizador.permissoes.gerir_obras) throw new ErroHttp(403, 'Não tem permissão para alterar obras.');
  if (!utilizador.unidades_geridas.includes(obra.unidade_id)) {
    throw new ErroHttp(403, 'Só pode alterar as obras acompanhadas pelas unidades que chefia.');
  }
}

// ---------------------------------------------------------------------
// Leitura e validação dos campos (undefined = campo não enviado; null = limpar)
// ---------------------------------------------------------------------
const vazio = (v) => v === null || (typeof v === 'string' && v.trim() === '');

function lerEstado(valor) {
  if (valor === undefined) return undefined;
  if (!ehChave(ESTADOS_OBRA, valor)) throw new ErroHttp(400, 'Estado de obra inválido.');
  return valor;
}

function lerPercentagem(valor) {
  if (valor === undefined) return undefined;
  const n = inteiro(valor);
  if (n === null || n < 0 || n > 100) {
    throw new ErroHttp(400, 'A percentagem de execução tem de ser um número inteiro entre 0 e 100.');
  }
  return n;
}

function lerData(valor, campo) {
  if (valor === undefined) return undefined;
  if (vazio(valor)) return null;
  const data = String(valor).trim();
  if (!dataValida(data)) throw new ErroHttp(400, `Data inválida em «${ROTULOS_DATAS[campo] ?? campo}» (use AAAA-MM-DD).`);
  return data;
}

function lerValor(valor) {
  if (valor === undefined) return undefined;
  if (vazio(valor)) return null;
  const n = decimal(valor);
  if (n === null || n < 0) throw new ErroHttp(400, 'Valor inválido (em euros, sem IVA).');
  return n;
}

function lerCoordenada(valor, limite, campo) {
  if (valor === undefined) return undefined;
  if (vazio(valor)) return null;
  const n = decimal(valor);
  if (n === null || Math.abs(n) > limite) throw new ErroHttp(400, `Coordenada inválida («${campo}»).`);
  return n;
}

function lerFreguesia(valor) {
  if (valor === undefined) return undefined;
  if (vazio(valor)) return null;
  const nome = normalizarFreguesia(valor);
  if (!nome) throw new ErroHttp(400, 'Freguesia desconhecida.');
  return nome;
}

function lerTexto(valor, max) {
  return valor === undefined ? undefined : texto(valor, max);
}

// O técnico responsável tem de trabalhar numa das unidades que o chefe gere.
function lerTecnico(utilizador, valor) {
  if (valor === undefined) return undefined;
  if (vazio(valor)) return null;
  const id = inteiro(valor);
  const f = id === null ? null : umaLinha('SELECT id, unidade_id FROM funcionarios WHERE id = ? AND ativo = 1', id);
  if (!f || !utilizador.unidades_geridas.includes(f.unidade_id)) {
    throw new ErroHttp(400, 'O técnico responsável tem de ser alguém das unidades que chefia.');
  }
  return f.id;
}

// Campos editáveis de uma obra (lista fixa: os nomes das colunas nunca vêm do pedido).
function lerCamposObra(utilizador, dados) {
  return {
    designacao: lerTexto(dados.designacao, 200),
    descricao: lerTexto(dados.descricao, 4000),
    estado: lerEstado(dados.estado),
    percentagem: lerPercentagem(dados.percentagem),
    morada: lerTexto(dados.morada, 300),
    freguesia: lerFreguesia(dados.freguesia),
    latitude: lerCoordenada(dados.latitude, 90, 'latitude'),
    longitude: lerCoordenada(dados.longitude, 180, 'longitude'),
    entidade: lerTexto(dados.entidade, 200),
    valor: lerValor(dados.valor),
    data_inicio: lerData(dados.data_inicio, 'data_inicio'),
    data_fim_prevista: lerData(dados.data_fim_prevista, 'data_fim_prevista'),
    data_conclusao: lerData(dados.data_conclusao, 'data_conclusao'),
    tecnico_id: lerTecnico(utilizador, dados.tecnico_id)
  };
}

// estado=em_curso | estado=em_curso,suspensa | estado=grupo:vistoria (pode misturar: grupo:parada,em_curso)
function estadosDoFiltro(valor) {
  const estados = new Set();
  for (const parte of String(valor).split(',').map((p) => p.trim()).filter(Boolean)) {
    if (parte.startsWith('grupo:')) {
      const grupo = parte.slice('grupo:'.length);
      if (!ehChave(GRUPOS_OBRA, grupo)) throw new ErroHttp(400, `Grupo de estados desconhecido: «${grupo}».`);
      for (const [chave, e] of Object.entries(ESTADOS_OBRA)) if (e.grupo === grupo) estados.add(chave);
    } else if (ehChave(ESTADOS_OBRA, parte)) {
      estados.add(parte);
    } else {
      throw new ErroHttp(400, `Estado de obra desconhecido: «${parte}».`);
    }
  }
  return [...estados];
}

// Escapa % e _ para a pesquisa com LIKE (o valor segue sempre como parâmetro).
function padraoPesquisa(q) {
  return `%${String(q).trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

// Contagens para os chips de filtro (todas as chaves, pela ordem das constantes).
function contagensObras(obras) {
  const zeros = (objeto) => Object.fromEntries(Object.keys(objeto).map((k) => [k, 0]));
  const porEstado = zeros(ESTADOS_OBRA);
  const porGrupo = zeros(GRUPOS_OBRA);
  const porTipo = zeros(TIPOS_OBRA);
  for (const o of obras) {
    porEstado[o.estado] = (porEstado[o.estado] ?? 0) + 1;
    const grupo = ESTADOS_OBRA[o.estado]?.grupo;
    if (grupo) porGrupo[grupo]++;
    porTipo[o.tipo] = (porTipo[o.tipo] ?? 0) + 1;
  }
  return { por_estado: porEstado, por_grupo: porGrupo, por_tipo: porTipo };
}

// Próximo código livre para o tipo e o ano: 'EMP-08/2026', 'PROC-413/2026'...
function proximoCodigoObra(tipo, ano) {
  const prefixo = TIPOS_OBRA[tipo].prefixo;
  const padrao = new RegExp(`^${prefixo}-(\\d+)/${ano}$`);
  let maior = 0;
  for (const { codigo } of todasLinhas('SELECT codigo FROM obras WHERE codigo LIKE ?', `${prefixo}-%/${ano}`)) {
    const m = padrao.exec(codigo);
    if (m) maior = Math.max(maior, Number(m[1]));
  }
  return `${prefixo}-${String(maior + 1).padStart(2, '0')}/${ano}`;
}

// Equipa ativa de uma vistoria (para a tabela de vistorias do detalhe).
function equipaDaVistoria(ocorrenciaId) {
  return todasLinhas(
    `SELECT e.funcionario_id, f.nome, e.estado FROM ocorrencia_equipa e JOIN funcionarios f ON f.id = e.funcionario_id
     WHERE e.ocorrencia_id = ? AND e.ativo = 1 ORDER BY e.id`,
    ocorrenciaId
  );
}

/** Detalhe de uma obra (GET /:id e resposta das alterações). */
function detalheObra(id, utilizador) {
  const n = inteiro(id);
  const linha = n === null ? null : umaLinha(`${SELECT_OBRA} WHERE o.id = ?`, n);
  if (!linha) throw new ErroHttp(404, 'Obra não encontrada.');
  const extra = umaLinha('SELECT descricao, criada_em FROM obras WHERE id = ?', n);
  return {
    ...formatarObra(linha),
    descricao: extra.descricao,
    criada_em: extra.criada_em,
    unidade: umaLinha('SELECT id, sigla, nome FROM unidades WHERE id = ?', linha.unidade_id),
    tecnico: linha.tecnico_id
      ? umaLinha(
        `SELECT f.id, f.nome, f.cargo, f.telefone, f.email, u.sigla AS unidade_sigla
         FROM funcionarios f JOIN unidades u ON u.id = f.unidade_id WHERE f.id = ?`, linha.tecnico_id)
      : null,
    // linha do tempo, mais antigas primeiro (como nas ocorrências)
    historico: todasLinhas(
      `SELECT h.id, h.estado, h.percentagem, h.mensagem, h.funcionario_id, f.nome AS funcionario_nome, h.criado_em
       FROM obra_historico h LEFT JOIN funcionarios f ON f.id = h.funcionario_id
       WHERE h.obra_id = ? ORDER BY h.criado_em, h.id`, n),
    // vistorias = ocorrências do tipo "vistoria" desta obra (resumo + resultado + equipa)
    vistorias: listarResumo("o.tipo = 'vistoria' AND o.obra_id = ?", [n], 'o.data_agendada DESC, o.id DESC', 100, utilizador.id)
      .map((v) => ({ ...v, equipa: equipaDaVistoria(v.id) })),
    acoes_permitidas: acoesObra(utilizador, linha)
  };
}

// ---------------------------------------------------------------------
// GET /api/obras — lista com filtros, contagens e totais
// ---------------------------------------------------------------------
router.get('/', (req, res) => {
  const condicoes = [];
  const params = [];
  if (req.query.tipo) {
    const tipos = String(req.query.tipo).split(',').map((t) => t.trim()).filter(Boolean);
    for (const t of tipos) if (!ehChave(TIPOS_OBRA, t)) throw new ErroHttp(400, `Tipo de obra desconhecido: «${t}».`);
    condicoes.push(`o.tipo IN (${marcadores(tipos.length)})`);
    params.push(...tipos);
  }
  if (req.query.freguesia) {
    const freguesia = normalizarFreguesia(req.query.freguesia);
    if (!freguesia) throw new ErroHttp(400, 'Freguesia desconhecida.');
    condicoes.push('o.freguesia = ?');
    params.push(freguesia);
  }
  if (req.query.unidade_id) {
    const id = inteiro(req.query.unidade_id);
    if (id === null) throw new ErroHttp(400, 'Unidade inválida.');
    const ids = unidadesDescendentes(id);
    condicoes.push(`o.unidade_id IN (${marcadores(ids.length)})`);
    params.push(...ids);
  }
  if (req.query.q && String(req.query.q).trim()) {
    const padrao = padraoPesquisa(req.query.q);
    condicoes.push("(o.codigo LIKE ? ESCAPE '\\' OR o.designacao LIKE ? ESCAPE '\\' OR o.morada LIKE ? ESCAPE '\\' " +
      "OR o.entidade LIKE ? ESCAPE '\\')");
    params.push(padrao, padrao, padrao, padrao);
  }
  const where = condicoes.length ? condicoes.join(' AND ') : '1 = 1';
  const dataHoje = hoje();
  const base = todasLinhas(`${SELECT_OBRA} WHERE ${where} ORDER BY o.atualizada_em DESC, o.id DESC`, ...params)
    .map((l) => formatarObra(l, dataHoje));

  // As contagens e os totais ignoram o filtro "estado" (os chips mostram quantas há em cada
  // estado/grupo), mas respeitam os restantes filtros (tipo, freguesia, unidade, pesquisa).
  let obras = base;
  if (req.query.estado) {
    const estados = estadosDoFiltro(req.query.estado);
    obras = obras.filter((o) => estados.includes(o.estado));
  }
  if (['1', 'true'].includes(String(req.query.atrasadas ?? ''))) obras = obras.filter((o) => o.atrasada);

  res.json({ obras, contagens: contagensObras(base), totais: resumoObras(base) });
});

// ---------------------------------------------------------------------
// GET /api/obras/:id
// ---------------------------------------------------------------------
router.get('/:id', (req, res) => {
  res.json(detalheObra(req.params.id, req.utilizador));
});

// ---------------------------------------------------------------------
// POST /api/obras — nova obra (gerir_obras, numa das unidades geridas)
// ---------------------------------------------------------------------
router.post('/', (req, res) => {
  const u = req.utilizador;
  if (!u.permissoes.gerir_obras) throw new ErroHttp(403, 'Não tem permissão para registar obras.');
  const dados = req.body ?? {};
  const tipo = texto(dados.tipo);
  if (!ehChave(TIPOS_OBRA, tipo)) throw new ErroHttp(400, 'Tipo de obra inválido.');
  const campos = lerCamposObra(u, dados);
  if (!campos.designacao) throw new ErroHttp(400, 'Indique a designação da obra.');

  const unidadeId = vazio(dados.unidade_id ?? null) ? u.unidade.id : inteiro(dados.unidade_id);
  if (unidadeId === null || !umaLinha('SELECT id FROM unidades WHERE id = ?', unidadeId)) {
    throw new ErroHttp(400, 'Unidade responsável inválida.');
  }
  if (!u.unidades_geridas.includes(unidadeId)) throw new ErroHttp(403, 'Só pode registar obras das unidades que chefia.');

  const estado = campos.estado ?? ESTADO_INICIAL[tipo];
  const concluida = ['concluida', 'rececao_provisoria'].includes(estado);
  const percentagem = campos.percentagem ?? (concluida ? 100 : 0);
  const dataConclusao = campos.data_conclusao ?? (estado === 'concluida' ? hoje() : null);
  // Sem coordenadas: usa o centro da freguesia (o marcador aparece no mapa).
  const centro = FREGUESIAS.find((f) => f.nome === campos.freguesia);
  const latitude = campos.latitude ?? centro?.latitude ?? null;
  const longitude = campos.longitude ?? centro?.longitude ?? null;
  const tecnicoId = campos.tecnico_id ?? null;
  const quando = agora();

  const { id, codigo } = transacao(() => {
    const cod = texto(dados.codigo, 40) ?? proximoCodigoObra(tipo, quando.slice(0, 4));
    if (umaLinha('SELECT id FROM obras WHERE codigo = ?', cod)) throw new ErroHttp(409, `Já existe uma obra com o código ${cod}.`);
    const { lastInsertRowid } = executar(
      `INSERT INTO obras (codigo, designacao, tipo, estado, descricao, morada, freguesia, latitude, longitude, entidade, valor,
         percentagem, data_inicio, data_fim_prevista, data_conclusao, unidade_id, tecnico_id, criada_em, atualizada_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      cod, campos.designacao, tipo, estado, campos.descricao ?? null, campos.morada ?? null, campos.freguesia ?? null,
      latitude, longitude, campos.entidade ?? null, campos.valor ?? null, percentagem, campos.data_inicio ?? null,
      campos.data_fim_prevista ?? null, dataConclusao, unidadeId, tecnicoId, quando, quando
    );
    registarHistoricoObra(lastInsertRowid, {
      funcionario_id: u.id, estado, percentagem, criado_em: quando,
      mensagem: texto(dados.mensagem, 2000) ?? 'Obra registada na consola.'
    });
    return { id: lastInsertRowid, codigo: cod };
  });

  if (tecnicoId && tecnicoId !== u.id) {
    notificar(tecnicoId, {
      tipo: 'obra', titulo: `Nova obra atribuída: ${codigo}`, mensagem: campos.designacao, ref_tipo: 'obra', ref_id: id
    });
  }
  avisarAtualizacao('obra', id);
  res.status(201).json(detalheObra(id, u));
});

// ---------------------------------------------------------------------
// PUT /api/obras/:id — atualizar (gerir_obras + unidade gerida; mensagem obrigatória)
// ---------------------------------------------------------------------
router.put('/:id', (req, res) => {
  const u = req.utilizador;
  const obra = obterObra(inteiro(req.params.id));
  exigirGestao(u, obra);
  const dados = req.body ?? {};
  const mensagem = texto(dados.mensagem, 2000);
  if (!mensagem) throw new ErroHttp(400, 'Descreva a atualização (a mensagem é obrigatória).');

  const campos = lerCamposObra(u, dados);
  if (campos.designacao === null) throw new ErroHttp(400, 'A designação não pode ficar vazia.');
  // Valores finais = os enviados ou, se faltarem, os atuais.
  const novo = { ...obra };
  for (const [campo, valor] of Object.entries(campos)) if (valor !== undefined) novo[campo] = valor;

  // Regras automáticas quando o estado muda.
  if (novo.estado !== obra.estado) {
    if (novo.estado === 'concluida') {
      if (campos.percentagem === undefined) novo.percentagem = 100;
      if (campos.data_conclusao === undefined && !novo.data_conclusao) novo.data_conclusao = hoje();
    }
    if (novo.estado === 'rececao_provisoria' && campos.percentagem === undefined) novo.percentagem = 100;
    if (obra.estado === 'concluida' && campos.data_conclusao === undefined) novo.data_conclusao = null;
  }

  const mudouEstado = novo.estado !== obra.estado;
  const mudouPercentagem = novo.percentagem !== obra.percentagem;
  const outras = [...new Set(Object.keys(ROTULOS_CAMPOS).filter((c) => novo[c] !== obra[c]).map((c) => ROTULOS_CAMPOS[c]))];
  const textoHistorico = outras.length ? `${mensagem} (Alterado: ${outras.join(', ')}.)` : mensagem;
  const quando = agora();

  transacao(() => {
    executar(
      `UPDATE obras SET designacao = ?, descricao = ?, estado = ?, percentagem = ?, morada = ?, freguesia = ?, latitude = ?,
         longitude = ?, entidade = ?, valor = ?, data_inicio = ?, data_fim_prevista = ?, data_conclusao = ?, tecnico_id = ?,
         atualizada_em = ?
       WHERE id = ?`,
      novo.designacao, novo.descricao, novo.estado, novo.percentagem, novo.morada, novo.freguesia, novo.latitude,
      novo.longitude, novo.entidade, novo.valor, novo.data_inicio, novo.data_fim_prevista, novo.data_conclusao,
      novo.tecnico_id, quando, obra.id
    );
    registarHistoricoObra(obra.id, {
      funcionario_id: u.id, criado_em: quando, mensagem: textoHistorico,
      estado: mudouEstado ? novo.estado : null,
      percentagem: mudouPercentagem || mudouEstado ? novo.percentagem : null
    });
  });

  // Notificações: o técnico responsável (se não foi ele a alterar) e o anterior, se mudou.
  if (novo.tecnico_id && novo.tecnico_id !== u.id) {
    const novoTecnico = novo.tecnico_id !== obra.tecnico_id;
    notificar(novo.tecnico_id, {
      tipo: 'obra',
      titulo: novoTecnico ? `Foi designado(a) técnico(a) responsável pela obra ${obra.codigo}` : `Obra atualizada: ${obra.codigo}`,
      mensagem, ref_tipo: 'obra', ref_id: obra.id
    });
  }
  if (obra.tecnico_id && obra.tecnico_id !== novo.tecnico_id && obra.tecnico_id !== u.id) {
    notificar(obra.tecnico_id, {
      tipo: 'obra', titulo: `Obra atualizada: ${obra.codigo}`,
      mensagem: `Deixou de ser o(a) técnico(a) responsável. ${mensagem}`, ref_tipo: 'obra', ref_id: obra.id
    });
  }
  avisarAtualizacao('obra', obra.id);
  res.json(detalheObra(obra.id, u));
});

// ---------------------------------------------------------------------
// POST /api/obras/:id/vistorias — agendar vistoria
// { tipo_vistoria, data_agendada: 'AAAA-MM-DD HH:MM', funcionario_ids, instrucoes?, descricao?, prioridade? }
// ---------------------------------------------------------------------
router.post('/:id/vistorias', (req, res) => {
  const u = req.utilizador;
  const obra = obterObra(inteiro(req.params.id));

  // O motor das ocorrências confirma as permissões (gerir_obras e unidade da obra → 403),
  // o estado da obra (arquivada → 409) e a data (no passado → 400); cria a vistoria VT-
  // (equipa, notificações "Vistoria agendada") e passa a obra "em execução" para
  // "a aguardar vistoria".
  const dados = req.body ?? {};
  const { vistoria } = criarVistoria(u, obra.id, dados);
  if (dados.tipo_vistoria === 'rececao_definitiva' && obra.estado === 'rececao_provisoria') {
    aguardarRececaoDefinitiva(obra.id, { funcionario_id: u.id, numero: vistoria.numero });
    avisarAtualizacao('obra', obra.id);
  }
  res.status(201).json({ obra: detalheObra(obra.id, u), vistoria });
});

export default router;
