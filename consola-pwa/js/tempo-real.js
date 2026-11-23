// =====================================================================================
// tempo-real.js — ligação WebSocket ao servidor (avisos "em direto") e o seu PLANO B
// -------------------------------------------------------------------------------------
// O servidor envia mensagens JSON (spec 02 §7):
//   { tipo: 'notificacao', notificacao: {...} }        nova notificação para mim
//   { tipo: 'alerta', acao: 'emitido'|'terminado', alerta: {...} }   aviso de Proteção Civil
//   { tipo: 'pc_evento', evento: {...} }               decisão/evento da Proteção Civil
//   { tipo: 'atualizacao', recurso, id }               "algo mudou" → as páginas recarregam
//   { tipo: 'ola', funcionario_id } · { tipo: 'pong' }
// Este módulo é um pequeno "bus" de eventos: quem quiser ouvir regista uma função com on().
// Os ouvintes recebem a MENSAGEM COMPLETA (ex.: msg.notificacao, msg.alerta, msg.recurso).
//
// Plano B: quando o WebSocket não liga ou cai — ou o servidor diz que o tempo real está
// desligado (constantes.modulos.tempo_real = false, ver CMM_MODULOS) — a consola pergunta ao
// servidor de 15 em 15 s e produz AS MESMAS mensagens, por isso o resto da consola não muda:
//   • notificações com um id maior do que o último conhecido → 'notificacao' (o layout mostra o
//     toast e atualiza o sino) e 'atualizacao' do recurso a que se referem;
//   • mudanças nos resumos de GET /api/painel (e, com a Proteção Civil, GET /api/pc/estado) →
//     'atualizacao' com o recurso ('ocorrencia', 'obra', 'assiduidade', 'alerta', 'pc'): as páginas
//     voltam a pedir os dados e o layout atualiza os contadores.
// Logo que o WebSocket volta, o plano B para. Depois de um corte, as páginas são atualizadas uma
// vez (pode ter mudado alguma coisa entretanto).
//
// Eventos extra:
//   'estado'  → { tipo: 'estado', ligado, modo } quando a ligação muda. modo:
//               'tempo_real' (WebSocket aberto) · 'automatico' (plano B a funcionar)
//               'sem_ligacao' (o próprio servidor não responde) · 'a_ligar' · 'desligado' (sem sessão)
//   'modulos' → { tipo: 'modulos' } o servidor voltou com outras extensões ligadas (foi reiniciado
//               com outro CMM_MODULOS): a página deve ser recarregada (app.js avisa).
//
// API:
//   ligar(token)              abre a ligação (ws://<servidor>/ws?token=...) ou, sem tempo real, o plano B
//   desligar()                fecha e deixa de tentar religar
//   on(tipo, fn) → cancelar   regista um ouvinte ('*' recebe todas as mensagens)
//   off(tipo, fn)             remove um ouvinte
//   estaLigado() → boolean    modoAtual() → 'tempo_real' | 'automatico' | 'sem_ligacao' | 'a_ligar' | 'desligado'
//   enviar(msg) → boolean
// Religação automática com espera crescente: 1 s → 2 s → 5 s → 10 s (máximo).
// =====================================================================================
import { api } from './api.js';
import { constantes, carregarConstantes, moduloAtivo } from './constantes.js';

const ESPERAS = [1000, 2000, 5000, 10000];
const INTERVALO_PLANO_B = 15000;          // o plano B pergunta ao servidor de 15 em 15 s
const CICLOS_ENTRE_MODULOS = 4;           // e confirma os módulos do servidor a cada ~1 minuto

let socket = null;
let tokenAtual = null;
let tentativas = 0;
let temporizadorReligar = null;
let temporizadorPing = null;
let ligado = false;
let modo = 'desligado';
let houveCorte = false;           // o WebSocket fechou (ou nunca abriu) desde a última ligação
let ultimaNotificacao = null;     // id da notificação mais recente conhecida (null = ainda não se sabe)
let planoB = null;                // { temporizador, assinaturas, falhou, ciclos, atualizarTudo } enquanto corre
const ouvintes = new Map();     // tipo → Set de funções

// Recurso que muda quando chega uma notificação (n.ref_tipo → recurso de 'cmm:atualizacao')
const RECURSO_DA_NOTIFICACAO = { ocorrencia: 'ocorrencia', obra: 'obra', alerta: 'alerta', pc_evento: 'pc', assiduidade: 'assiduidade' };

function emitir(tipo, msg) {
  for (const chave of [tipo, '*']) {
    for (const fn of ouvintes.get(chave) || []) {
      try { fn(msg); } catch (e) { console.error('Erro num ouvinte de tempo real:', e); }
    }
  }
}

function definirEstado(novoLigado, novoModo) {
  if (ligado === novoLigado && modo === novoModo) return;
  ligado = novoLigado;
  modo = novoModo;
  emitir('estado', { tipo: 'estado', ligado, modo });
}

function agendarReligacao() {
  clearTimeout(temporizadorReligar);
  if (!tokenAtual || !moduloAtivo('tempo_real')) return;
  const espera = ESPERAS[Math.min(tentativas, ESPERAS.length - 1)];
  tentativas++;
  temporizadorReligar = setTimeout(abrir, espera);
}

function abrir() {
  if (!tokenAtual || !moduloAtivo('tempo_real')) return;
  const protocolo = location.protocol === 'https:' ? 'wss:' : 'ws:';
  let ws;
  try {
    ws = new WebSocket(`${protocolo}//${location.host}/ws?token=${encodeURIComponent(tokenAtual)}`);
  } catch {
    houveCorte = true;
    iniciarPlanoB();
    agendarReligacao();
    return;
  }
  socket = ws;

  ws.addEventListener('open', () => {
    if (socket !== ws) return;
    tentativas = 0;
    pararPlanoB();
    definirEstado(true, 'tempo_real');
    // "ping" periódico para a ligação não ser fechada por inatividade
    clearInterval(temporizadorPing);
    temporizadorPing = setInterval(() => enviar({ tipo: 'ping' }), 25000);
    // Voltou depois de um corte: atualizar as páginas uma vez e confirmar os módulos do servidor
    if (houveCorte) {
      houveCorte = false;
      atualizarTudo();
      verificarModulos();
    }
  });

  ws.addEventListener('message', (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg?.tipo === 'notificacao' && msg.notificacao?.id) {
      ultimaNotificacao = Math.max(ultimaNotificacao ?? 0, Number(msg.notificacao.id) || 0);
    }
    if (msg && msg.tipo) emitir(msg.tipo, msg);
  });

  ws.addEventListener('close', (ev) => {
    if (socket !== ws) return;               // ligação antiga, já substituída
    socket = null;
    clearInterval(temporizadorPing);
    if (ev.code === 4001) {                  // o servidor recusou o token (sessão inválida)
      pararPlanoB();
      definirEstado(false, 'desligado');
      emitir('sessao_invalida', { tipo: 'sessao_invalida' });
      tokenAtual = null;
      return;
    }
    // Sem WebSocket: o plano B mantém a consola viva enquanto se tenta religar
    houveCorte = true;
    iniciarPlanoB({ atualizarTudo: true });
    agendarReligacao();
  });
  // 'error' é sempre seguido de 'close', por isso não é preciso tratar aqui
}

// =====================================================================================
// Plano B — perguntar ao servidor de 15 em 15 s
// =====================================================================================

// atualizarTudo: depois de um corte, a 1.ª verificação que resulte atualiza as páginas uma vez.
function iniciarPlanoB({ atualizarTudo: tudo = false } = {}) {
  if (!tokenAtual || planoB) return;
  planoB = { temporizador: null, assinaturas: null, falhou: false, ciclos: 0, atualizarTudo: tudo };
  definirEstado(false, 'automatico');
  verificarNovidades();
}

function pararPlanoB() {
  if (!planoB) return;
  clearTimeout(planoB.temporizador);
  planoB = null;
}

function emitirAtualizacao(recurso, id = null) {
  emitir('atualizacao', { tipo: 'atualizacao', recurso, id });
}

// Todas as páginas voltam a pedir os dados (recursos das extensões ligadas).
function atualizarTudo() {
  emitirAtualizacao('ocorrencia');
  if (moduloAtivo('obras')) emitirAtualizacao('obra');
  if (moduloAtivo('assiduidade')) emitirAtualizacao('assiduidade');
  if (moduloAtivo('protecao_civil')) { emitirAtualizacao('alerta'); emitirAtualizacao('pc'); }
}

// "Assinatura" de cada recurso: um texto que muda quando os dados do resumo mudam.
function assinaturasDe(painel, estadoPc) {
  const a = {};
  if (painel) {
    // qualquer ação numa ocorrência muda a data de atualização (e a ocorrência sobe nas recentes)
    a.ocorrencia = JSON.stringify([painel.ocorrencias, (painel.recentes || []).map((o) => [o.id, o.estado, o.atualizada_em])]);
    if (painel.obras) a.obra = JSON.stringify(painel.obras);
    if (painel.equipa) a.assiduidade = JSON.stringify(painel.equipa);
  }
  if (estadoPc) {
    a.alerta = JSON.stringify((estadoPc.alertas_ativos || []).map((x) => [x.id, x.estado, x.nivel, x.emitido_em, x.expirado]));
    a.pc = JSON.stringify([
      estadoPc.situacao_alerta?.ativa, estadoPc.pmepc?.ativo, estadoPc.ccom?.ativo, estadoPc.epm?.nivel, estadoPc.epe?.nivel,
      estadoPc.perigo_incendio?.classe, estadoPc.rascunhos, (estadoPc.avisos_meteo || []).map((x) => x.id), estadoPc.eventos?.[0]?.id,
    ]);
  }
  return a;
}

// Notificações novas (id maior do que o último conhecido), da mais antiga para a mais recente.
// Na primeira verificação só se guarda a referência (as antigas não aparecem como novas).
function tratarNotificacoes(lista) {
  const maior = Math.max(0, ...lista.map((n) => Number(n.id) || 0));
  if (ultimaNotificacao === null) { ultimaNotificacao = maior; return; }
  const novas = lista.filter((n) => Number(n.id) > ultimaNotificacao).sort((a, b) => a.id - b.id);
  ultimaNotificacao = Math.max(ultimaNotificacao, maior);
  for (const n of novas) {
    emitir('notificacao', { tipo: 'notificacao', notificacao: n });
    const recurso = RECURSO_DA_NOTIFICACAO[n.ref_tipo];
    if (recurso) emitirAtualizacao(recurso, ['ocorrencia', 'obra'].includes(recurso) ? n.ref_id ?? null : null);
  }
}

async function verificarNovidades() {
  const atual = planoB;
  if (!atual || !tokenAtual) return;
  const pedidos = [api('/notificacoes?limite=20'), api('/painel')];
  if (moduloAtivo('protecao_civil')) pedidos.push(api('/pc/estado'));
  const [rn, rp, rpc] = await Promise.allSettled(pedidos);
  if (planoB !== atual) return;                 // entretanto o WebSocket voltou (ou a sessão terminou)

  if (rn.status === 'rejected') {
    // «Sem ligação» só quando a própria API falha (um 401 já leva ao login — api.js)
    atual.falhou = true;
    definirEstado(false, 'sem_ligacao');
  } else {
    const recuperou = atual.falhou;
    atual.falhou = false;
    definirEstado(false, 'automatico');
    tratarNotificacoes(rn.value?.notificacoes || []);
    const assinaturas = assinaturasDe(rp.status === 'fulfilled' ? rp.value : null, rpc?.status === 'fulfilled' ? rpc.value : null);
    if (atual.assinaturas) {
      for (const [recurso, texto] of Object.entries(assinaturas)) {
        if (atual.assinaturas[recurso] !== undefined && texto !== atual.assinaturas[recurso]) emitirAtualizacao(recurso);
      }
    }
    if ((!atual.assinaturas && atual.atualizarTudo) || recuperou) atualizarTudo();
    atual.assinaturas = { ...atual.assinaturas, ...assinaturas };
    atual.ciclos++;
    if (recuperou || atual.ciclos % CICLOS_ENTRE_MODULOS === 0) verificarModulos();
  }
  if (planoB === atual) atual.temporizador = setTimeout(verificarNovidades, INTERVALO_PLANO_B);
}

// O servidor pode ter sido reiniciado com outras extensões (CMM_MODULOS): voltar a ler as constantes
// e, se os módulos mudaram, avisar ('modulos') e passar a usar (ou a dispensar) o WebSocket.
async function verificarModulos() {
  const antes = JSON.stringify(constantes().modulos ?? null);
  try { await carregarConstantes({ forcar: true }); } catch { return; }
  if (JSON.stringify(constantes().modulos ?? null) === antes || !tokenAtual) return;
  emitir('modulos', { tipo: 'modulos' });
  if (!moduloAtivo('tempo_real')) {
    clearTimeout(temporizadorReligar);       // o servidor já não aceita o WebSocket: fica só o plano B
  } else if (!socket) {
    tentativas = 0;
    abrir();                                 // o tempo real voltou a estar ligado
  }
}

// =====================================================================================
// API pública
// =====================================================================================

/** Abre a ligação com o token da sessão (com o mesmo token já ligado ou a tentar, não faz nada) */
export function ligar(token) {
  if (!token || token === tokenAtual) return;
  desligar();
  tokenAtual = token;
  tentativas = 0;
  houveCorte = false;
  ultimaNotificacao = null;
  if (moduloAtivo('tempo_real')) {
    definirEstado(false, 'a_ligar');
    abrir();
  } else {
    iniciarPlanoB();                         // o servidor não tem tempo real: só o plano B
  }
}

/** Fecha a ligação e cancela as religações e o plano B (ex.: ao terminar sessão) */
export function desligar() {
  tokenAtual = null;
  clearTimeout(temporizadorReligar);
  clearInterval(temporizadorPing);
  pararPlanoB();
  const ws = socket;
  socket = null;
  if (ws) { try { ws.close(1000, 'Fim de sessão'); } catch { /* ignorar */ } }
  definirEstado(false, 'desligado');
}

/** Regista um ouvinte. Devolve uma função que o remove. */
export function on(tipo, fn) {
  if (!ouvintes.has(tipo)) ouvintes.set(tipo, new Set());
  ouvintes.get(tipo).add(fn);
  return () => off(tipo, fn);
}

export function off(tipo, fn) {
  ouvintes.get(tipo)?.delete(fn);
}

export function estaLigado() {
  return ligado;
}

/** Como a consola está a receber as novidades: 'tempo_real', 'automatico', 'sem_ligacao', 'a_ligar' ou 'desligado' */
export function modoAtual() {
  return modo;
}

/** Envia uma mensagem ao servidor (só funciona com a ligação aberta) */
export function enviar(msg) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(msg));
  return true;
}
