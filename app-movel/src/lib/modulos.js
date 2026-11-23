// Módulos do servidor: o NÚCLEO (sempre ligado) e as extensões E1–E6, que o servidor pode desligar
// com a variável CMM_MODULOS (ver servidor/src/config.js).
//
// O núcleo é o que tem de funcionar sempre: registar a ocorrência, encaminhar, atribuir a equipa,
// atualizar o estado e consultar (na consola e na app). As extensões, e o que a app faz sem elas:
//   E1 tempo_real      Tempo real          → "plano B": pergunta ao servidor de 15 em 15 s (tempo-real.js)
//   E2 fotografias     Fotografias e GPS   → sem «Adicionar fotografia» e sem ler o GPS no «Cheguei ao local»
//   E3 mapa            Mapa do concelho    → sem o separador Mapa e sem «Como chegar»
//   E4 obras           Obras do concelho   → (a app não tem ecrãs de obras)
//   E5 assiduidade     Assiduidade         → sem o cartão "Hoje" nem os estados de presença da equipa
//   E6 protecao_civil  Proteção Civil      → sem o separador Alertas nem os avisos no Início
//
// O servidor diz quais estão ligadas em GET /api/constantes (público):
//   constantes.modulos   = { tempo_real: true, fotografias: false, ... }
//   constantes.extensoes = { tempo_real: { codigo: 'E1', rotulo: 'Tempo real', descricao }, ... }
// Um servidor antigo (sem "modulos") tinha tudo: nesse caso consideramos todas as extensões ligadas.
// As permissões do utilizador já vêm a false quando a extensão está desligada (ex.: ver_mapa), mas
// a app confirma sempre as duas coisas (as constantes podem ser mais recentes do que o utilizador).
//
// Funções "puras" (sem React Native): são testadas em Node.

// Nomes das extensões, pela ordem E1…E6 (são as chaves de constantes.modulos)
export const NOMES_EXTENSOES = ['tempo_real', 'fotografias', 'mapa', 'obras', 'assiduidade', 'protecao_civil'];

// Valores de recurso (iguais aos do servidor) para quando as constantes ainda não chegaram
export const EXTENSOES_RECURSO = {
  tempo_real: { codigo: 'E1', rotulo: 'Tempo real', descricao: 'Notificações e atualizações instantâneas (WebSocket)' },
  fotografias: {
    codigo: 'E2',
    rotulo: 'Fotografias e GPS',
    descricao: 'Fotografias nas ocorrências e localização GPS ao chegar ao local',
  },
  mapa: { codigo: 'E3', rotulo: 'Mapa do concelho', descricao: 'Mapa das ocorrências e «Como chegar»' },
  obras: { codigo: 'E4', rotulo: 'Obras do concelho', descricao: 'Obras e agendamento de vistorias' },
  assiduidade: {
    codigo: 'E5',
    rotulo: 'Assiduidade',
    descricao: 'Equipa e assiduidade, registo de entrada e saída, faltas',
  },
  protecao_civil: {
    codigo: 'E6',
    rotulo: 'Proteção Civil',
    descricao: 'Sala de Operações, avisos à população e decisões (EXERCÍCIO)',
  },
};

// O núcleo (sempre ligado)
export const NUCLEO = {
  rotulo: 'Núcleo',
  descricao: 'Registo, encaminhamento, atribuição a equipa, atualização de estado e consulta na consola e na app',
};

// Texto dos ecrãs de uma extensão desligada (o servidor responde 404 com «Este módulo está desligado…»)
export const MENSAGEM_EXTENSAO_DESLIGADA = 'Esta extensão está desligada neste servidor.';

/**
 * Extensões ligadas, a partir das constantes do servidor.
 * @param {object|null} constantes  resposta de GET /api/constantes (ou null se ainda não chegou)
 * @returns {{ tempo_real: boolean, fotografias: boolean, mapa: boolean, obras: boolean,
 *             assiduidade: boolean, protecao_civil: boolean }}
 */
export function lerModulos(constantes) {
  const modulos = constantes?.modulos;
  const valido = modulos && typeof modulos === 'object';
  // Sem "modulos" (servidor antigo ou constantes por carregar): tudo ligado, como antes das extensões
  return Object.fromEntries(NOMES_EXTENSOES.map((nome) => [nome, valido ? modulos[nome] !== false : true]));
}

// Texto curto que só muda quando muda alguma extensão (ex.: 'tempo_real,mapa'); útil para comparar
export function assinaturaModulos(modulos) {
  return NOMES_EXTENSOES.filter((nome) => modulos?.[nome] !== false).join(',') || 'nucleo';
}

// Rótulo, código e descrição de uma extensão (do servidor ou, se faltar, os de recurso)
export function infoExtensao(constantes, nome) {
  const recurso = EXTENSOES_RECURSO[nome] ?? { codigo: '', rotulo: nome, descricao: '' };
  const doServidor = constantes?.extensoes?.[nome] ?? {};
  return {
    chave: nome,
    codigo: doServidor.codigo ?? recurso.codigo,
    rotulo: doServidor.rotulo ?? recurso.rotulo,
    descricao: doServidor.descricao ?? recurso.descricao,
  };
}

/**
 * Lista das extensões E1…E6 com o estado neste servidor (secção «Módulos ativos» do Perfil).
 * @returns {{ chave, codigo, rotulo, descricao, ligada: boolean }[]}
 */
export function listarExtensoes(constantes) {
  const modulos = lerModulos(constantes);
  return NOMES_EXTENSOES.map((nome) => ({ ...infoExtensao(constantes, nome), ligada: modulos[nome] }));
}

/**
 * Separadores que aparecem na barra de baixo (os outros ficam com href: null).
 * Início, Tarefas e Perfil aparecem sempre (núcleo).
 *   unidade  quem chefia (permissoes.chefiar) — núcleo
 *   mapa     extensão E3 ligada E permissão ver_mapa (unidades de rua, as suas chefias e a Proteção Civil)
 *   alertas  extensão E6 ligada (os avisos de Proteção Civil chegam a todos os trabalhadores)
 */
export function separadoresVisiveis(modulos, permissoes) {
  const m = modulos ?? lerModulos(null);
  return {
    unidade: Boolean(permissoes?.chefiar),
    mapa: Boolean(m.mapa && permissoes?.ver_mapa),
    alertas: Boolean(m.protecao_civil),
  };
}

// Tipo de notificação → extensão a que pertence (os do núcleo não estão aqui)
export const EXTENSAO_DO_TIPO_NOTIFICACAO = {
  obra: 'obras',
  assiduidade: 'assiduidade',
  alerta: 'protecao_civil',
  protecao_civil: 'protecao_civil',
};

// true se a notificação deve aparecer (o servidor já não lista as das extensões desligadas;
// a app faz a mesma verificação para as que chegam por outra via)
export function notificacaoVisivel(notificacao, modulos) {
  const extensao = EXTENSAO_DO_TIPO_NOTIFICACAO[notificacao?.tipo];
  return !extensao || modulos?.[extensao] !== false;
}

// ---------------------------------------------------------------------------
// Módulos em uso, para o código que não está dentro de um ecrã (ex.: notificacoes.js).
// A sessão (sessao.js) atualiza-os sempre que chegam constantes novas.
// ---------------------------------------------------------------------------
let modulosEmUso = lerModulos(null);

export function definirModulosAtuais(modulos) {
  modulosEmUso = { ...lerModulos(null), ...(modulos ?? {}) };
}

export function modulosAtuais() {
  return modulosEmUso;
}
