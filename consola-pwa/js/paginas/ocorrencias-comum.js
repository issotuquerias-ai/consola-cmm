// =====================================================================================
// paginas/ocorrencias-comum.js — ajudas partilhadas pelas 3 páginas das ocorrências
// -------------------------------------------------------------------------------------
// Usado por: ocorrencias.js (lista), ocorrencia-nova.js (registo) e ocorrencia-detalhe.js.
//  • carregarEstilos()   → junta css/paginas/ocorrencias.css ao <head> (uma única vez);
//  • obterUnidades()     → GET /api/unidades, guardado em memória (a estrutura não muda);
//  • obterCategorias()   → GET /api/ocorrencias/categorias, também guardado em memória;
//  • pequenos componentes visuais (tipo de ocorrência, sigla colorida, percurso GM → SMAS).
// =====================================================================================
import { api } from '../api.js';
import { rotulo } from '../constantes.js';
import { html, icone, etiqueta, sigla, el } from '../ui.js';

// Estados em que a ocorrência ainda está "aberta" (não encerrada nem arquivada)
export const ESTADOS_ABERTOS = ['registada', 'encaminhada', 'atribuida', 'em_curso', 'em_espera', 'resolvida'];

// Ícone de cada tipo de ocorrência (constantes.tipos_ocorrencia)
export const ICONE_TIPO = {
  queixa: 'mensagem',
  interna: 'edificio',
  vistoria: 'prancheta-check',
  protecao_civil: 'escudo-alerta',
};

// ---------------------------------------------------------------------------------
// Folha de estilos própria destas páginas (carregada só quando são abertas)
// ---------------------------------------------------------------------------------
let promessaEstilos = null;

/** Insere <link rel="stylesheet" href="/css/paginas/ocorrencias.css"> uma vez e espera que carregue. */
export function carregarEstilos() {
  if (promessaEstilos) return promessaEstilos;
  promessaEstilos = new Promise((resolver) => {
    let link = document.querySelector('link[data-estilos="ocorrencias"]');
    if (link) { resolver(); return; }
    link = el('link', { rel: 'stylesheet', href: '/css/paginas/ocorrencias.css', 'data-estilos': 'ocorrencias' });
    // não bloquear a página se o ficheiro demorar (ou faltar): no máximo 1,5 s
    const fim = setTimeout(resolver, 1500);
    link.addEventListener('load', () => { clearTimeout(fim); resolver(); });
    link.addEventListener('error', () => { clearTimeout(fim); resolver(); });
    document.head.append(link);
  });
  return promessaEstilos;
}

// ---------------------------------------------------------------------------------
// Listas que quase nunca mudam (guardadas enquanto a consola estiver aberta)
// ---------------------------------------------------------------------------------
let promessaUnidades = null;
let promessaCategorias = null;

/** [{ id, sigla, nome, tipo, unidade_mae_id, recebe_queixas, cor, ... }] */
export function obterUnidades() {
  if (!promessaUnidades) {
    promessaUnidades = api('/unidades')
      .then((r) => r?.unidades || [])
      .catch((e) => { promessaUnidades = null; throw e; });   // falhou: tentar de novo da próxima vez
  }
  return promessaUnidades;
}

/** [{ id, grupo, nome, unidade_sugerida_id, unidade_sugerida_sigla, prioridade_sugerida, entidade_externa }] */
export function obterCategorias() {
  if (!promessaCategorias) {
    promessaCategorias = api('/ocorrencias/categorias')
      .then((r) => r?.categorias || [])
      .catch((e) => { promessaCategorias = null; throw e; });
  }
  return promessaCategorias;
}

// ---------------------------------------------------------------------------------
// Pequenos componentes
// ---------------------------------------------------------------------------------

/** Etiqueta com o tipo da ocorrência (Queixa de munícipe, Vistoria a obra...) */
export function etiquetaTipo(tipo) {
  return etiqueta(rotulo('tipos_ocorrencia', tipo), {
    icone: ICONE_TIPO[tipo] || 'documento',
    cor: tipo === 'protecao_civil' ? '#e8590c' : tipo === 'vistoria' ? '#7c3aed' : null,
  });
}

/** Sigla colorida com a cor da unidade (se a conhecermos) */
export function siglaUnidade(textoSigla, unidades = [], opcoes = {}) {
  if (!textoSigla) return html`<span class="texto-suave">—</span>`;
  const u = unidades.find((x) => x.sigla === textoSigla);
  return sigla(textoSigla, u?.cor || '#0e4f86', opcoes);
}

/** Percurso de unidades: GM → DTRAS → UMOM (a última é a unidade atual) */
export function percursoUnidades(siglas = [], unidades = []) {
  return html`<span class="oc-percurso">${siglas.map((s, i) => html`${i ? icone('seta-direita', 14, 'oc-percurso-seta') : ''}<span class="oc-percurso-passo${i === siglas.length - 1 ? ' atual' : ''}">${siglaUnidade(s, unidades)}</span>`)}</span>`;
}

/**
 * Para usar como aoAlterar de formularioModal: o formulário só valida ao submeter, por isso
 * tiramos o aviso vermelho de um campo logo que a pessoa o preenche.
 */
export function limparErrosPreenchidos(_valores, controlo) {
  controlo.elemento.querySelectorAll('.campo.com-erro').forEach((campo) => {
    const entradas = [...campo.querySelectorAll('input, select, textarea')];
    const preenchido = entradas.some((e) => (e.type === 'radio' || e.type === 'checkbox' ? e.checked : e.value.trim() !== ''));
    if (preenchido) {
      campo.classList.remove('com-erro');
      campo.querySelector('.campo-erro')?.classList.add('oculto');
    }
  });
}

/** Mensagem legível de um erro (ErroApi ou Error) */
export function mensagemErro(erro) {
  return erro?.mensagem || erro?.message || 'Ocorreu um erro inesperado.';
}

/** Texto sem acentos e em minúsculas (para pesquisas locais) */
export function normalizar(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
