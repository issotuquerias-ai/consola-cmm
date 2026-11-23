// "Plano B" do tempo real: as regras da SONDAGEM (perguntar ao servidor de 15 em 15 segundos).
//
// Quando é que a app pergunta (deveSondar)?
//   - só com sessão e com a app em primeiro plano (o Expo Go não corre nada em segundo plano);
//   - sempre, se o servidor tem o tempo real (E1) desligado — nesse caso nem tenta o WebSocket;
//   - com o tempo real ligado, só enquanto o WebSocket não está aberto (caiu, ou não consegue ligar).
//     Na 1.ª tentativa de ligação espera um pouco (ESPERA_WEBSOCKET_MS) antes de começar a perguntar.
// O que pergunta (tempo-real.js):
//   GET /api/notificacoes?nao_lidas=1&limite=20 → notificacoesNovas(): as que têm id maior do que a
//       última conhecida (na 1.ª resposta só se guarda a "linha de base": as antigas não fazem tocar)
//   GET /api/painel → assinaturaPainel() + diferencasPainel(): o que mudou desde a resposta anterior,
//       convertido nas MESMAS mensagens { tipo: 'atualizacao', recurso, id } que o servidor envia
//       pelo WebSocket — os ecrãs não precisam de saber de onde vieram.
// Estado mostrado na pílula da ligação (calcularModo):
//   'tempo_real' «Em tempo real» · 'automatica' «Atualização automática» · 'sem_ligacao' «Sem ligação»
//   'a_ligar' (ainda sem resposta) · 'inativo' (sem sessão)
//
// Funções "puras" (sem React Native): são testadas em Node.

export const INTERVALO_SONDAGEM_MS = 15000;
export const ESPERA_WEBSOCKET_MS = 5000;

/**
 * A app deve estar a perguntar ao servidor?
 * @param {{ ativo: boolean, primeiroPlano: boolean, usarWebSocket: boolean,
 *           socketAberto: boolean, aEsperarWebSocket: boolean }} estado
 */
export function deveSondar({ ativo, primeiroPlano, usarWebSocket, socketAberto, aEsperarWebSocket }) {
  if (!ativo || !primeiroPlano) return false;
  if (!usarWebSocket) return true; // tempo real desligado no servidor: só há o plano B
  if (socketAberto) return false; // o WebSocket trata de tudo
  return !aEsperarWebSocket; // a 1.ª ligação ainda está a decorrer: dá-lhe uns segundos
}

/**
 * Estado da ligação para mostrar ao utilizador.
 * @param {{ ativo: boolean, socketAberto: boolean, resultadoSondagem: boolean|null }} estado
 *        resultadoSondagem: true (a última pergunta teve resposta), false (falhou), null (ainda nenhuma)
 * @returns {'inativo'|'tempo_real'|'automatica'|'sem_ligacao'|'a_ligar'}
 */
export function calcularModo({ ativo, socketAberto, resultadoSondagem }) {
  if (!ativo) return 'inativo';
  if (socketAberto) return 'tempo_real';
  if (resultadoSondagem === true) return 'automatica';
  if (resultadoSondagem === false) return 'sem_ligacao';
  return 'a_ligar';
}

// true quando a app está a receber atualizações (por um caminho ou pelo outro)
export const modoComDados = (modo) => modo === 'tempo_real' || modo === 'automatica';

/**
 * Notificações novas numa resposta de GET /api/notificacoes (que vem da mais recente para a mais antiga).
 * @param {object[]} lista
 * @param {number|null} ultimoId  maior id já conhecido (null = ainda não há linha de base)
 * @returns {{ novas: object[], maiorId: number }}  novas da mais antiga para a mais recente
 *          (na linha de base, novas = [] e maiorId passa a ser o maior id da lista, ou 0)
 */
export function notificacoesNovas(lista, ultimoId) {
  const ids = (lista ?? []).map((n) => Number(n?.id)).filter(Number.isFinite);
  const maiorDaLista = ids.length ? Math.max(...ids) : 0;
  if (ultimoId == null) return { novas: [], maiorId: maiorDaLista };
  const novas = (lista ?? [])
    .filter((n) => Number(n?.id) > ultimoId)
    .sort((a, b) => Number(a.id) - Number(b.id));
  return { novas, maiorId: Math.max(ultimoId, maiorDaLista) };
}

/**
 * Resumo comparável de uma resposta de GET /api/painel. Os campos que vêm a null (extensão
 * desligada) ficam null e nunca contam como mudança.
 */
export function assinaturaPainel(painel) {
  if (!painel || typeof painel !== 'object') return null;
  const ocorrencias = {};
  for (const oc of painel.recentes ?? []) {
    if (oc?.id == null) continue;
    ocorrencias[oc.id] = [
      oc.estado,
      oc.atualizada_em,
      `${oc.equipa_concluidos ?? 0}/${oc.equipa_total ?? 0}`,
      oc.minha_participacao?.estado ?? '',
    ].join('|');
  }
  const texto = (valor) => (valor == null ? null : JSON.stringify(valor));
  return {
    ocorrencias, // id → "estado|atualizada_em|concluídos/total|o meu estado" (as 6 alteradas mais recentemente)
    contagens: texto(painel.ocorrencias),
    alertas: texto(painel.alertas_ativos),
    pc: texto(painel.situacao_pc),
    assiduidade: texto(painel.equipa),
    obras: texto(painel.obras),
  };
}

/**
 * Compara duas assinaturas do painel e devolve as mensagens a emitir, iguais às do WebSocket:
 *   [{ tipo: 'atualizacao', recurso: 'ocorrencia', id: 42 }, { tipo: 'atualizacao', recurso: 'alerta', id: null }, …]
 * Sem assinatura anterior (1.ª resposta) não há nada a comparar → [].
 */
export function diferencasPainel(anterior, atual) {
  if (!anterior || !atual) return [];
  const mensagens = [];
  const mensagem = (recurso, id = null) => ({ tipo: 'atualizacao', recurso, id });

  // Ocorrências novas, alteradas ou que saíram da lista das mais recentes
  const ids = new Set([...Object.keys(anterior.ocorrencias ?? {}), ...Object.keys(atual.ocorrencias ?? {})]);
  for (const id of ids) {
    if (anterior.ocorrencias?.[id] !== atual.ocorrencias?.[id]) mensagens.push(mensagem('ocorrencia', Number(id)));
  }
  // Os números mudaram sem nenhuma das recentes mudar (ex.: muitas alterações seguidas)
  if (mensagens.length === 0 && anterior.contagens !== atual.contagens) mensagens.push(mensagem('ocorrencia'));

  const mudou = (campo) => anterior[campo] !== atual[campo] && atual[campo] !== null && anterior[campo] !== null;
  if (mudou('alertas')) mensagens.push(mensagem('alerta'));
  if (mudou('pc')) mensagens.push(mensagem('pc'));
  if (mudou('assiduidade')) mensagens.push(mensagem('assiduidade'));
  if (mudou('obras')) mensagens.push(mensagem('obra'));
  return mensagens;
}
