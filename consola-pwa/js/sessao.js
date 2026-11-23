// =====================================================================================
// sessao.js — sessão do utilizador no browser (token + dados do utilizador)
// -------------------------------------------------------------------------------------
// Chaves fixas (os testes automáticos dependem delas):
//   'cmm.token'      → token de sessão devolvido por POST /api/auth/login
//   'cmm.utilizador' → objeto "utilizador" (spec 02 §3) em JSON
// Por omissão usamos sessionStorage: cada separador/janela pode ter uma pessoa diferente
// (útil na demonstração: Gabinete do Munícipe numa janela e chefe dos SMAS noutra).
// Com "Manter sessão iniciada neste computador" guardamos em localStorage.
// Leitura: primeiro sessionStorage, depois localStorage.
//
// API:
//   obterToken() → string|null          obterUtilizador() → objeto|null
//   temSessao() → boolean               guardarSessao(token, utilizador, manter=false)
//   atualizarUtilizador(utilizador)     limparSessao()
//   temPermissao(nome) → boolean        (arrays contam como true quando não estão vazios)
//   sessaoPersistente() → boolean       (true se a sessão está em localStorage)
// Eventos: dispara window 'cmm:sessao' com detail { tipo: 'iniciada'|'terminada' }.
// =====================================================================================

const CHAVE_TOKEN = 'cmm.token';
const CHAVE_UTILIZADOR = 'cmm.utilizador';

// Acesso protegido ao storage (pode falhar em modo privado / browsers restritos)
function ler(storage, chave) {
  try { return storage.getItem(chave); } catch { return null; }
}
function escrever(storage, chave, valor) {
  try { storage.setItem(chave, valor); } catch { /* sem storage: a sessão dura só esta página */ }
}
function apagar(storage, chave) {
  try { storage.removeItem(chave); } catch { /* ignorar */ }
}

// Qual storage tem a sessão ativa (sessionStorage tem prioridade)
function storageAtivo() {
  if (ler(sessionStorage, CHAVE_TOKEN)) return sessionStorage;
  if (ler(localStorage, CHAVE_TOKEN)) return localStorage;
  return null;
}

export function obterToken() {
  const s = storageAtivo();
  return s ? ler(s, CHAVE_TOKEN) : null;
}

export function obterUtilizador() {
  const s = storageAtivo();
  if (!s) return null;
  try { return JSON.parse(ler(s, CHAVE_UTILIZADOR)) || null; } catch { return null; }
}

export function temSessao() {
  return Boolean(obterToken());
}

export function sessaoPersistente() {
  return storageAtivo() === localStorage;
}

// Guarda a sessão depois do login. manter=true → localStorage (sobrevive a fechar o browser).
export function guardarSessao(token, utilizador, manter = false) {
  if (manter) {
    // a sessão "deste computador" passa a ser esta; o separador deixa de ter sessão própria
    apagar(sessionStorage, CHAVE_TOKEN);
    apagar(sessionStorage, CHAVE_UTILIZADOR);
    escrever(localStorage, CHAVE_TOKEN, token);
    escrever(localStorage, CHAVE_UTILIZADOR, JSON.stringify(utilizador));
  } else {
    escrever(sessionStorage, CHAVE_TOKEN, token);
    escrever(sessionStorage, CHAVE_UTILIZADOR, JSON.stringify(utilizador));
  }
  window.dispatchEvent(new CustomEvent('cmm:sessao', { detail: { tipo: 'iniciada' } }));
}

// Atualiza só os dados do utilizador (ex.: depois de GET /api/auth/eu), no mesmo storage
export function atualizarUtilizador(utilizador) {
  const s = storageAtivo();
  if (s && utilizador) escrever(s, CHAVE_UTILIZADOR, JSON.stringify(utilizador));
}

// Termina a sessão neste separador. Se a sessão vinha do localStorage ("manter sessão"),
// também a apaga de lá — sair é sair.
export function limparSessao() {
  const token = obterToken();
  apagar(sessionStorage, CHAVE_TOKEN);
  apagar(sessionStorage, CHAVE_UTILIZADOR);
  if (token && ler(localStorage, CHAVE_TOKEN) === token) {
    apagar(localStorage, CHAVE_TOKEN);
    apagar(localStorage, CHAVE_UTILIZADOR);
  }
  window.dispatchEvent(new CustomEvent('cmm:sessao', { detail: { tipo: 'terminada' } }));
}

// Verifica uma permissão do utilizador (utilizador.permissoes[nome]).
// Ex.: temPermissao('chefiar'), temPermissao('pc_niveis') (true se o array não estiver vazio).
export function temPermissao(nome) {
  const valor = obterUtilizador()?.permissoes?.[nome];
  if (Array.isArray(valor)) return valor.length > 0;
  return Boolean(valor);
}
