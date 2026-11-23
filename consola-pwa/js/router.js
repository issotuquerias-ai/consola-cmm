// =====================================================================================
// router.js — navegação por "hash" (#/painel, #/ocorrencias/42, #/ocorrencias?vista=caixa)
// -------------------------------------------------------------------------------------
// Porquê hash? Funciona com ficheiros estáticos (o servidor não precisa de conhecer as rotas)
// e o botão "Retroceder" do browser funciona sem código extra.
//
// Cada rota: { caminho: '/ocorrencias/:id', modulo: () => import('./paginas/x.js'), titulo,
//              publica (sem sessão), permissao ('chefiar' | (utilizador) => bool),
//              extensao ('obras', 'mapa'... — só abre com esse módulo ligado no servidor) }
// Contrato das páginas (js/paginas/*.js):
//   export async function render(contentor, params)   — params = { ...parâmetros da rota, query }
//        ex.: #/ocorrencias/42?separador=equipa → { id: '42', query: { separador: 'equipa' } }
//   export function destruir()                        — opcional (limpar intervalos, mapas, ouvintes)
//   export function aoMudarParametros(params)         — opcional: se existir e só a query mudar
//        (ex.: #/ocorrencias?vista=caixa → ?vista=todas) é chamada em vez de redesenhar tudo.
// Guardas: rota não pública sem sessão → #/login (e volta ao destino depois de entrar);
//          sem permissão ou extensão desligada neste servidor → página "Sem permissão";
//          rota desconhecida → página 404.
//
// API: definirRotas(lista) · iniciarRouter() · navegar(hash, { substituir }) · rotaAtual()
//      recarregar() · destinoAposLogin()
// =====================================================================================
import { temSessao, obterUtilizador, temPermissao } from './sessao.js';
import { moduloAtivo } from './constantes.js';
import { carregando, erroCarregamento, estadoVazio, executarLimpezasPagina } from './ui.js';
import { montarShell, desmontarShell, novoContentorPagina, marcarNavegacao, definirTitulo } from './layout.js';

const CHAVE_DESTINO = 'cmm.destino';

let rotas = [];
let atual = null;            // { rota, params, caminho, modulo, chave }
let contadorNavegacao = 0;   // evita que uma página lenta apareça depois de já termos mudado

/** Converte '/ocorrencias/:id' numa expressão regular com grupos nomeados */
function compilar(caminho) {
  const padrao = caminho.replace(/\//g, '\\/').replace(/:(\w+)/g, '(?<$1>[^/]+)');
  return new RegExp(`^${padrao}\\/?$`);
}

export function definirRotas(lista) {
  rotas = lista.map((r) => ({ ...r, regex: compilar(r.caminho) }));
}

/** Lê o hash atual → { caminho: '/ocorrencias/42', query: { vista: 'caixa' } } */
function lerHash() {
  let bruto = location.hash.replace(/^#/, '');
  try { bruto = decodeURI(bruto); } catch { /* endereço mal formado: usar tal como está */ }
  bruto = bruto || '/';
  const [caminho, textoQuery = ''] = bruto.split('?');
  const query = Object.fromEntries(new URLSearchParams(textoQuery));
  return { caminho: caminho || '/', query };
}

function encontrar(caminho) {
  for (const rota of rotas) {
    const m = rota.regex.exec(caminho);
    if (m) {
      const params = {};
      for (const [k, v] of Object.entries(m.groups || {})) params[k] = decodeURIComponent(v);
      return { rota, params };
    }
  }
  return null;
}

function temAcesso(rota) {
  if (!rota.permissao) return true;
  if (typeof rota.permissao === 'function') return Boolean(rota.permissao(obterUtilizador() || {}));
  return temPermissao(rota.permissao);
}

/** Navega para um hash. substituir=true não cria entrada no histórico. */
export function navegar(hash, { substituir = false } = {}) {
  const alvo = hash.startsWith('#') ? hash : `#${hash}`;
  if (alvo === location.hash) { tratarMudanca(); return; }
  if (substituir) {
    history.replaceState(null, '', alvo);
    tratarMudanca();
  } else {
    location.hash = alvo;
  }
}

/** Rota atual: { caminho, params, titulo } */
export function rotaAtual() {
  return atual ? { caminho: atual.caminho, params: atual.params, titulo: atual.rota?.titulo } : null;
}

/** Volta a desenhar a página atual */
export function recarregar() {
  if (atual) atual.chave = null;
  tratarMudanca();
}

/** Hash para onde ir depois do login (a página que a pessoa tentou abrir, ou o painel) */
export function destinoAposLogin() {
  let destino = null;
  try { destino = sessionStorage.getItem(CHAVE_DESTINO); sessionStorage.removeItem(CHAVE_DESTINO); } catch { /* ignorar */ }
  return destino && !destino.startsWith('#/login') ? destino : '#/painel';
}

async function tratarMudanca() {
  const { caminho, query } = lerHash();

  // Raiz → painel (com sessão) ou login
  if (caminho === '/' || caminho === '') {
    navegar(temSessao() ? '#/painel' : '#/login', { substituir: true });
    return;
  }

  const encontrada = encontrar(caminho);
  const rota = encontrada?.rota || null;
  const params = { ...(encontrada?.params || {}), query };

  // Guarda de sessão
  if ((!rota || !rota.publica) && !temSessao()) {
    try { sessionStorage.setItem(CHAVE_DESTINO, location.hash); } catch { /* ignorar */ }
    navegar('#/login', { substituir: true });
    return;
  }

  // Só mudou a query da mesma página e a página sabe tratar disso?
  const chave = rota ? `${rota.caminho}|${JSON.stringify(encontrada.params)}` : `404|${caminho}`;
  if (atual && atual.chave === chave && atual.modulo?.aoMudarParametros) {
    atual.params = params;
    try { await atual.modulo.aoMudarParametros(params); } catch (e) { console.error(e); }
    return;
  }

  const numero = ++contadorNavegacao;

  // Limpar a página anterior
  executarLimpezasPagina();
  try { atual?.modulo?.destruir?.(); } catch (e) { console.error(e); }
  atual = { rota, params, caminho, modulo: null, chave };

  // Página pública (login) ocupa o ecrã todo; as outras ficam dentro da "casca" (menu + barra)
  let contentor;
  if (rota?.publica) {
    desmontarShell();
    const raiz = document.getElementById('app');
    contentor = document.createElement('div');
    contentor.className = 'pagina-publica';
    raiz.replaceChildren(contentor);
    document.title = `${rota.titulo || 'Entrar'} · Consola CMM`;
  } else {
    montarShell();
    contentor = novoContentorPagina();
    marcarNavegacao(caminho);
    definirTitulo(rota?.titulo || 'Página não encontrada');
  }
  window.scrollTo(0, 0);

  if (!rota) {
    contentor.innerHTML = estadoVazio({
      icone: 'mapa', titulo: 'Página não encontrada',
      texto: 'O endereço que abriu não existe nesta consola.', acao: { texto: 'Voltar ao painel', href: '#/painel', icone: 'casa' },
    });
    return;
  }
  // Extensão desligada neste servidor: tal como uma rota sem permissão (com a explicação certa)
  const desligada = Boolean(rota.extensao) && !moduloAtivo(rota.extensao);
  if (desligada || !temAcesso(rota)) {
    contentor.innerHTML = estadoVazio({
      icone: 'cadeado', titulo: 'Sem permissão',
      texto: desligada ? 'Esta área da consola é uma extensão que está desligada neste servidor.' : 'O seu perfil não tem acesso a esta área da consola.',
      acao: { texto: 'Voltar ao painel', href: '#/painel', icone: 'casa' },
    });
    return;
  }

  carregando(contentor);
  try {
    const modulo = await rota.modulo();
    if (numero !== contadorNavegacao) return;          // entretanto o utilizador mudou de página
    atual.modulo = modulo;
    contentor.innerHTML = '';
    await modulo.render(contentor, params);
  } catch (erro) {
    if (numero !== contadorNavegacao) return;
    console.error(`Erro ao abrir ${caminho}:`, erro);
    erroCarregamento(contentor, erro, () => recarregar());
  }
}

export function iniciarRouter() {
  window.addEventListener('hashchange', tratarMudanca);
  tratarMudanca();
}
