// Tempo real: ligação WebSocket ao servidor (ws://<ip>:3000/ws?token=...) e o seu "plano B".
//
// O servidor envia mensagens JSON com um "tipo" (ver spec 02 §7):
//   'ola' · 'notificacao' · 'alerta' · 'pc_evento' · 'atualizacao' · 'pong'
// Cada mensagem é reemitida num pequeno "emissor de eventos" (on/off/emit) com o mesmo tipo,
// para que qualquer ecrã possa reagir. Eventos criados pela própria app:
//   'ligacao'          { ligado, modo, primeira } → mudou o estado da ligação (ver "Modo" abaixo);
//                                                  ligado = a app está a receber atualizações;
//                                                  primeira: true na 1.ª vez depois de iniciar
//   'retomar'          { motivo }                 → a app voltou ao primeiro plano ou religou:
//                                                  os ecrãs devem voltar a pedir os dados
//   'sessao_invalida'  {}                         → o servidor recusou o token (código 4001)
//
// Reconexão: se a ligação cair, tenta de novo após 1 s, 2 s, 5 s e depois a cada 10 s.
// Quando a app volta a ficar ativa (AppState 'active'):
//   - se o socket está aberto e recebeu alguma coisa há menos de 30 s → emite logo 'retomar';
//   - senão (fechado, ou "calado" há mais de 30 s — com a app em segundo plano o Android pode
//     ter cortado a ligação sem avisar) → fecha e religa; o 'retomar' é emitido quando ligar.
//
// PLANO B (sondagem — regras em src/lib/sondagem.js). Quando o servidor tem a extensão do tempo
// real (E1) desligada — modulos.tempo_real = false, e então a app NEM TENTA o WebSocket, que o
// servidor recusaria com 404 — ou quando o WebSocket não consegue ligar ou cai, a app pergunta ao
// servidor de 15 em 15 s, só enquanto está em primeiro plano:
//   GET /api/notificacoes?nao_lidas=1&limite=20 → cada notificação nova (id maior do que a última
//       conhecida) é reemitida como { tipo: 'notificacao', notificacao } — a MESMA mensagem do
//       WebSocket: aparece no telemóvel (notificação local + vibração, ver notificacoes.js) e o sino atualiza;
//   GET /api/painel → o que mudou desde a resposta anterior é reemitido como
//       { tipo: 'atualizacao', recurso, id } ('ocorrencia', 'alerta', 'pc', 'assiduidade', 'obra'),
//       tal como o servidor faz pelo WebSocket — os ecrãs recarregam sem saber de onde veio.
// Assim que o WebSocket volta a abrir, a sondagem para.
//
// Modo (pílula da ligação — useModoTempoReal):
//   'tempo_real'  «Em tempo real»           WebSocket aberto
//   'automatica'  «Atualização automática»  plano B, o servidor está a responder
//   'sem_ligacao' «Sem ligação»             plano B, o servidor não responde
//   'a_ligar'     ainda sem resposta  ·  'inativo'  sem sessão
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { api } from './api';
import { urlWebSocket } from './config';
import {
  assinaturaPainel,
  calcularModo,
  deveSondar,
  diferencasPainel,
  ESPERA_WEBSOCKET_MS,
  INTERVALO_SONDAGEM_MS,
  modoComDados,
  notificacoesNovas,
} from './sondagem';

// ---------------------------------------------------------------------------
// Emissor de eventos (muito simples): tipo → conjunto de funções
// ---------------------------------------------------------------------------
const ouvintes = new Map();

// Subscreve um tipo de evento ('*' recebe todos). Devolve a função para cancelar.
export function on(tipo, funcao) {
  if (!ouvintes.has(tipo)) ouvintes.set(tipo, new Set());
  ouvintes.get(tipo).add(funcao);
  return () => off(tipo, funcao);
}

export function off(tipo, funcao) {
  ouvintes.get(tipo)?.delete(funcao);
}

export function emit(tipo, dados = {}) {
  const chamar = (funcao) => {
    try {
      funcao(dados, tipo);
    } catch (erro) {
      console.warn(`Erro num ouvinte do evento "${tipo}":`, erro);
    }
  };
  ouvintes.get(tipo)?.forEach(chamar);
  if (tipo !== '*') ouvintes.get('*')?.forEach(chamar);
}

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
const ESPERAS_MS = [1000, 2000, 5000, 10000]; // backoff de reconexão
const INTERVALO_PING_MS = 25000; // mantém a ligação viva e deteta ligações "mortas"
const SILENCIO_MAXIMO_MS = 70000; // sem nada recebido durante 70 s → considera a ligação perdida
const SILENCIO_AO_RETOMAR_MS = 30000; // ao voltar à app: mais de 30 s sem mensagens → religa já
const TEMPO_LIMITE_SONDAGEM_MS = 10000;

let config = null; // { urlServidor, token, usarWebSocket }
let ativo = false; // true entre iniciarTempoReal() e pararTempoReal()
let subscricaoAppState = null;
let primeiroPlano = true;
let modo = 'inativo';
let jaRecebeuAntes = false; // já houve atualizações (WebSocket aberto ou sondagem com resposta)

// WebSocket
let socket = null;
let ligado = false; // socket aberto
let tentativas = 0;
let temporizadorReligar = null;
let temporizadorPing = null;
let ultimaMensagem = 0;
let jaLigouAntes = false; // o WebSocket já abriu alguma vez desde iniciarTempoReal()
let aEsperarWebSocket = false; // 1.ª tentativa (ou religação ao voltar à app) a decorrer
let temporizadorEspera = null;

// Sondagem (plano B)
let aSondar = false;
let temporizadorSondagem = null;
let pedidoEmCurso = false;
let resultadoSondagem = null; // true | false | null (ainda nenhuma resposta)
let ultimoIdNotificacao = null; // maior id de notificação conhecido (null = sem linha de base)
let painelAnterior = null; // assinaturaPainel() da última resposta
let retomarPendente = false; // emitir 'retomar' quando a próxima pergunta tiver resposta

// Recalcula o modo e avisa quem estiver interessado (pílula, notificacoes.js)
function atualizarModo() {
  const novo = calcularModo({ ativo, socketAberto: ligado, resultadoSondagem });
  if (novo === modo) return;
  modo = novo;
  const comDados = modoComDados(novo);
  const primeira = comDados && !jaRecebeuAntes;
  if (comDados) jaRecebeuAntes = true;
  emit('ligacao', { ligado: comDados, modo: novo, primeira });
}

// ---------------------------------------------------------------------------
// Ligação WebSocket
// ---------------------------------------------------------------------------
function abrir() {
  if (!ativo || !config?.usarWebSocket) return;
  limparTemporizadoresSocket();
  try {
    socket = new WebSocket(urlWebSocket(config.urlServidor, config.token));
  } catch {
    deixarDeEsperar();
    agendarReligacao();
    return;
  }
  const este = socket;

  este.onopen = () => {
    if (este !== socket) return;
    tentativas = 0;
    ultimaMensagem = Date.now();
    ligado = true;
    resultadoSondagem = null; // o resultado da sondagem anterior já não interessa
    deixarDeEsperar();
    avaliarSondagem(); // para a sondagem (se estava a decorrer)
    iniciarPing();
    // Se já tinha estado ligado (ou o servidor esteve sem responder), podem ter-se perdido
    // mensagens: os ecrãs recarregam
    if (jaLigouAntes || retomarPendente) emit('retomar', { motivo: 'religacao' });
    retomarPendente = false;
    jaLigouAntes = true;
  };

  este.onmessage = (evento) => {
    if (este !== socket) return;
    ultimaMensagem = Date.now();
    let mensagem;
    try {
      mensagem = JSON.parse(evento.data);
    } catch {
      return; // ignora mensagens que não sejam JSON
    }
    // Guarda o id das notificações recebidas: se o socket cair, a sondagem continua a partir daqui
    const id = Number(mensagem?.notificacao?.id);
    if (mensagem?.tipo === 'notificacao' && Number.isFinite(id)) {
      ultimoIdNotificacao = Math.max(ultimoIdNotificacao ?? 0, id);
    }
    if (mensagem?.tipo) emit(mensagem.tipo, mensagem);
  };

  este.onerror = () => {
    // O onclose é chamado a seguir; é lá que se trata a reconexão
  };

  este.onclose = (evento) => {
    if (este !== socket) return;
    socket = null;
    const estavaLigado = ligado;
    ligado = false;
    limparTemporizadoresSocket();
    if (evento?.code === 4001) {
      // Token recusado pelo servidor: não vale a pena insistir (nem perguntar de 15 em 15 s)
      atualizarModo();
      emit('sessao_invalida', {});
      return;
    }
    // Caiu (ou não conseguiu ligar): enquanto tenta religar, entra o plano B
    if (estavaLigado) retomarPendente = true;
    deixarDeEsperar();
    avaliarSondagem();
    agendarReligacao();
  };
}

function agendarReligacao() {
  if (!ativo || !config?.usarWebSocket) return;
  clearTimeout(temporizadorReligar);
  const espera = ESPERAS_MS[Math.min(tentativas, ESPERAS_MS.length - 1)];
  tentativas += 1;
  temporizadorReligar = setTimeout(abrir, espera);
}

function iniciarPing() {
  clearInterval(temporizadorPing);
  temporizadorPing = setInterval(() => {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    if (Date.now() - ultimaMensagem > SILENCIO_MAXIMO_MS) {
      socket.close(); // ligação "morta" (ex.: o Wi-Fi mudou) → onclose religa
      return;
    }
    try {
      socket.send(JSON.stringify({ tipo: 'ping' }));
    } catch {
      // se falhar, o onclose trata do resto
    }
  }, INTERVALO_PING_MS);
}

function limparTemporizadoresSocket() {
  clearTimeout(temporizadorReligar);
  clearInterval(temporizadorPing);
  temporizadorReligar = null;
  temporizadorPing = null;
}

function fecharSocket() {
  if (!socket) return;
  const antigo = socket;
  socket = null; // os handlers do socket antigo passam a ser ignorados
  try {
    antigo.close();
  } catch {
    // já estava fechado
  }
}

// Dá ao WebSocket alguns segundos para ligar antes de começar a perguntar ao servidor
function esperarPeloWebSocket() {
  clearTimeout(temporizadorEspera);
  aEsperarWebSocket = true;
  temporizadorEspera = setTimeout(() => {
    temporizadorEspera = null;
    aEsperarWebSocket = false;
    avaliarSondagem();
  }, ESPERA_WEBSOCKET_MS);
}

function deixarDeEsperar() {
  clearTimeout(temporizadorEspera);
  temporizadorEspera = null;
  aEsperarWebSocket = false;
}

// ---------------------------------------------------------------------------
// Plano B: sondagem
// ---------------------------------------------------------------------------

// Começa ou para a sondagem conforme o estado atual (deveSondar). imediata: pergunta já.
function avaliarSondagem({ imediata = false } = {}) {
  const deve = deveSondar({
    ativo,
    primeiroPlano,
    usarWebSocket: Boolean(config?.usarWebSocket),
    socketAberto: ligado,
    aEsperarWebSocket,
  });
  if (!deve) {
    pararSondagem();
  } else if (!aSondar || imediata) {
    aSondar = true;
    executarSondagem();
  }
  atualizarModo();
}

function pararSondagem() {
  aSondar = false;
  clearTimeout(temporizadorSondagem);
  temporizadorSondagem = null;
}

function executarSondagem() {
  clearTimeout(temporizadorSondagem);
  temporizadorSondagem = null;
  if (pedidoEmCurso) return; // a pergunta que está a decorrer agenda a seguinte
  sondar().finally(() => {
    if (aSondar && !temporizadorSondagem) temporizadorSondagem = setTimeout(executarSondagem, INTERVALO_SONDAGEM_MS);
  });
}

// Uma pergunta ao servidor: notificações novas + o que mudou no painel
async function sondar() {
  const configDestaVez = config;
  pedidoEmCurso = true;
  try {
    const [respNotificacoes, respPainel] = await Promise.allSettled([
      api('/api/notificacoes?nao_lidas=1&limite=20', { tempoLimite: TEMPO_LIMITE_SONDAGEM_MS }),
      api('/api/painel', { tempoLimite: TEMPO_LIMITE_SONDAGEM_MS }),
    ]);
    // Entretanto a sessão terminou, mudou de servidor ou o WebSocket abriu: a resposta já não conta
    if (!ativo || config !== configDestaVez || !aSondar) return;
    const respondeu = respNotificacoes.status === 'fulfilled' || respPainel.status === 'fulfilled';
    if (respNotificacoes.status === 'fulfilled') tratarNotificacoes(respNotificacoes.value?.notificacoes ?? []);
    if (respPainel.status === 'fulfilled') tratarPainel(respPainel.value);
    registarResultado(respondeu);
  } finally {
    pedidoEmCurso = false;
  }
}

function tratarNotificacoes(lista) {
  const { novas, maiorId } = notificacoesNovas(lista, ultimoIdNotificacao);
  ultimoIdNotificacao = maiorId;
  const ocorrencias = new Set();
  for (const n of novas) {
    // A mesma mensagem que o WebSocket enviaria (notificacoes.js mostra-a e evita repetidas pelo id)
    emit('notificacao', { tipo: 'notificacao', notificacao: n });
    if (n.ref_tipo === 'ocorrencia' && n.ref_id != null) ocorrencias.add(n.ref_id);
  }
  // Ex.: «Nova tarefa: OC-…» → a lista de tarefas e o ecrã dessa ocorrência atualizam já
  for (const id of ocorrencias) emit('atualizacao', { tipo: 'atualizacao', recurso: 'ocorrencia', id });
}

function tratarPainel(painel) {
  const atual = assinaturaPainel(painel);
  if (!atual) return;
  const mensagens = diferencasPainel(painelAnterior, atual);
  painelAnterior = atual;
  for (const m of mensagens) emit('atualizacao', m);
}

function registarResultado(respondeu) {
  if (!respondeu) {
    // Sem resposta: quando voltar a responder, os ecrãs recarregam (podem ter mostrado erros)
    resultadoSondagem = false;
    retomarPendente = true;
    atualizarModo();
    return;
  }
  resultadoSondagem = true;
  // Voltou a haver resposta (o servidor esteve sem responder, o WebSocket caiu ou a app voltou ao
  // primeiro plano): os ecrãs pedem os dados de novo. Na 1.ª resposta depois de iniciar, sem falhas
  // antes, não é preciso — os ecrãs acabaram de os pedir.
  if (retomarPendente) emit('retomar', { motivo: 'religacao' });
  retomarPendente = false;
  atualizarModo();
}

// ---------------------------------------------------------------------------
// Primeiro plano / segundo plano
// ---------------------------------------------------------------------------

// Quando a app volta ao primeiro plano: religa (se preciso) e pede aos ecrãs para recarregarem.
// Em segundo plano a sondagem para (no Expo Go a app não pode trabalhar em segundo plano).
function aoMudarAppState(estadoApp) {
  if (!ativo) return;
  if (estadoApp === 'background') {
    primeiroPlano = false;
    avaliarSondagem();
    return;
  }
  if (estadoApp !== 'active') return;
  primeiroPlano = true;

  // Plano B (tempo real desligado no servidor): pergunta já; a resposta emite 'retomar'
  if (!config?.usarWebSocket) {
    retomarPendente = true;
    avaliarSondagem({ imediata: true });
    return;
  }

  // Já está a ligar: quando abrir, o onopen emite 'retomar' (se já tinha ligado antes)
  if (socket && socket.readyState === WebSocket.CONNECTING) {
    if (!jaLigouAntes) emit('retomar', { motivo: 'primeiro_plano' });
    avaliarSondagem();
    return;
  }
  const aberto = Boolean(socket) && socket.readyState === WebSocket.OPEN;
  const calado = Date.now() - ultimaMensagem > SILENCIO_AO_RETOMAR_MS;
  if (aberto && !calado) {
    emit('retomar', { motivo: 'primeiro_plano' });
    return;
  }
  // Fechado, ou aberto mas sem receber nada há mais de 30 s (ligação provavelmente "morta"):
  // religa já. O 'retomar' é emitido no onopen (jaLigouAntes = true), com os dados frescos.
  // Enquanto liga, a sondagem espera uns segundos; se o WebSocket falhar, entra o plano B.
  tentativas = 0;
  fecharSocket();
  ligado = false;
  // Nunca chegou a ligar (ex.: o servidor estava desligado): o onopen não vai emitir 'retomar',
  // por isso os ecrãs tentam já outra vez pelos pedidos normais
  if (!jaLigouAntes) emit('retomar', { motivo: 'primeiro_plano' });
  else retomarPendente = true;
  esperarPeloWebSocket();
  avaliarSondagem();
  abrir();
}

// ---------------------------------------------------------------------------
// Ligar / desligar
// ---------------------------------------------------------------------------

/**
 * Liga ao servidor. Chamado pelo layout raiz quando há sessão.
 * tempoReal = modulos.tempo_real do servidor: false → não tenta o WebSocket, usa só o plano B.
 * Se já estiver ligado com o mesmo endereço, token e modo, não faz nada.
 */
export function iniciarTempoReal({ urlServidor, token, tempoReal = true }) {
  if (!urlServidor || !token) return;
  const usarWebSocket = tempoReal !== false;
  if (
    ativo &&
    config?.urlServidor === urlServidor &&
    config?.token === token &&
    config?.usarWebSocket === usarWebSocket
  ) {
    return;
  }
  pararTempoReal();
  config = { urlServidor, token, usarWebSocket };
  ativo = true;
  primeiroPlano = AppState.currentState !== 'background';
  subscricaoAppState = AppState.addEventListener('change', aoMudarAppState);
  if (usarWebSocket) {
    esperarPeloWebSocket();
    abrir();
  }
  avaliarSondagem(); // sem WebSocket: começa já a perguntar
}

// Desliga (ao terminar sessão ou ao mudar de servidor)
export function pararTempoReal() {
  ativo = false;
  config = null;
  limparTemporizadoresSocket();
  deixarDeEsperar();
  pararSondagem();
  fecharSocket();
  subscricaoAppState?.remove();
  subscricaoAppState = null;
  ligado = false;
  tentativas = 0;
  jaLigouAntes = false;
  jaRecebeuAntes = false;
  resultadoSondagem = null;
  ultimoIdNotificacao = null;
  painelAnterior = null;
  retomarPendente = false;
  atualizarModo();
}

// true enquanto o WebSocket está aberto
export function estaLigado() {
  return ligado;
}

// Modo atual: 'tempo_real' | 'automatica' | 'sem_ligacao' | 'a_ligar' | 'inativo'
export function obterModo() {
  return modo;
}

// ---------------------------------------------------------------------------
// Hooks para os ecrãs
// ---------------------------------------------------------------------------

/**
 * Executa fn sempre que chega um evento do tipo indicado (ou de vários tipos: ['alerta', 'pc_evento']).
 * A subscrição é cancelada automaticamente quando o ecrã desaparece.
 *   useEventoTempoReal('notificacao', (msg) => setNaoLidas((n) => n + 1));
 */
export function useEventoTempoReal(tipo, fn) {
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  const chave = Array.isArray(tipo) ? tipo.join('|') : tipo;
  useEffect(() => {
    const tipos = chave.split('|');
    const cancelar = tipos.map((t) => on(t, (dados, tipoRecebido) => fnRef.current?.(dados, tipoRecebido)));
    return () => cancelar.forEach((c) => c());
  }, [chave]);
}

/**
 * Forma mais prática para listas: chama recarregar() quando
 *   - chega { tipo: 'atualizacao', recurso } com um recurso da lista `recursos`;
 *   - chega uma mensagem de um dos `tipos` (ex.: 'notificacao', 'alerta');
 *   - a app volta ao primeiro plano / religa ('retomar').
 * Várias mensagens seguidas resultam numa só recarga (espera 400 ms).
 * (As mensagens tanto podem vir do WebSocket como da sondagem do plano B.)
 *   useRecarregarComTempoReal(carregar, { recursos: ['ocorrencia'], tipos: ['notificacao'] });
 */
export function useRecarregarComTempoReal(recarregar, { recursos = [], tipos = [], aoRetomar = true } = {}) {
  const recarregarRef = useRef(recarregar);
  useEffect(() => {
    recarregarRef.current = recarregar;
  });
  const chaveRecursos = recursos.join('|');
  const chaveTipos = tipos.join('|');

  useEffect(() => {
    let temporizador = null;
    const agendar = () => {
      clearTimeout(temporizador);
      temporizador = setTimeout(() => recarregarRef.current?.(), 400);
    };
    const listaRecursos = chaveRecursos ? chaveRecursos.split('|') : [];
    const cancelar = [
      on('atualizacao', (msg) => {
        if (listaRecursos.includes(msg?.recurso)) agendar();
      }),
      ...(chaveTipos ? chaveTipos.split('|') : []).map((t) => on(t, agendar)),
    ];
    if (aoRetomar) cancelar.push(on('retomar', agendar));
    return () => {
      clearTimeout(temporizador);
      cancelar.forEach((c) => c());
    };
  }, [chaveRecursos, chaveTipos, aoRetomar]);
}

// Modo da ligação ('tempo_real', 'automatica', 'sem_ligacao', 'a_ligar' ou 'inativo'), atualizado sozinho.
// useSyncExternalStore: forma do React para ler um valor que vive fora dos componentes.
export function useModoTempoReal() {
  return useSyncExternalStore(subscreverLigacao, obterModo);
}

function subscreverLigacao(avisar) {
  return on('ligacao', avisar);
}
