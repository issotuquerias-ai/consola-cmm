// =====================================================================
// Permissões: níveis hierárquicos, unidades geridas por cada chefe,
// flags de permissão do "utilizador" e as ações que cada pessoa pode fazer
// numa ocorrência. TODAS as verificações são feitas aqui, no servidor — os
// clientes só escondem botões, mas quem decide é sempre o servidor.
// Também aqui: as extensões desligadas (CMM_MODULOS, ver config.js → MODULOS)
// tiram as permissões correspondentes, e exigirModulo responde 404 às suas rotas.
// =====================================================================
import { umaLinha, todasLinhas, marcadores } from '../bd/ligacao.js';
import { PERFIS, PERMISSOES_PC, PERMISSOES_PC_VAZIAS, SIGLA_SMPC } from '../constantes.js';
import { MODULOS } from '../config.js';

// Resposta das rotas de uma extensão desligada (404: neste servidor, a rota "não existe").
export const MENSAGEM_MODULO_DESLIGADO = 'Este módulo está desligado neste servidor.';

// Nível do perfil: 1 (dirigente), 2 (chefia intermédia) ou 3 (trabalhador).
export function nivelDoPerfil(perfil) {
  return PERFIS[perfil]?.nivel ?? 3;
}

// [unidadeId, ...todas as unidades filhas, netas...] (consulta recursiva).
export function unidadesDescendentes(unidadeId) {
  const linhas = todasLinhas(
    `WITH RECURSIVE arvore(id) AS (
       SELECT ?
       UNION ALL
       SELECT u.id FROM unidades u JOIN arvore a ON u.unidade_mae_id = a.id
     )
     SELECT id FROM arvore`,
    unidadeId
  );
  return linhas.map((l) => l.id);
}

// Sobe na árvore até à unidade sem mãe (ex.: UMAU → DPTU; SMCRADARU → SMAS).
export function unidadeTopo(unidadeId) {
  let unidade = umaLinha('SELECT * FROM unidades WHERE id = ?', unidadeId);
  while (unidade?.unidade_mae_id) {
    unidade = umaLinha('SELECT * FROM unidades WHERE id = ?', unidade.unidade_mae_id);
  }
  return unidade;
}

// Lista de ids: a unidade e todas as unidades acima dela (mãe, avó...).
function unidadesAscendentes(unidadeId) {
  const ids = [];
  let unidade = umaLinha('SELECT id, unidade_mae_id FROM unidades WHERE id = ?', unidadeId);
  while (unidade) {
    ids.push(unidade.id);
    unidade = unidade.unidade_mae_id
      ? umaLinha('SELECT id, unidade_mae_id FROM unidades WHERE id = ?', unidade.unidade_mae_id)
      : null;
  }
  return ids;
}

// Resumo de uma unidade para o objeto utilizador.
function resumoUnidade(u) {
  return u ? { id: u.id, sigla: u.sigla, nome: u.nome, tipo: u.tipo } : null;
}

// true se alguma das unidades indicadas recebe queixas (GM, UMA, SGQR...).
function algumaRecebeQueixas(ids) {
  if (!ids.length) return false;
  return umaLinha(
    `SELECT 1 FROM unidades WHERE recebe_queixas = 1 AND id IN (${marcadores(ids.length)}) LIMIT 1`,
    ...ids
  ) !== null;
}

// true se alguma das unidades indicadas trabalha sobretudo na rua (unidades.ver_mapa = 1).
function algumaVeMapa(ids) {
  if (!ids.length) return false;
  return umaLinha(
    `SELECT 1 FROM unidades WHERE ver_mapa = 1 AND id IN (${marcadores(ids.length)}) LIMIT 1`,
    ...ids
  ) !== null;
}

// Constrói o objeto "utilizador" (spec 02 §3) a partir de uma linha de funcionarios.
// É o objeto devolvido no login, em GET /api/auth/eu e guardado em req.utilizador.
// "modulos": as extensões a considerar — por omissão, as ligadas neste servidor; a semente
// passa TODOS_OS_MODULOS, para os dados de demonstração serem sempre os mesmos.
export function construirUtilizador(funcionario, modulos = MODULOS) {
  const unidade = umaLinha('SELECT * FROM unidades WHERE id = ?', funcionario.unidade_id);
  const topo = unidadeTopo(funcionario.unidade_id);
  const nivel = nivelDoPerfil(funcionario.perfil);
  const ehSmpc = unidade?.sigla === SIGLA_SMPC;

  // Unidades geridas: chefes (nível 1 e 2) gerem a sua unidade e as que estão abaixo.
  let geridas = [];
  if (['presidente', 'vereador', 'coordenador_pc'].includes(funcionario.perfil)) {
    geridas = [unidade.id];
  } else if (nivel <= 2) {
    geridas = unidadesDescendentes(unidade.id);
  }

  const chefiar = nivel <= 2;
  const visaoGlobal = ['presidente', 'vereador'].includes(funcionario.perfil);
  const receberQueixas = algumaRecebeQueixas([unidade.id, ...geridas]);
  const verObras = Boolean(unidade?.ver_obras || topo?.ver_obras);
  const gerirObras = chefiar && Boolean(unidade?.gerir_obras || topo?.gerir_obras);
  // «Mapa do concelho»: quem trabalha numa unidade de rua, as chefias que gerem alguma
  // (ex.: a DAO gere a UMFC; o Diretor Delegado gere a DTRAS) e a Proteção Civil / visão
  // global — estas duas veem no mapa as ocorrências de todo o concelho (mapa_concelho).
  const mapaConcelho = ehSmpc || visaoGlobal;
  const verMapa = mapaConcelho || Boolean(unidade?.ver_mapa) || (chefiar && algumaVeMapa(geridas));
  // Extensões desligadas (CMM_MODULOS): as permissões delas ficam a false (os clientes escondem
  // os menus e os botões; as rotas respondem 404 — ver exigirModulo).
  const pc = modulos.protecao_civil ? (PERMISSOES_PC[funcionario.perfil] ?? PERMISSOES_PC_VAZIAS) : PERMISSOES_PC_VAZIAS;

  return {
    id: funcionario.id,
    nome: funcionario.nome,
    numero_mecanografico: funcionario.numero_mecanografico,
    cargo: funcionario.cargo,
    carreira: funcionario.carreira,
    perfil: funcionario.perfil,
    perfil_rotulo: PERFIS[funcionario.perfil]?.rotulo ?? funcionario.perfil,
    nivel,
    trabalho_terreno: funcionario.trabalho_terreno,
    telefone: funcionario.telefone,
    email: funcionario.email,
    unidade: resumoUnidade(unidade),
    unidade_topo: resumoUnidade(topo),
    unidades_geridas: geridas,
    permissoes: {
      chefiar,
      receber_queixas: receberQueixas,
      criar_ocorrencias: receberQueixas || chefiar || ehSmpc,
      ver_obras: modulos.obras && verObras,
      gerir_obras: modulos.obras && gerirObras,
      ver_mapa: modulos.mapa && verMapa,
      mapa_concelho: modulos.mapa && mapaConcelho,
      // «A minha assiduidade» (todos) e, para quem chefia, «Equipa e assiduidade»
      assiduidade: modulos.assiduidade,
      protecao_civil: modulos.protecao_civil && ehSmpc,
      pc_niveis: [...pc.pc_niveis],
      pc_validar: pc.pc_validar,
      pc_terminar_alertas: pc.pc_terminar_alertas,
      pc_situacao_alerta: pc.pc_situacao_alerta,
      pc_pmepc: pc.pc_pmepc,
      pc_cmpc: pc.pc_cmpc,
      pc_ccom: pc.pc_ccom,
      pc_epm_max: pc.pc_epm_max,
      visao_global: visaoGlobal
    }
  };
}

// Ids dos chefes (nível ≤ 2, ativos) cujas unidades geridas incluem a unidade:
// são os chefes da própria unidade e das unidades acima dela.
export function chefesDaUnidade(unidadeId) {
  const ids = unidadesAscendentes(unidadeId);
  if (!ids.length) return [];
  const linhas = todasLinhas(
    `SELECT id, perfil FROM funcionarios WHERE ativo = 1 AND unidade_id IN (${marcadores(ids.length)}) ORDER BY id`,
    ...ids
  );
  return linhas.filter((f) => nivelDoPerfil(f.perfil) <= 2).map((f) => f.id);
}

// Middleware: 403 se o utilizador não tiver a flag de permissão indicada.
export function exigirPermissao(nome) {
  return (req, res, next) => {
    if (!req.utilizador?.permissoes?.[nome]) {
      return res.status(403).json({ erro: 'Não tem permissão para esta operação.' });
    }
    next();
  };
}

// Middleware: 404 se a extensão indicada (tempo_real, fotografias, mapa, obras, assiduidade,
// protecao_civil) estiver desligada neste servidor. Vem ANTES do exigirSessao: com o módulo
// desligado a rota não existe, com ou sem sessão.
export function exigirModulo(nome) {
  return (req, res, next) => {
    if (!MODULOS[nome]) return res.status(404).json({ erro: MENSAGEM_MODULO_DESLIGADO });
    next();
  };
}

// true se a unidade recebe queixas (unidade recetora: GM, UMA, SGQR...).
export function ehUnidadeRecetora(unidadeId) {
  return umaLinha('SELECT 1 FROM unidades WHERE id = ? AND recebe_queixas = 1', unidadeId) !== null;
}

// Ids das unidades recetoras a que o utilizador pertence ou que gere
// (usado nas vistas "triagem" e "acompanhamento" da lista de ocorrências).
export function unidadesRecetorasDe(utilizador) {
  const ids = [...new Set([utilizador.unidade.id, ...utilizador.unidades_geridas])];
  return todasLinhas(
    `SELECT id FROM unidades WHERE recebe_queixas = 1 AND id IN (${marcadores(ids.length)}) ORDER BY id`,
    ...ids
  ).map((l) => l.id);
}

// Quem pode ver uma ocorrência (spec 02 §4).
export function podeVerOcorrencia(utilizador, oc) {
  if (utilizador.permissoes.visao_global) return true;
  const geridas = utilizador.unidades_geridas;
  if (geridas.includes(oc.unidade_atual_id)) return true;
  if (geridas.includes(oc.unidade_origem_id) || oc.unidade_origem_id === utilizador.unidade.id) return true;
  if (oc.criada_por === utilizador.id) return true;
  const naEquipa = umaLinha(
    'SELECT 1 FROM ocorrencia_equipa WHERE ocorrencia_id = ? AND funcionario_id = ? LIMIT 1',
    oc.id, utilizador.id
  );
  if (naEquipa) return true;
  if (geridas.length) {
    const lista = marcadores(geridas.length);
    const passou = umaLinha(
      `SELECT 1 FROM ocorrencia_historico WHERE ocorrencia_id = ?
         AND (unidade_de_id IN (${lista}) OR unidade_para_id IN (${lista})) LIMIT 1`,
      oc.id, ...geridas, ...geridas
    );
    if (passou) return true;
  }
  return false;
}

/**
 * A MESMA regra de podeVerOcorrencia, escrita como condição SQL sobre o alias "o"
 * da tabela ocorrencias. As listas (GET /api/ocorrencias e o painel) juntam-na
 * sempre à condição da vista, por isso nunca mostram ocorrências que a pessoa
 * não possa abrir. O texto SQL é constante (só muda o número de "?");
 * os valores seguem em "params".
 * @returns {{sql:string, params:Array}}
 */
export function filtroVisibilidade(utilizador) {
  if (utilizador.permissoes.visao_global) return { sql: '1 = 1', params: [] };
  const geridas = utilizador.unidades_geridas;
  const origens = [...new Set([utilizador.unidade.id, ...geridas])];
  const partes = [
    `o.unidade_origem_id IN (${marcadores(origens.length)})`,
    'o.criada_por = ?',
    'EXISTS (SELECT 1 FROM ocorrencia_equipa ve WHERE ve.ocorrencia_id = o.id AND ve.funcionario_id = ?)'
  ];
  const params = [...origens, utilizador.id, utilizador.id];
  if (geridas.length) {
    const lista = marcadores(geridas.length);
    partes.push(
      `o.unidade_atual_id IN (${lista})`,
      `EXISTS (SELECT 1 FROM ocorrencia_historico vh WHERE vh.ocorrencia_id = o.id
                 AND (vh.unidade_de_id IN (${lista}) OR vh.unidade_para_id IN (${lista})))`
    );
    params.push(...geridas, ...geridas, ...geridas);
  }
  return { sql: `(${partes.join(' OR ')})`, params };
}

// Estados de partida de cada ação (tabela da spec 02 §4).
const ESTADOS_DAS_ACOES = {
  encaminhar: ['registada', 'encaminhada', 'atribuida', 'em_curso', 'em_espera', 'resolvida'],
  devolver: ['encaminhada'],
  enviar_equipa: ['encaminhada', 'atribuida', 'em_curso', 'em_espera'],
  progresso: ['atribuida', 'em_curso', 'em_espera'],
  informar_estado: ['encaminhada', 'atribuida', 'em_curso', 'em_espera'],
  marcar_resolvida: ['atribuida', 'em_curso', 'em_espera'],
  encerrar: ['encaminhada', 'atribuida', 'em_curso', 'em_espera', 'resolvida'],
  arquivar: ['registada', 'encaminhada'],
  reabrir: ['encerrada', 'arquivada']
};

// Papéis do utilizador em relação a uma ocorrência.
function papeisNaOcorrencia(utilizador, oc) {
  const geridas = utilizador.unidades_geridas;
  const membro = umaLinha(
    'SELECT estado FROM ocorrencia_equipa WHERE ocorrencia_id = ? AND funcionario_id = ? AND ativo = 1',
    oc.id, utilizador.id
  );
  const origemRecetora = ehUnidadeRecetora(oc.unidade_origem_id);
  return {
    // chefe da unidade onde a ocorrência está agora
    chefeAtual: utilizador.nivel <= 2 && geridas.includes(oc.unidade_atual_id),
    // pertence/gere a unidade recetora onde a ocorrência foi registada
    recetorOrigem: origemRecetora &&
      (oc.unidade_origem_id === utilizador.unidade.id || geridas.includes(oc.unidade_origem_id)),
    origemRecetora,
    // elemento ativo da equipa que ainda não concluiu o seu trabalho
    membroAtivo: membro !== null && membro.estado !== 'concluido'
  };
}

// Calcula as ações. Com ignorarEstado = true responde à pergunta "teria o papel
// certo para esta ação?" — serve para distinguir 403 (sem permissão) de 409 (estado).
function avaliarAcoes(utilizador, oc, ignorarEstado) {
  const { chefeAtual, recetorOrigem, origemRecetora, membroAtivo } = papeisNaOcorrencia(utilizador, oc);
  const e = oc.estado;
  const em = (acao) => ignorarEstado || ESTADOS_DAS_ACOES[acao].includes(e);
  const ehEstado = (estado) => ignorarEstado || e === estado;
  const acoes = [];

  if ((recetorOrigem && ehEstado('registada')) || (chefeAtual && em('encaminhar'))) acoes.push('encaminhar');
  if (chefeAtual && origemRecetora && oc.unidade_origem_id !== oc.unidade_atual_id && em('devolver')) acoes.push('devolver');
  if (chefeAtual && em('enviar_equipa')) acoes.push('enviar_equipa');
  if (membroAtivo && em('progresso')) acoes.push('progresso');
  if ((chefeAtual || membroAtivo) && em('informar_estado')) acoes.push('informar_estado');
  if (chefeAtual && em('marcar_resolvida')) acoes.push('marcar_resolvida');
  if (chefeAtual && em('encerrar')) acoes.push('encerrar');
  if ((recetorOrigem && ehEstado('registada')) || (chefeAtual && ehEstado('encaminhada'))) acoes.push('arquivar');
  if ((chefeAtual || recetorOrigem) && em('reabrir')) acoes.push('reabrir');
  acoes.push('nota'); // quem pode ver a ocorrência pode sempre deixar uma nota
  // fotografias: só com a extensão E2 ligada
  if (MODULOS.fotografias && (membroAtivo || chefeAtual || recetorOrigem) && (ignorarEstado || e !== 'arquivada')) acoes.push('anexo');
  return acoes;
}

// Ações permitidas ao utilizador nesta ocorrência (os clientes só mostram estes botões).
// Valores possíveis: encaminhar, devolver, enviar_equipa, progresso, informar_estado,
// marcar_resolvida, encerrar, arquivar, reabrir, nota, anexo (este só com as fotografias ligadas).
export function acoesPermitidas(utilizador, oc) {
  if (!podeVerOcorrencia(utilizador, oc)) return [];
  return avaliarAcoes(utilizador, oc, false);
}

// true se o utilizador teria o papel necessário para a ação, ignorando o estado atual.
export function temPapelParaAcao(utilizador, oc, acao) {
  if (!podeVerOcorrencia(utilizador, oc)) return false;
  return avaliarAcoes(utilizador, oc, true).includes(acao);
}

/**
 * true se "alvo" for um PAR (ou uma chefia acima) de "chefe" na MESMA unidade:
 * um encarregado não decide sobre outro encarregado da mesma unidade, o Vereador
 * não decide sobre o Presidente. Exceção: o Presidente da Câmara decide sobre
 * todos os membros do SMPC (a sua unidade).
 * Não se usa uma regra simples de "nível inferior": o Diretor Delegado e os chefes
 * de divisão dos SMAS são ambos de nível 1, mas estão em unidades diferentes.
 * @param {{perfil:string, unidade_id:number}} chefe
 * @param {{perfil:string, unidade_id:number}} alvo
 */
export function ehParNaUnidade(chefe, alvo) {
  if (chefe.unidade_id !== alvo.unidade_id) return false;
  if (chefe.perfil === 'presidente') return false;
  return nivelDoPerfil(alvo.perfil) <= nivelDoPerfil(chefe.perfil);
}

// Um chefe pode gerir (assiduidade) quem trabalha nas suas unidades geridas,
// exceto a si próprio e os pares da mesma unidade (ver ehParNaUnidade).
export function podeGerirFuncionario(utilizador, funcionarioId) {
  if (utilizador.nivel > 2) return false;
  const f = umaLinha('SELECT id, perfil, unidade_id FROM funcionarios WHERE id = ?', funcionarioId);
  if (f === null || f.id === utilizador.id || !utilizador.unidades_geridas.includes(f.unidade_id)) return false;
  return !ehParNaUnidade({ perfil: utilizador.perfil, unidade_id: utilizador.unidade.id }, f);
}

/**
 * Ids das chefias que podem decidir sobre a assiduidade desta pessoa (justificações):
 * as chefias da unidade e das unidades acima, sem a própria pessoa e sem os pares.
 * @param {{id:number, perfil:string, unidade_id:number}} alvo linha de funcionarios
 */
export function chefiasQueDecidem(alvo) {
  const ids = chefesDaUnidade(alvo.unidade_id).filter((id) => id !== alvo.id);
  if (!ids.length) return [];
  return todasLinhas(`SELECT id, perfil, unidade_id FROM funcionarios WHERE id IN (${marcadores(ids.length)})`, ...ids)
    .filter((chefe) => !ehParNaUnidade(chefe, alvo))
    .map((chefe) => chefe.id);
}
