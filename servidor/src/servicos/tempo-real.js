// =====================================================================
// Tempo real (WebSocket em /ws): o servidor "empurra" mensagens para a
// consola e para a app sem estas terem de perguntar — notificações novas,
// alertas de proteção civil e avisos de que algo mudou.
// Cada cliente liga-se a ws://<servidor>/ws?token=<token da sessão>.
// A sessão é confirmada na ligação e depois de 30 em 30 s: quando a sessão
// termina (sair, mudança de senha, 12 h) a ligação é fechada com o código 4001.
// Com a extensão do tempo real (E1) desligada (CMM_MODULOS), o server.js chama
// recusarTempoReal em vez de iniciarTempoReal: os pedidos de ligação recebem 404 e
// os clientes passam ao "plano B" (perguntam ao servidor de x em x segundos).
// =====================================================================
import { WebSocketServer, WebSocket } from 'ws';
import { utilizadorDoToken } from './autenticacao.js';
import { MENSAGEM_MODULO_DESLIGADO } from './permissoes.js';

// As mensagens dos clientes são pequenas (só "ping"): mais do que isto é recusado.
const TAMANHO_MAXIMO_MENSAGEM = 4096;
// Código de fecho "sessão inválida" (os clientes voltam ao ecrã de login).
const CODIGO_SESSAO_INVALIDA = 4001;

let servidorWs = null;
// funcionario_id → conjunto de ligações abertas (a mesma pessoa pode ter a PWA e a app abertas).
const ligacoes = new Map();

// Envia uma mensagem (objeto) a uma ligação, se ainda estiver aberta.
function enviar(socket, mensagem) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(mensagem));
}

function registarLigacao(funcionarioId, socket) {
  if (!ligacoes.has(funcionarioId)) ligacoes.set(funcionarioId, new Set());
  ligacoes.get(funcionarioId).add(socket);
}

function removerLigacao(funcionarioId, socket) {
  const conjunto = ligacoes.get(funcionarioId);
  if (!conjunto) return;
  conjunto.delete(socket);
  if (!conjunto.size) ligacoes.delete(funcionarioId);
}

// Arranca o servidor WebSocket na mesma porta do servidor HTTP (caminho /ws).
export function iniciarTempoReal(servidorHttp) {
  servidorWs = new WebSocketServer({ server: servidorHttp, path: '/ws', maxPayload: TAMANHO_MAXIMO_MENSAGEM });

  servidorWs.on('connection', (socket, req) => {
    // Autenticação: o token vem na query string (?token=...).
    const token = new URL(req.url, 'http://localhost').searchParams.get('token');
    const utilizador = utilizadorDoToken(token);
    if (!utilizador) {
      socket.close(CODIGO_SESSAO_INVALIDA, 'Sessão inválida');
      return;
    }

    socket.funcionarioId = utilizador.id;
    socket.token = token;          // fica só em memória, para confirmar a sessão mais tarde
    socket.vivo = true;
    registarLigacao(utilizador.id, socket);

    socket.on('pong', () => { socket.vivo = true; });
    socket.on('message', (dados) => {
      try {
        const msg = JSON.parse(String(dados));
        if (msg?.tipo === 'ping') enviar(socket, { tipo: 'pong' });
      } catch {
        // mensagens que não são JSON são ignoradas
      }
    });
    socket.on('close', () => removerLigacao(utilizador.id, socket));
    socket.on('error', () => removerLigacao(utilizador.id, socket));

    enviar(socket, { tipo: 'ola', funcionario_id: utilizador.id });
  });

  // De 30 em 30 s: ping a todos; quem não respondeu ao ping anterior é desligado
  // (por exemplo, um telemóvel que perdeu o Wi-Fi sem fechar a ligação), e quem
  // já não tem sessão válida (expirou ou foi terminada) recebe o código 4001.
  const intervalo = setInterval(() => {
    for (const socket of servidorWs.clients) {
      if (!socket.vivo) {
        socket.terminate();
        continue;
      }
      if (socket.token && !utilizadorDoToken(socket.token)) {
        socket.close(CODIGO_SESSAO_INVALIDA, 'Sessão terminada');
        continue;
      }
      socket.vivo = false;
      socket.ping();
    }
  }, 30_000);
  intervalo.unref();
  servidorWs.on('close', () => clearInterval(intervalo));

  return servidorWs;
}

// Tempo real desligado: o WebSocket não é aceite. Cada pedido de ligação ("upgrade") recebe
// uma resposta HTTP 404 com a mensagem dos módulos desligados e o socket é fechado. As funções
// de envio continuam a poder ser chamadas (sem ligações abertas, não enviam nada).
export function recusarTempoReal(servidorHttp) {
  servidorHttp.on('upgrade', (req, socket) => {
    const corpo = JSON.stringify({ erro: MENSAGEM_MODULO_DESLIGADO });
    socket.on('error', () => {});      // o cliente pode já ter desistido
    socket.end(
      'HTTP/1.1 404 Not Found\r\nContent-Type: application/json; charset=utf-8\r\n' +
      `Content-Length: ${Buffer.byteLength(corpo)}\r\nConnection: close\r\n\r\n${corpo}`
    );
  });
}

// Envia a mensagem a todas as ligações dos funcionários indicados (id ou array de ids).
export function enviarPara(funcionarioIds, mensagem) {
  const ids = Array.isArray(funcionarioIds) ? funcionarioIds : [funcionarioIds];
  for (const id of ids) {
    for (const socket of ligacoes.get(id) ?? []) enviar(socket, mensagem);
  }
}

// Envia a mensagem a todas as ligações abertas.
export function enviarParaTodos(mensagem) {
  if (!servidorWs) return;
  for (const socket of servidorWs.clients) enviar(socket, mensagem);
}

/**
 * Fecha as ligações de uma sessão que terminou (código 4001).
 *   { token }                         → só as ligações abertas com esse token (ex.: "Sair")
 *   { funcionarioId, excetoToken }    → todas as ligações da pessoa menos as da sessão atual
 *                                       (ex.: depois de mudar a senha)
 * @returns {number} quantas ligações foram fechadas
 */
export function fecharLigacoes({ token = null, funcionarioId = null, excetoToken = null } = {}) {
  if (!servidorWs) return 0;
  let fechadas = 0;
  for (const socket of servidorWs.clients) {
    const mesmoToken = token !== null && socket.token === token;
    const mesmaPessoa = funcionarioId !== null && socket.funcionarioId === funcionarioId && socket.token !== excetoToken;
    if (mesmoToken || mesmaPessoa) {
      socket.close(CODIGO_SESSAO_INVALIDA, 'Sessão terminada');
      fechadas++;
    }
  }
  return fechadas;
}

// Número de ligações abertas (útil para o painel / diagnóstico).
export function numeroLigados() {
  return servidorWs ? servidorWs.clients.size : 0;
}
