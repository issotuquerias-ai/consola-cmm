// =====================================================================================
// api.js — todas as chamadas HTTP ao servidor passam por aqui
// -------------------------------------------------------------------------------------
//   const dados = await api('/ocorrencias?vista=caixa');
//   const oc    = await api(`/ocorrencias/${id}/encaminhar`, { metodo: 'POST', corpo: { unidade_id: 39 } });
//
// • O prefixo '/api' é acrescentado automaticamente ('/painel' → '/api/painel').
//   (Também aceita caminhos que já começam por '/api/'.)
// • Junta o cabeçalho "Authorization: Bearer <token>" quando há sessão.
// • Devolve o JSON já convertido em objeto (ou null se a resposta não tiver corpo).
// • Em caso de erro lança ErroApi { estado, mensagem, dados }:
//     estado 0   → sem ligação ao servidor ("Sem ligação ao servidor.")
//     estado 4xx → mensagem = campo "erro" do servidor (já em português)
// • 401 com sessão iniciada → limpa a sessão, vai para #/login e dispara window
//   'cmm:sessao-expirada' (app.js mostra o toast "A sua sessão expirou.").
//   (Não importamos ui.js aqui para evitar dependências circulares entre módulos.)
// • Dispara window 'cmm:ligacao' com detail { online: true|false } quando a ligação muda
//   (o layout usa-o para mostrar a faixa "Sem ligação ao servidor").
// =====================================================================================
import { obterToken, limparSessao } from './sessao.js';

export class ErroApi extends Error {
  constructor(estado, mensagem, dados = null) {
    super(mensagem);
    this.name = 'ErroApi';
    this.estado = estado;       // código HTTP (0 = sem ligação)
    this.mensagem = mensagem;   // texto pronto a mostrar ao utilizador
    this.dados = dados;         // corpo JSON completo da resposta de erro (se existir)
  }
}

// Mensagens por omissão quando o servidor não envia { erro }
const MENSAGENS_ESTADO = {
  400: 'Pedido inválido.',
  401: 'Sessão inválida ou expirada.',
  403: 'Não tem permissão para esta operação.',
  404: 'Não encontrado.',
  409: 'Esta ação não é possível no estado atual.',
  429: 'Demasiadas tentativas. Aguarde um minuto.',
  500: 'Erro interno do servidor.',
};

let online = true;
function definirOnline(valor) {
  if (online === valor) return;
  online = valor;
  window.dispatchEvent(new CustomEvent('cmm:ligacao', { detail: { online } }));
}

// Estado atual da ligação ao servidor (segundo o último pedido feito)
export function estaOnline() {
  return online;
}

let aTratarExpiracao = false;
function tratarSessaoExpirada() {
  if (aTratarExpiracao) return;          // vários pedidos podem falhar ao mesmo tempo
  aTratarExpiracao = true;
  limparSessao();
  window.dispatchEvent(new CustomEvent('cmm:sessao-expirada'));
  location.hash = '#/login';
  setTimeout(() => { aTratarExpiracao = false; }, 1500);
}

/**
 * Faz um pedido à API.
 * @param {string} caminho  ex.: '/ocorrencias/42'
 * @param {object} opcoes   { metodo = 'GET', corpo, sinal (AbortSignal) }
 * @returns {Promise<any>}  JSON da resposta
 */
export async function api(caminho, { metodo = 'GET', corpo, sinal } = {}) {
  const url = caminho.startsWith('/api/') ? caminho : `/api${caminho.startsWith('/') ? '' : '/'}${caminho}`;
  const token = obterToken();
  const cabecalhos = { Accept: 'application/json' };
  if (corpo !== undefined) cabecalhos['Content-Type'] = 'application/json';
  if (token) cabecalhos.Authorization = `Bearer ${token}`;

  let resposta;
  try {
    resposta = await fetch(url, {
      method: metodo,
      headers: cabecalhos,
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
      signal: sinal,
      cache: 'no-store',
    });
  } catch (e) {
    if (e?.name === 'AbortError') throw e;     // pedido cancelado de propósito
    definirOnline(false);
    throw new ErroApi(0, 'Sem ligação ao servidor.');
  }
  definirOnline(true);

  // Converter o corpo (pode não existir, ex.: 204)
  let dados = null;
  const texto = await resposta.text();
  if (texto) {
    try { dados = JSON.parse(texto); } catch { dados = null; }
  }

  if (!resposta.ok) {
    const mensagem = dados?.erro || MENSAGENS_ESTADO[resposta.status] || `Erro ${resposta.status}.`;
    // 401 num pedido autenticado = a sessão acabou (o login devolve 401 "Senha incorreta." sem token)
    if (resposta.status === 401 && token && !url.startsWith('/api/auth/login')) tratarSessaoExpirada();
    throw new ErroApi(resposta.status, mensagem, dados);
  }
  return dados;
}
