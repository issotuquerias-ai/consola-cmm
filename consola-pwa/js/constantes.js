// =====================================================================================
// constantes.js — enumerações do servidor (estados, prioridades, cores, rótulos...)
// -------------------------------------------------------------------------------------
// O servidor é a ÚNICA fonte das listas (GET /api/constantes). Assim, se um rótulo ou uma
// cor mudar no servidor, a consola e a app móvel mudam ao mesmo tempo.
// Guardamos uma cópia em localStorage para a consola continuar a funcionar sem rede.
//
// API:
//   await carregarConstantes({ forcar })   → objeto com todas as enumerações
//   constantes()                           → o mesmo objeto (já carregado)
//   rotulo('estados_ocorrencia', 'em_curso')   → 'Em curso'   (devolve a chave se não existir)
//   cor('prioridades', 'urgente')              → '#dc2626'    (cinzento se não existir)
//   item('niveis_alerta', 'laranja')           → { rotulo, cor, peso, ... } | null
//   lista('estados_obra')                      → [{ chave, rotulo, cor, ... }, ...] (pela ordem do servidor)
//   nomeCurtoFreguesia('União das Freguesias de Pegões') → 'Pegões'
//   moduloAtivo('obras')                       → true se a extensão está ligada neste servidor
//                                                (constantes.modulos; ver CMM_MODULOS no servidor)
// =====================================================================================
import { api } from './api.js';

const CHAVE_CACHE = 'cmm.constantes';
const COR_NEUTRA = '#64748b';

let dados = {};

function lerCache() {
  try { return JSON.parse(localStorage.getItem(CHAVE_CACHE)) || null; } catch { return null; }
}

// Carrega as constantes do servidor (ou da cache se o servidor não responder).
export async function carregarConstantes({ forcar = false } = {}) {
  if (!forcar && Object.keys(dados).length) return dados;
  try {
    dados = (await api('/constantes')) || {};
    try { localStorage.setItem(CHAVE_CACHE, JSON.stringify(dados)); } catch { /* sem espaço: ignorar */ }
  } catch (erro) {
    const cache = lerCache();
    if (cache) dados = cache;
    else throw erro;               // sem servidor e sem cache: quem chamou decide o que mostrar
  }
  return dados;
}

export function constantes() {
  return dados;
}

// Devolve o objeto de uma chave (ou null). Para listas em array (freguesias) procura por "nome"/"chave".
export function item(grupo, chave) {
  const g = dados[grupo];
  if (!g || chave == null) return null;
  if (Array.isArray(g)) return g.find((x) => x.chave === chave || x.nome === chave) || null;
  return g[chave] ?? null;
}

export function rotulo(grupo, chave) {
  const i = item(grupo, chave);
  if (i == null) return chave == null ? '' : String(chave);
  if (typeof i === 'string') return i;
  return i.rotulo ?? i.nome_curto ?? i.nome ?? String(chave);
}

export function cor(grupo, chave) {
  const i = item(grupo, chave);
  return (i && typeof i === 'object' && i.cor) || COR_NEUTRA;
}

// Lista ordenada [{ chave, ...valores }] — pronta para <select> e chips de filtro
export function lista(grupo) {
  const g = dados[grupo];
  if (!g) return [];
  if (Array.isArray(g)) return g.map((x) => ({ chave: x.chave ?? x.nome, ...x }));
  return Object.entries(g).map(([chave, v]) => (typeof v === 'object' ? { chave, ...v } : { chave, rotulo: v }));
}

// Extensão (módulo) ligada neste servidor? Nomes: tempo_real, fotografias, mapa, obras,
// assiduidade, protecao_civil. O núcleo está sempre ligado. Um servidor que ainda não envie
// "modulos" (versão antiga) conta como tendo tudo ligado.
export function moduloAtivo(nome) {
  return dados.modulos?.[nome] !== false;
}

// "União das Freguesias de Montijo e Afonsoeiro" → "Montijo e Afonsoeiro"
export function nomeCurtoFreguesia(nome) {
  if (!nome) return '';
  const i = item('freguesias', nome);
  if (i?.nome_curto) return i.nome_curto;
  return String(nome).replace(/^União das Freguesias d[eao]s?\s+/i, '');
}
