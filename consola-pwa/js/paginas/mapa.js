// =====================================================================================
// paginas/mapa.js — Mapa do concelho (#/mapa)
// -------------------------------------------------------------------------------------
// Para as unidades que trabalham sobretudo na rua (permissão ver_mapa: fiscalização,
// urbanismo, obras e espaços públicos, SMAS…), para as chefias que as gerem e para a
// Proteção Civil:
//  • mapa grande do concelho (Leaflet) com as ocorrências que têm localização, coloridas
//    pelo estado — maiores as urgentes e as altas, contorno vermelho nas urgentes e um anel
//    escuro à volta das minhas tarefas; com o mapa afastado (zoom ≤ 12) os círculos encolhem —
//    e, ao lado, a lista das mesmas ocorrências (por baixo do mapa em ecrãs estreitos).
//    Escolher uma na lista centra o mapa e abre o popup (a página rola até ele, se for
//    preciso). Com o teclado usa-se a lista: os marcadores ficam fora da ordem do Tab (seriam
//    até 500 paragens) mas têm nome (aria-label);
//  • 1.ª vista: aproximada às ocorrências. O concelho é descontínuo e, com ocorrências nos dois
//    territórios, abre no que tem mais (as da cidade ficavam umas em cima das outras num mapa
//    afastado o bastante para mostrar os dois); os botões das zonas dizem quantas há em cada
//    território. Sem nenhuma, mostra o concelho inteiro;
//  • âmbito (decidido pelo servidor): "unidade" = ocorrências das unidades que a pessoa
//    chefia e as suas tarefas; "concelho" = todas (Proteção Civil e visão global), só com
//    dados operacionais — abrir uma ocorrência segue as regras de sempre (pode_abrir);
//  • filtros: zona (Concelho / Território Oeste / Território Este), estado (chips com
//    contagens), "Só urgentes e altas", unidade, pesquisa e "Incluir encerradas (30 dias)".
//    No telemóvel, a unidade, as urgentes e as encerradas ficam atrás do botão "Filtros" e os
//    estados numa só linha, para o mapa aparecer logo no primeiro ecrã;
//  • popup: «Abrir ocorrência» (só com pode_abrir; senão "Tratada por <sigla>") e
//    «Como chegar» (percurso no Google Maps, num separador novo). Cabe sempre no mapa, mesmo
//    num telemóvel (largura máxima dos popups em estilos.css);
//  • camadas opcionais, desligadas ao abrir: Obras (ver_obras) e Avisos à população
//    (Proteção Civil — sempre «EXERCÍCIO»), por baixo das ocorrências.
// Os filtros ficam no endereço (#/mapa?estado=em_curso&urgentes=1&fechadas=1). A página
// atualiza-se sozinha (tempo real e a cada 60 s); se um pedido falhar, fica o que está no ecrã
// (e «Incluir encerradas» volta a dizer o que o mapa mostra). Sem internet não há mosaicos (o
// mapa avisa), mas os marcadores, os popups e a lista continuam a funcionar. O servidor manda no
// máximo 500 ocorrências (primeiro as abertas, as mais importantes): quando chega a esse limite,
// a lista avisa.
// API: GET /api/mapa[?fechadas=1] · GET /api/obras (camada Obras) · GET /api/pc/estado (camada Avisos)
// =====================================================================================
import { api } from '../api.js';
import { obterUtilizador } from '../sessao.js';
import { rotulo, cor, item, lista, nomeCurtoFreguesia } from '../constantes.js';
import {
  html, esc, el, icone, chipEstado, chipPrioridade, etiqueta, estadoVazio, esqueleto, erroCarregamento, toast,
  tempoRelativo, tempoNaFrase, formatarData, formatarDataHora, formatarHora, pluralizar, debounce, corTexto,
  nomeCurtoUnidade, aoSairDaPagina, aoAtualizar, intervaloPagina, criarMapa, marcadorMapa, ZONAS_CONCELHO,
  territorioDe, urlComoChegar,
} from '../ui.js';
import { recarregar } from '../router.js';
import { ESTADOS_ABERTOS, normalizar } from './ocorrencias-comum.js';
import { garantirEstilosObras, popupObra, estaAtrasada } from './obras-comum.js';
import { situacaoPorFreguesia, htmlPopupFreguesia } from './pc/mapa.js';
import { corNivel, tagExercicio } from './pc/comum.js';

// ---------- Folhas de estilos (carregadas uma única vez, como garantirEstilosObras) ----------
const promessasFolhas = new Map();

/** Junta <link rel="stylesheet"> ao <head> (só uma vez) e espera que carregue (no máximo 1,5 s). */
function garantirFolha(href, chave) {
  if (promessasFolhas.has(chave)) return promessasFolhas.get(chave);
  const promessa = new Promise((resolver) => {
    let link = document.querySelector(`link[data-css="${chave}"]`);
    if (link?.sheet) { resolver(); return; }
    if (!link) {
      link = el('link', { rel: 'stylesheet', href, 'data-css': chave });
      document.head.append(link);
    }
    // Mesmo que falhe (sem rede), a página aparece na mesma — só fica menos arrumada.
    const fim = () => resolver();
    link.addEventListener('load', fim, { once: true });
    link.addEventListener('error', fim, { once: true });
    setTimeout(fim, 1500);
  });
  promessasFolhas.set(chave, promessa);
  return promessa;
}

/** css/paginas/mapa.css — os estilos desta página */
const garantirEstilosMapa = () => garantirFolha('/css/paginas/mapa.css', 'mapa');
// O popup da camada "Avisos" vem de paginas/pc/mapa.js e usa os estilos da Sala de Operações
// (a mesma chave data-css que protecao-civil.js usa: a folha nunca é carregada duas vezes)
const garantirEstilosPc = () => garantirFolha('/css/paginas/protecao-civil.css', 'protecao-civil');

// ---------- Constantes ----------
const FILTROS_VAZIOS = { estado: '', urgentes: false, unidade: '', q: '', fechadas: false };
const ATUALIZAR_MS = 60000;              // atualização periódica (além do tempo real)
const LIMITE_API = 500;                  // o servidor manda no máximo 500 ocorrências (servidor/src/rotas/mapa.js)
const COR_URGENTE = '#dc2626';           // contorno das urgentes (a cor da prioridade "Urgente")
const COR_MINHA_TAREFA = '#0a2f52';      // anel à volta das minhas tarefas (azul-marinho do menu)
const RAIO = { urgente: 11, alta: 10 };  // raio dos marcadores em píxeis; as restantes têm 8
// Com o mapa afastado os círculos encolhem: no zoom 12 (uma zona) e abaixo (o concelho todo)
// as ocorrências da cidade ficavam umas por cima das outras
const escalaRaio = (zoom) => (zoom <= 11 ? 0.6 : zoom === 12 ? 0.75 : 1);
// Ao abrir, o popup afasta-se dos botões de zoom (canto superior esquerdo) e das margens
// (a largura máxima do popup, para caber num telemóvel, está em estilos.css)
const OPCOES_POPUP = { autoPanPaddingTopLeft: [12, 84], autoPanPaddingBottomRight: [12, 12] };

// Camadas opcionais: de onde vêm os dados e que folha de estilos usa o popup
const CAMADAS = {
  obras: { caminho: '/obras', campo: 'obras', estilos: garantirEstilosObras, erro: 'Não foi possível carregar as obras' },
  avisos: { caminho: '/pc/estado', campo: 'alertas_ativos', estilos: garantirEstilosPc, erro: 'Não foi possível carregar os avisos à população' },
};

// ---------- Estado da página ----------
let raiz = null;
let dados = null;             // { ambito, ocorrencias, sem_localizacao, unidades, limitado, fechadas } — GET /api/mapa
let assinatura = '';          // evita redesenhar quando a atualização automática não trouxe mudanças
let assinaturaUnidades = '';  // unidades do seletor (só se refaz o <select> quando mudam)
let filtros = { ...FILTROS_VAZIOS };
let pedido = 0;               // número do último pedido (ignora respostas antigas)
let mapa = null;              // mapa Leaflet (um por visita à página)
let vistaAjustada = false;    // a 1.ª vista já foi ajustada às ocorrências?
let marcadores = new Map();   // id da ocorrência → { marcador, anel, oc, chave }
let selecionada = null;       // id da ocorrência com o popup aberto
let camadas = {};             // { obras: {...}, avisos: {...} } — ver novasCamadas()

const permissoes = () => obterUtilizador()?.permissoes || {};
const estaFechada = (o) => !ESTADOS_ABERTOS.includes(o.estado);
const urgenteOuAlta = (o) => o.prioridade === 'urgente' || o.prioridade === 'alta';
const raioDe = (o) => (RAIO[o.prioridade] || 8) * escalaRaio(mapa?.getZoom() ?? 13);
const temCoordenadas = (x) => x?.latitude != null && x?.longitude != null;

function novasCamadas() {
  const p = permissoes();
  const nova = (disponivel) => ({ disponivel, ativa: false, ocupada: false, grupo: null, dados: null, assinatura: '' });
  return { obras: nova(Boolean(p.ver_obras)), avisos: nova(Boolean(p.protecao_civil)) };
}

// =====================================================================================
// Ciclo de vida da página
// =====================================================================================
export async function render(contentor, params = {}) {
  raiz = contentor;
  dados = null;
  assinatura = '';
  assinaturaUnidades = '';
  mapa = null;
  vistaAjustada = false;
  marcadores = new Map();
  selecionada = null;
  camadas = novasCamadas();
  lerFiltros(params.query || {});
  await garantirEstilosMapa();
  if (raiz !== contentor) return;

  contentor.innerHTML = html`
    <div class="pagina-mapa">
      <div class="cabecalho-pagina">
        <div>
          <h2 class="titulo-pagina">Mapa do concelho</h2>
          <p class="texto-suave mapa-ambito"></p>
          <p class="mapa-ambito-nota oculto"></p>
        </div>
        <div class="cabecalho-pagina-acoes">
          <span class="texto-suave texto-pequeno mapa-atualizado"></span>
          <button type="button" class="btn btn-secundario mapa-botao-atualizar" data-acao="atualizar" aria-label="Atualizar" title="Voltar a pedir as ocorrências ao servidor">${icone('atualizar', 16)}<span class="mapa-botao-atualizar-texto">Atualizar</span></button>
        </div>
      </div>
      <section class="cartao mapa-erro oculto"></section>
      <div class="mapa-conteudo">
        <div class="barra-filtros mapa-controlos">
          <label class="pesquisa">${icone('pesquisa', 16)}
            <input class="controlo" type="search" name="q" placeholder="Pesquisar n.º, assunto ou morada…" aria-label="Pesquisar ocorrências no mapa" autocomplete="off" value="${filtros.q}">
          </label>
          <button type="button" class="btn btn-secundario mapa-botao-filtros" data-acao="filtros" aria-label="Filtros" aria-expanded="false" aria-controls="mapa-filtros-mais">
            ${icone('filtro', 16)}Filtros<span class="contagem oculto"></span></button>
          <div class="mapa-filtros-mais" id="mapa-filtros-mais">
            <span class="mapa-filtro-unidade"></span>
            <button type="button" class="chip-filtro filtro-urgentes" data-acao="urgentes" style="--chip-cor:${COR_URGENTE}" aria-pressed="false">
              ${icone('raio', 14)}Só urgentes e altas<span class="contagem">0</span></button>
            <button type="button" class="chip-filtro" data-acao="fechadas" aria-pressed="false" title="Junta ao mapa as ocorrências encerradas ou arquivadas nos últimos 30 dias">
              ${icone('arquivo', 14)}Incluir encerradas (30 dias)</button>
          </div>
        </div>
        <div class="filtros-chips mapa-estados" role="group" aria-label="Filtrar por estado"></div>
        <div class="mapa-corpo">
          <section class="cartao mapa-cartao">
            <div class="cartao-cabecalho">
              <div><h3 class="cartao-titulo">${icone('mapa', 18)}Concelho do Montijo</h3>
                <p class="cartao-subtitulo">Concelho descontínuo: território Oeste (cidade) e território Este (Canha e Pegões).</p></div>
              <div class="segmentado segmentado-zonas" role="group" aria-label="Aproximar o mapa">
                <button type="button" data-zona="concelho" aria-pressed="true">Concelho</button>
                <button type="button" data-zona="oeste" aria-pressed="false" aria-label="Território Oeste"><span><span class="mapa-zona-prefixo">Território </span>Oeste</span><span class="contagem"></span></button>
                <button type="button" data-zona="este" aria-pressed="false" aria-label="Território Este"><span><span class="mapa-zona-prefixo">Território </span>Este</span><span class="contagem"></span></button>
              </div>
            </div>
            ${htmlCamadas()}
            <div class="mapa-concelho"></div>
            <div class="mapa-legenda"></div>
          </section>
          <section class="cartao mapa-lista-cartao">
            <div class="cartao-cabecalho">
              <div><h3 class="cartao-titulo">${icone('lista', 18)}<span class="mapa-lista-total" aria-live="polite">Ocorrências</span></h3>
                <p class="cartao-subtitulo">Urgentes e altas primeiro · escolha uma para a ver no mapa</p></div>
              <button type="button" class="link-botao oculto" data-acao="limpar">Limpar filtros</button>
            </div>
            <p class="mapa-limite oculto">${icone('info', 14)}<span>O mapa mostra no máximo ${LIMITE_API} ocorrências (primeiro as abertas: as urgentes, as altas e as atualizadas há menos tempo). Pode haver outras que não aparecem aqui.</span></p>
            <div class="mapa-lista">${esqueleto(6)}</div>
          </section>
        </div>
      </div>
    </div>`;

  ligarEventos();
  sincronizarControlos();
  desenharAmbito(permissoes().mapa_concelho ? 'concelho' : 'unidade');

  // Tempo real (os avisos que chegam juntos dão um só pedido) e atualização periódica.
  // aoAtualizar e intervaloPagina são removidos sozinhos quando se sai da página.
  aoAtualizar('ocorrencia', () => carregar({ silencioso: true }), 600);
  aoAtualizar('obra', () => { if (camadas.obras.ativa) carregarCamada('obras', { silencioso: true }); }, 600);
  aoAtualizar('alerta', () => { if (camadas.avisos.ativa) carregarCamada('avisos', { silencioso: true }); }, 600);
  intervaloPagina(() => atualizarTudo({ silencioso: true }), ATUALIZAR_MS);

  // O Leaflet carrega enquanto se pedem os dados; quem chegar depois desenha os marcadores
  await Promise.all([montarMapa(), carregar()]);
}

export function destruir() {
  raiz = null;
  dados = null;
  mapa = null;
  marcadores = new Map();
  selecionada = null;
}

/** O router chama isto quando só muda a query (ex.: «Limpar filtros» noutro separador do histórico) */
export function aoMudarParametros(params = {}) {
  if (!raiz) return;
  const fechadasAntes = filtros.fechadas;
  lerFiltros(params.query || {});
  sincronizarControlos();
  if (filtros.fechadas !== fechadasAntes) carregar();
  else desenharResultados();
}

// =====================================================================================
// Filtros ⇄ endereço
// =====================================================================================
function lerFiltros(query) {
  filtros = {
    ...FILTROS_VAZIOS,
    estado: item('estados_ocorrencia', query.estado) ? query.estado : '',
    urgentes: query.urgentes === '1' || query.urgentes === 'true',
    unidade: /^\d+$/.test(query.unidade || '') ? query.unidade : '',
    q: String(query.q || '').slice(0, 100),
    fechadas: query.fechadas === '1' || query.fechadas === 'true',
  };
  // pedir as encerradas/arquivadas pelo estado implica incluí-las no mapa
  if (['encerrada', 'arquivada'].includes(filtros.estado)) filtros.fechadas = true;
}

function hashAtual() {
  const p = new URLSearchParams();
  if (filtros.estado) p.set('estado', filtros.estado);
  if (filtros.urgentes) p.set('urgentes', '1');
  if (filtros.unidade) p.set('unidade', filtros.unidade);
  if (filtros.q.trim()) p.set('q', filtros.q.trim());
  if (filtros.fechadas) p.set('fechadas', '1');
  const qs = p.toString();
  return `#/mapa${qs ? `?${qs}` : ''}`;
}

// replaceState: os filtros não enchem o histórico do browser (Retroceder volta à página anterior)
function atualizarEndereco() {
  const hash = hashAtual();
  if (location.hash !== hash) history.replaceState(null, '', hash);
}

// "Incluir encerradas" não conta como filtro: muda o que se pede ao servidor
const temFiltros = () => Boolean(filtros.estado || filtros.urgentes || filtros.unidade || filtros.q.trim());

/** Ocorrências que passam nos filtros (as opções "ignorar" servem para as contagens dos chips) */
function filtrar({ ignorarEstado = false, ignorarUrgentes = false } = {}) {
  const q = normalizar(filtros.q.trim());
  return (dados?.ocorrencias || []).filter((o) => {
    if (filtros.unidade && String(o.unidade_atual_id) !== filtros.unidade) return false;
    if (!ignorarUrgentes && filtros.urgentes && !urgenteOuAlta(o)) return false;
    if (!ignorarEstado && filtros.estado && o.estado !== filtros.estado) return false;
    if (q && !normalizar([o.numero, o.assunto, o.morada, o.freguesia, nomeCurtoFreguesia(o.freguesia),
      o.categoria_nome, o.unidade_atual_sigla].join(' ')).includes(q)) return false;
    return true;
  });
}

// Abertas primeiro, pela ordem do servidor (urgentes, altas e as mais recentes); as
// encerradas/arquivadas ("Incluir encerradas") vão para o fim. O sort do JavaScript é estável.
const ordenar = (linhas) => [...linhas].sort((a, b) => Number(estaFechada(a)) - Number(estaFechada(b)));

// =====================================================================================
// Dados
// =====================================================================================
async function carregar({ silencioso = false } = {}) {
  if (!raiz) return;
  const contentor = raiz;
  const numero = ++pedido;
  const comFechadas = filtros.fechadas;        // o que se pediu (as respostas guardam-no em dados)
  const corpo = raiz.querySelector('.mapa-corpo');
  if (!silencioso && dados) corpo.classList.add('a-carregar');
  let resposta;
  try {
    resposta = await api(`/mapa${comFechadas ? '?fechadas=1' : ''}`);
  } catch (erro) {
    if (raiz !== contentor || numero !== pedido) return;
    corpo.classList.remove('a-carregar');
    // Falhou «Incluir encerradas» (ligar ou desligar): o botão e o endereço voltam a dizer o que
    // o mapa mostra — senão o botão ficava ligado com o mapa só com as abertas
    const repor = Boolean(dados) && dados.fechadas !== filtros.fechadas && erro?.estado !== 403;
    if (repor) {
      filtros.fechadas = dados.fechadas;
      if (!filtros.fechadas && ['encerrada', 'arquivada'].includes(filtros.estado)) filtros.estado = '';
      sincronizarControlos();
      desenharResultados();
    }
    if (silencioso && !repor) return;          // falha numa atualização automática: manter o que está
    if (dados && erro?.estado !== 403) {       // já havia ocorrências no ecrã: ficam, com um aviso
      toast({ tipo: 'erro', titulo: 'Não foi possível atualizar o mapa', mensagem: erro?.mensagem || 'Tente de novo dentro de momentos.' });
      return;
    }
    mostrarErro(erro);
    return;
  }
  if (raiz !== contentor || numero !== pedido) return;
  corpo.classList.remove('a-carregar');
  esconderErro();
  raiz.querySelector('.mapa-atualizado').textContent = `Atualizado às ${formatarHora(new Date())} · em tempo real`;
  const nova = JSON.stringify(resposta);
  if (silencioso && nova === assinatura) return;
  assinatura = nova;
  const recebidas = Array.isArray(resposta?.ocorrencias) ? resposta.ocorrencias : [];
  dados = {
    ambito: resposta?.ambito === 'concelho' ? 'concelho' : 'unidade',
    ocorrencias: recebidas.filter(temCoordenadas),
    sem_localizacao: Number(resposta?.sem_localizacao) || 0,
    unidades: Array.isArray(resposta?.unidades) ? resposta.unidades : [],
    limitado: recebidas.length >= LIMITE_API,      // chegou ao limite: pode haver mais ocorrências
    fechadas: comFechadas,                         // inclui as encerradas/arquivadas dos últimos 30 dias?
  };
  desenharAmbito(dados.ambito);
  desenharUnidades();
  desenharResultados();
}

/** Atualizar tudo o que está à vista: as ocorrências e as camadas ligadas */
function atualizarTudo({ silencioso = false } = {}) {
  return Promise.all([
    carregar({ silencioso }),
    ...Object.keys(CAMADAS).filter((n) => camadas[n]?.ativa).map((n) => carregarCamada(n, { silencioso: true })),
  ]);
}

function mostrarErro(erro) {
  const caixa = raiz.querySelector('.mapa-erro');
  raiz.querySelector('.mapa-conteudo').classList.add('oculto');
  caixa.classList.remove('oculto');
  if (erro?.estado === 403) {
    // sem acesso: o âmbito e o botão "Atualizar" deixam de fazer sentido
    raiz.querySelector('.mapa-ambito').textContent = '';
    raiz.querySelector('.mapa-ambito-nota').classList.add('oculto');
    raiz.querySelector('.cabecalho-pagina-acoes').classList.add('oculto');
    caixa.innerHTML = estadoVazio({
      icone: 'cadeado', titulo: 'Sem acesso ao mapa do concelho',
      texto: 'O mapa é das unidades que trabalham sobretudo na rua (fiscalização, obras, espaços públicos, SMAS…), das chefias que as gerem e da Proteção Civil.',
      acao: { texto: 'Voltar ao painel', href: '#/painel', icone: 'casa' },
    });
    return;
  }
  // "Tentar de novo" volta a abrir a página pelo router (limpa os ouvintes da tentativa anterior)
  erroCarregamento(caixa, erro, () => { if (raiz) recarregar(); });
}

function esconderErro() {
  const caixa = raiz.querySelector('.mapa-erro');
  if (caixa.classList.contains('oculto')) return;
  caixa.classList.add('oculto');
  caixa.innerHTML = '';
  raiz.querySelector('.mapa-conteudo').classList.remove('oculto');
  raiz.querySelector('.cabecalho-pagina-acoes').classList.remove('oculto');
  mapa?.invalidateSize();                       // o mapa esteve escondido: recalcular o tamanho
}

// =====================================================================================
// Cabeçalho (âmbito) e controlos
// =====================================================================================
function desenharAmbito(ambito) {
  const p = permissoes();
  const texto = raiz.querySelector('.mapa-ambito');
  const nota = raiz.querySelector('.mapa-ambito-nota');
  if (ambito === 'concelho') {
    texto.innerHTML = html`<span>Todas as ocorrências do concelho</span>${p.protecao_civil
      ? etiqueta('Proteção Civil', { icone: 'escudo-alerta', cor: '#e8590c' })
      : etiqueta('Visão global', { icone: 'globo', cor: '#0e4f86' })}`;
    // A 2.ª frase segue o que a pessoa pode abrir: com a visão global (Presidente, Vereadores)
    // abre qualquer ocorrência; os técnicos da Proteção Civil só as que tratam (pode_abrir).
    // Antes de os dados chegarem decide a permissão.
    const reservadas = dados ? dados.ocorrencias.some((o) => !o.pode_abrir) : !p.visao_global;
    nota.textContent = `Só dados operacionais (nada sobre os munícipes).${reservadas
      ? ' Abrir uma ocorrência continua reservado a quem a trata.'
      : p.visao_global ? ' Com a visão global pode abrir qualquer ocorrência.' : ''}`;
  } else {
    texto.innerHTML = html`<span>Ocorrências das suas unidades e as suas tarefas</span>`;
    nota.textContent = (obterUtilizador()?.unidades_geridas || []).length
      ? '' : 'Aparecem as ocorrências em que faz parte da equipa enviada ao local.';
  }
  nota.classList.toggle('oculto', !nota.textContent);
}

/**
 * Seletor de unidade: só quando o mapa tem ocorrências de mais do que uma unidade. O <select>
 * só é feito de novo quando a lista de unidades muda — as atualizações (tempo real, 60 s) não
 * lhe tiram o foco nem o fecham a quem o está a usar.
 */
function desenharUnidades() {
  const caixa = raiz.querySelector('.mapa-filtro-unidade');
  const unidades = dados?.unidades || [];
  if (filtros.unidade && !unidades.some((u) => String(u.id) === filtros.unidade)) filtros.unidade = '';
  const nova = unidades.length < 2 ? '' : JSON.stringify(unidades.map((u) => [u.id, u.sigla, u.nome]));
  if (nova !== assinaturaUnidades) {
    assinaturaUnidades = nova;
    const tinhaFoco = caixa.contains(document.activeElement);
    caixa.innerHTML = !nova ? '' : html`<select class="controlo" name="unidade" aria-label="Filtrar por unidade">
      <option value="">Todas as unidades</option>
      ${unidades.map((u) => html`<option value="${u.id}" title="${u.sigla} — ${u.nome}">${u.sigla} — ${nomeCurtoUnidade(u.nome, 34)}</option>`)}
    </select>`;
    // se mudou mesmo com o foco lá dentro, o foco passa para o seletor novo (ou para a pesquisa)
    if (tinhaFoco) (caixa.querySelector('select') || raiz.querySelector('input[name="q"]'))?.focus({ preventScroll: true });
  }
  const seletor = caixa.querySelector('select');
  if (seletor && seletor.value !== filtros.unidade) seletor.value = filtros.unidade;
}

function sincronizarControlos() {
  if (!raiz) return;
  const q = raiz.querySelector('input[name="q"]');
  if (q && q.value !== filtros.q) q.value = filtros.q;
  const unidade = raiz.querySelector('select[name="unidade"]');
  if (unidade) unidade.value = filtros.unidade;
  raiz.querySelector('[data-acao="urgentes"]').setAttribute('aria-pressed', String(filtros.urgentes));
  raiz.querySelector('[data-acao="fechadas"]').setAttribute('aria-pressed', String(filtros.fechadas));
  desenharBotaoFiltros();
}

// Botão "Filtros" (só no telemóvel): quantas opções escondidas atrás dele estão ligadas.
// O número à vista é só o número; os leitores de ecrã ouvem "Filtros, 1 ativo" (aria-label).
function desenharBotaoFiltros() {
  const n = [filtros.unidade, filtros.urgentes, filtros.fechadas].filter(Boolean).length;
  const botao = raiz.querySelector('[data-acao="filtros"]');
  const contagem = botao.querySelector('.contagem');
  contagem.textContent = n ? String(n) : '';
  contagem.classList.toggle('oculto', !n);
  botao.setAttribute('aria-label', n ? `Filtros, ${n} ${n === 1 ? 'ativo' : 'ativos'}` : 'Filtros');
}

function htmlCamadas() {
  const { obras, avisos } = camadas;
  if (!obras.disponivel && !avisos.disponivel) return '';
  return html`<div class="mapa-camadas" role="group" aria-label="Camadas do mapa">
    <span class="mapa-camadas-rotulo">Camadas</span>
    ${obras.disponivel ? html`<button type="button" class="chip-filtro mapa-camada" data-camada="obras" aria-pressed="false" style="--chip-cor:#c2410c" title="Mostrar as obras do concelho por baixo das ocorrências">
      ${icone('capacete', 14)}Obras<span class="contagem oculto"></span></button>` : ''}
    ${avisos.disponivel ? html`<button type="button" class="chip-filtro mapa-camada" data-camada="avisos" aria-pressed="false" style="--chip-cor:#e8590c" title="Mostrar as freguesias abrangidas por avisos à população em vigor">
      ${icone('megafone', 14)}Avisos à população${tagExercicio({ mini: true })}<span class="contagem oculto"></span></button>` : ''}
  </div>`;
}

// =====================================================================================
// Desenho: chips de estado, lista, marcadores e legenda
// =====================================================================================
function desenharResultados() {
  if (!raiz || !dados) return;
  atualizarEndereco();
  desenharEstados();
  desenharBotaoFiltros();
  const linhas = ordenar(filtrar());
  desenharLista(linhas);
  desenharMarcadores(linhas);
  desenharZonas(linhas);
  desenharLegenda(linhas);
}

/** Quantas das ocorrências filtradas há em cada território (nos botões «Território Oeste/Este»).
 *  À vista só o número; os leitores de ecrã ouvem "Território Oeste, 31 ocorrências" (aria-label,
 *  que também guarda o nome inteiro quando o telemóvel só mostra "Oeste"). */
function desenharZonas(linhas) {
  const n = { oeste: 0, este: 0 };
  for (const o of linhas) n[territorioDe(o.longitude)]++;
  for (const [zona, nome] of [['oeste', 'Território Oeste'], ['este', 'Território Este']]) {
    const botao = raiz.querySelector(`[data-zona="${zona}"]`);
    botao.querySelector('.contagem').textContent = String(n[zona]);
    botao.setAttribute('aria-label', `${nome}, ${pluralizar(n[zona], 'ocorrência', 'ocorrências')}`);
  }
}

function desenharEstados() {
  const base = filtrar({ ignorarEstado: true });
  const contagem = new Map();
  for (const o of base) contagem.set(o.estado, (contagem.get(o.estado) || 0) + 1);
  const focado = document.activeElement?.closest?.('.mapa-estados [data-estado]')?.dataset.estado;
  const botao = (valor, texto, n, corChip) => html`<button type="button" class="chip-filtro" data-estado="${valor}"
    aria-pressed="${filtros.estado === valor}" style="--chip-cor:${corChip}">${valor ? html`<span class="chip-ponto"></span>` : ''}${texto}<span class="contagem">${n}</span></button>`;
  const caixa = raiz.querySelector('.mapa-estados');
  caixa.innerHTML = html`${botao('', 'Todas', base.length, '#0e4f86')}${lista('estados_ocorrencia')
    .filter((e) => contagem.has(e.chave) || filtros.estado === e.chave)
    .map((e) => botao(e.chave, e.rotulo, contagem.get(e.chave) || 0, e.cor))}`;
  if (focado != null) caixa.querySelector(`[data-estado="${CSS.escape(focado)}"]`)?.focus();

  // contagem do "Só urgentes e altas" (respeita os outros filtros)
  const urgentes = filtrar({ ignorarUrgentes: true }).filter(urgenteOuAlta).length;
  raiz.querySelector('[data-acao="urgentes"] .contagem').textContent = String(urgentes);
}

// ---------- Lista ----------
function textoSemOcorrencias() {
  const fim = filtros.fechadas ? '' : ' Pode juntar as encerradas nos últimos 30 dias com «Incluir encerradas».';
  if (dados.ambito === 'concelho') return `Não há ocorrências abertas com localização no concelho.${fim}`;
  if ((obterUtilizador()?.unidades_geridas || []).length) {
    return `Não há ocorrências abertas com localização nas unidades que chefia, nem tarefas suas.${fim}`;
  }
  return `Não tem tarefas ativas com localização. Quando a chefia o(a) incluir numa equipa, a ocorrência aparece aqui.${fim}`;
}

function itemLista(o) {
  const local = [o.morada, nomeCurtoFreguesia(o.freguesia)].filter(Boolean).join(' · ');
  const classes = ['mapa-item', o.prioridade === 'urgente' ? 'urgente' : '', o.minha_tarefa ? 'minha' : '',
    estaFechada(o) ? 'fechada' : ''].filter(Boolean).join(' ');
  return html`<li><button type="button" class="${classes}" data-id="${o.id}" style="--item-cor:${cor('estados_ocorrencia', o.estado)}">
    <span class="mapa-item-marca" aria-hidden="true"></span>
    <span class="mapa-item-corpo">
      <span class="mapa-item-topo"><span class="numero-oc">${o.numero}</span>${urgenteOuAlta(o) ? chipPrioridade(o.prioridade, { pequeno: true }) : ''}${
        o.minha_tarefa ? html`<span class="mapa-item-minha">${icone('user-check', 12)}A minha tarefa</span>` : ''}</span>
      <span class="mapa-item-titulo">${o.assunto}</span>
      <span class="mapa-item-local">${local || 'Morada não indicada'}</span>
      <span class="mapa-item-rodape">${chipEstado('estados_ocorrencia', o.estado, { pequeno: true })}<span class="sigla-texto">${o.unidade_atual_sigla || ''}</span>
        <span class="mapa-item-quando">${tempoRelativo(estaFechada(o) && o.encerrada_em ? o.encerrada_em : o.atualizada_em)}</span></span>
    </span>
  </button></li>`;
}

function desenharLista(linhas) {
  const total = dados.ocorrencias.length;
  raiz.querySelector('.mapa-lista-total').textContent = !total ? 'Ocorrências'
    : linhas.length === total ? pluralizar(total, 'ocorrência', 'ocorrências')
      : `${linhas.length} de ${pluralizar(total, 'ocorrência', 'ocorrências')}`;
  raiz.querySelector('[data-acao="limpar"]').classList.toggle('oculto', !temFiltros());
  // no limite da API (500) a lista, a legenda e os chips contam só as que vieram
  raiz.querySelector('.mapa-limite').classList.toggle('oculto', !dados.limitado);

  const caixa = raiz.querySelector('.mapa-lista');
  if (!linhas.length) {
    caixa.innerHTML = total
      ? estadoVazio({ icone: 'filtro', compacto: true, titulo: 'Nenhuma ocorrência corresponde aos filtros', texto: 'Experimente outro estado ou outra unidade, desligue «Só urgentes e altas» ou limpe a pesquisa.' })
      : estadoVazio({ icone: 'mapa', compacto: true, titulo: 'Sem ocorrências no mapa', texto: textoSemOcorrencias() });
    return;
  }
  // a lista é desenhada de novo (filtros, tempo real): quem a percorre com o teclado não perde o lugar
  const focado = document.activeElement?.closest?.('.mapa-item')?.dataset.id;
  caixa.innerHTML = html`<ul class="mapa-itens">${linhas.map(itemLista)}</ul>`;
  if (focado) caixa.querySelector(`.mapa-item[data-id="${CSS.escape(focado)}"]`)?.focus({ preventScroll: true });
  if (selecionada != null) marcarSelecionada(selecionada, { rolar: false });
}

// ---------- Popup de uma ocorrência ----------
const categoriaDe = (o) => o.categoria_nome
  || (o.tipo_vistoria ? rotulo('tipos_vistoria', o.tipo_vistoria) : rotulo('tipos_ocorrencia', o.tipo));

/** "Equipa: 2 · 1 no local" (só contagens: o mapa nunca recebe os nomes de quem está na equipa) */
function resumoEquipa(equipa = {}) {
  const total = Number(equipa.total) || 0;
  if (!total) return 'Sem equipa enviada';
  const partes = [`Equipa: ${total}`];
  if (equipa.a_caminho) partes.push(`${equipa.a_caminho} a caminho`);
  if (equipa.no_local) partes.push(`${equipa.no_local} no local`);
  if (equipa.concluidos) partes.push(`${equipa.concluidos} ${Number(equipa.concluidos) === 1 ? 'concluiu' : 'concluíram'}`);
  if (equipa.notificados) partes.push(`${equipa.notificados} por iniciar`);
  return partes.join(' · ');
}

function popupOcorrencia(o) {
  const local = [o.morada, nomeCurtoFreguesia(o.freguesia)].filter(Boolean).join(' · ');
  const fechada = estaFechada(o);
  // «Encerrada há 3 dias» / «Atualizada em 05/10/2026» (tempoNaFrase junta o «em» às datas)
  const quando = fechada && o.encerrada_em
    ? { texto: `${o.estado === 'arquivada' ? 'Arquivada' : 'Encerrada'} ${tempoNaFrase(o.encerrada_em)}`, data: o.encerrada_em }
    : { texto: `Atualizada ${tempoNaFrase(o.atualizada_em)}`, data: o.atualizada_em };
  return html`<div class="popup-oc">
    <div class="popup-oc-topo"><span class="numero-oc">${o.numero}</span>${chipEstado('estados_ocorrencia', o.estado, { pequeno: true })}${
      urgenteOuAlta(o) ? chipPrioridade(o.prioridade, { pequeno: true }) : ''}</div>
    <strong class="popup-oc-titulo">${o.assunto}</strong>
    <span class="popup-oc-linha">${icone('pasta', 13)}<span>${categoriaDe(o)}</span></span>
    <span class="popup-oc-linha">${icone('mapa-pin', 13)}<span>${local || 'Morada não indicada'}</span></span>
    <span class="popup-oc-linha">${icone('edificio', 13)}<span><strong>${o.unidade_atual_sigla || '—'}</strong>${o.unidade_atual_nome ? ` · ${o.unidade_atual_nome}` : ''}</span></span>
    <span class="popup-oc-linha">${icone('users', 13)}<span>${resumoEquipa(o.equipa)}</span></span>
    ${o.minha_tarefa ? html`<span class="popup-oc-linha popup-oc-minha">${icone('user-check', 13)}<span>A minha parte:</span>${chipEstado('estados_equipa', o.minha_tarefa.estado, { pequeno: true })}</span>` : ''}
    ${o.estado === 'em_espera' && o.previsao_conclusao ? html`<span class="popup-oc-linha">${icone('ampulheta', 13)}<span>Previsão de conclusão: ${formatarData(o.previsao_conclusao)}</span></span>` : ''}
    ${o.data_agendada && !fechada ? html`<span class="popup-oc-linha">${icone('calendario', 13)}<span>${o.tipo_vistoria ? rotulo('tipos_vistoria', o.tipo_vistoria) : 'Vistoria'} a ${formatarDataHora(o.data_agendada)}</span></span>` : ''}
    <span class="popup-oc-quando" title="${formatarDataHora(quando.data)}">${quando.texto}</span>
    <div class="popup-oc-acoes">
      ${o.pode_abrir
        ? html`<a class="popup-oc-abrir" href="#/ocorrencias/${o.id}">Abrir ocorrência ${icone('seta-direita', 13)}</a>`
        : html`<span class="popup-oc-tratada" title="Ocorrência de outra unidade: no mapa só aparecem os dados operacionais.">${icone('cadeado', 12)}Tratada por ${o.unidade_atual_sigla || 'outra unidade'}</span>`}
      <a class="popup-oc-rota" href="${urlComoChegar(o.latitude, o.longitude)}" target="_blank" rel="noopener noreferrer">${icone('navegacao', 13)}Como chegar</a>
    </div>
  </div>`;
}

// ---------- Marcadores ----------
const tituloMarcador = (o) => `${o.numero} — ${o.assunto}`;

function estiloMarcador(o) {
  const urgente = o.prioridade === 'urgente';
  return {
    radius: raioDe(o),
    fillColor: cor('estados_ocorrencia', o.estado),
    fillOpacity: estaFechada(o) ? 0.6 : 0.95,
    color: urgente ? COR_URGENTE : '#ffffff',
    weight: urgente ? 3 : 2,
  };
}

// Anel à volta das minhas tarefas (desenhado por baixo do marcador; não apanha cliques)
const estiloAnel = (o) => ({ radius: raioDe(o) + 5, color: COR_MINHA_TAREFA, weight: 2.5, fill: false, interactive: false });

function criarMarcador(o) {
  const anel = o.minha_tarefa ? window.L.circleMarker([o.latitude, o.longitude], estiloAnel(o)).addTo(mapa) : null;
  const marcador = marcadorMapa(mapa, o.latitude, o.longitude, {
    cor: cor('estados_ocorrencia', o.estado), raio: raioDe(o), popup: popupOcorrencia(o), titulo: tituloMarcador(o),
    opcoesPopup: OPCOES_POPUP,
  });
  marcador.setStyle(estiloMarcador(o));
  // Fora da ordem do Tab: com o teclado escolhe-se na lista (botões a sério, que abrem este
  // popup); com centenas de marcadores, o Tab passava por todos antes de chegar à lista.
  // O nome (aria-label) vem de marcadorMapa.
  marcador.getElement()?.setAttribute('tabindex', '-1');
  marcador.on('popupopen', () => marcarSelecionada(o.id));
  marcador.on('popupclose', (ev) => desmarcarSelecionada(o.id, ev.popup));
  return { marcador, anel, oc: o, chave: JSON.stringify(o) };
}

// Atualiza um marcador que já existe (um popup aberto continua aberto, com o texto novo)
function atualizarMarcador(m, o) {
  const chave = JSON.stringify(o);
  if (m.chave === chave) return;
  m.chave = chave;
  m.oc = o;
  const posicao = [o.latitude, o.longitude];
  m.marcador.setLatLng(posicao).setStyle(estiloMarcador(o));
  // O texto novo substitui os links do popup: se o foco estava num deles (teclado), volta
  // para o link equivalente do popup novo, senão ia parar ao <body>
  const popup = m.marcador.getPopup();
  const focado = popup?.isOpen() ? popup.getElement()?.querySelector('.leaflet-popup-content')?.contains(document.activeElement) : false;
  const classeFocada = focado ? ['popup-oc-abrir', 'popup-oc-rota'].find((c) => document.activeElement.classList.contains(c)) : null;
  m.marcador.setPopupContent(String(popupOcorrencia(o)));
  if (focado) {
    const conteudo = popup.getElement()?.querySelector('.leaflet-popup-content');
    (conteudo?.querySelector(`.${classeFocada || 'popup-oc-rota'}`) || conteudo?.querySelector('a'))?.focus({ preventScroll: true });
  }
  m.marcador.setTooltipContent(esc(tituloMarcador(o)));
  m.marcador.getElement()?.setAttribute('aria-label', tituloMarcador(o));
  if (o.minha_tarefa && !m.anel) m.anel = window.L.circleMarker(posicao, estiloAnel(o)).addTo(mapa);
  else if (!o.minha_tarefa && m.anel) { m.anel.remove(); m.anel = null; }
  else m.anel?.setLatLng(posicao).setStyle(estiloAnel(o));
}

// Depois de cada zoom: o raio dos círculos (e dos anéis) segue escalaRaio
function redimensionarMarcadores() {
  for (const m of marcadores.values()) {
    m.marcador.setRadius(raioDe(m.oc));
    m.anel?.setRadius(raioDe(m.oc) + 5);
  }
}

function desenharMarcadores(linhas) {
  if (!mapa) return;
  const visiveis = new Set(linhas.map((o) => o.id));
  for (const [id, m] of marcadores) {
    if (visiveis.has(id)) continue;
    m.anel?.remove();
    m.marcador.remove();
    marcadores.delete(id);
  }
  for (const o of linhas) {
    const m = marcadores.get(o.id);
    if (m) atualizarMarcador(m, o);
    else marcadores.set(o.id, criarMarcador(o));
  }
  // Ordem de desenho: as mais importantes por cima (a lista vem da mais para a menos importante)
  for (const o of [...linhas].reverse()) {
    const m = marcadores.get(o.id);
    m.anel?.bringToFront();
    m.marcador.bringToFront();
  }
  // Primeira vez: aproximar o mapa das ocorrências (sem nenhuma, fica o concelho inteiro).
  // Depois, a vista é de quem usa o mapa — os filtros e as atualizações não a mudam.
  if (!vistaAjustada) {
    vistaAjustada = true;
    ajustarVistaInicial(linhas);
  }
  // Aviso por cima do mapa quando não há nada para mostrar
  const aviso = raiz.querySelector('.mapa-vazio-aviso');
  if (aviso) {
    aviso.textContent = dados.ocorrencias.length ? 'Nenhuma ocorrência corresponde aos filtros' : 'Sem ocorrências para mostrar no mapa';
    aviso.classList.toggle('oculto', linhas.length > 0);
  }
}

// ---------- Vista do mapa: a primeira e as zonas ----------
const posicoes = (linhas) => linhas.map((o) => [o.latitude, o.longitude]);

/**
 * 1.ª vista: aproximada às ocorrências. Se as houver nos dois territórios, abre no que tem mais
 * (normalmente o Oeste, a cidade): para mostrar os dois o mapa tinha de se afastar tanto que as
 * da cidade ficavam umas por cima das outras. O botão do outro território diz quantas lá estão.
 */
function ajustarVistaInicial(linhas) {
  if (!linhas.length) return;                            // sem nenhuma: fica o concelho inteiro
  const oeste = linhas.filter((o) => territorioDe(o.longitude) === 'oeste');
  const zona = oeste.length * 2 >= linhas.length ? 'oeste' : 'este';
  const alvo = zona === 'oeste' ? oeste : linhas.filter((o) => territorioDe(o.longitude) === 'este');
  mapa.fitBounds(window.L.latLngBounds(posicoes(alvo)), { padding: [40, 40], maxZoom: 16, animate: false });
  marcarZona(zona);
}

/** Botões das zonas: aproxima o mapa à zona — o retângulo dela e o que lá está desenhado (as
 *  ocorrências filtradas e, com as camadas ligadas, as obras e as freguesias com avisos), para
 *  nada ficar de fora mesmo que esteja para lá do retângulo (ex.: o centro de Pegões) */
function verZona(zona) {
  if (!mapa || !ZONAS_CONCELHO[zona]) return;
  const limites = window.L.latLngBounds(ZONAS_CONCELHO[zona]);
  const pontos = [...posicoes(filtrar()), ...pontosDasCamadas()];
  for (const p of pontos) if (zona === 'concelho' || territorioDe(p[1]) === zona) limites.extend(p);
  mapa.fitBounds(limites, { padding: [16, 16] });
  marcarZona(zona);
}

// Pontos das camadas ligadas: obras com localização e centros das freguesias com avisos
function pontosDasCamadas() {
  const pontos = [];
  if (camadas.obras.ativa) pontos.push(...posicoes((camadas.obras.dados || []).filter(temCoordenadas)));
  if (camadas.avisos.ativa) pontos.push(...freguesiasComAviso().map((s) => [s.freguesia.latitude, s.freguesia.longitude]));
  return pontos;
}

const marcarZona = (zona) => raiz.querySelectorAll('[data-zona]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.zona === zona)));

// ---------- Legenda ----------
function desenharLegenda(linhas) {
  const caixa = raiz.querySelector('.mapa-legenda');
  const contagem = new Map();
  for (const o of linhas) contagem.set(o.estado, (contagem.get(o.estado) || 0) + 1);
  const estados = lista('estados_ocorrencia').filter((e) => contagem.has(e.chave));
  const obras = camadas.obras.ativa && camadas.obras.dados ? camadas.obras.dados.filter(temCoordenadas).length : null;
  const avisos = camadas.avisos.ativa && camadas.avisos.dados ? freguesiasComAviso().length : null;
  const semLocal = dados?.sem_localizacao || 0;
  caixa.innerHTML = html`
    ${estados.map((e) => html`<span class="mapa-legenda-item"><span class="mapa-legenda-marca" style="background:${e.cor}"></span>${e.rotulo}<strong>${contagem.get(e.chave)}</strong></span>`)}
    ${linhas.some((o) => o.prioridade === 'urgente') ? html`<span class="mapa-legenda-item"><span class="mapa-legenda-marca urgente"></span>Contorno vermelho = urgente</span>` : ''}
    ${linhas.some((o) => o.minha_tarefa) ? html`<span class="mapa-legenda-item"><span class="mapa-legenda-marca minha"></span>Anel escuro = a minha tarefa</span>` : ''}
    ${obras != null ? html`<span class="mapa-legenda-item"><span class="mapa-legenda-marca obra"></span>${pluralizar(obras, 'obra', 'obras')} (cor do estado da obra)</span>` : ''}
    ${avisos != null ? html`<span class="mapa-legenda-item"><span class="mapa-legenda-marca aviso"></span>${avisos
      ? `Avisos à população: ${pluralizar(avisos, 'freguesia abrangida', 'freguesias abrangidas')}` : 'Sem avisos à população em vigor'}${tagExercicio({ mini: true })}</span>` : ''}
    ${semLocal ? html`<span class="mapa-legenda-item texto-suave" title="Ocorrências sem coordenadas: não aparecem no mapa nem na lista.">${icone('mapa-pin', 13)}${semLocal} sem localização</span>` : ''}`;
}

const desenharLegendaAtual = () => { if (raiz && dados) desenharLegenda(ordenar(filtrar())); };

// =====================================================================================
// Ocorrência escolhida (lista ⇄ popup)
// =====================================================================================
/** Centra o mapa na ocorrência e abre o popup. Com o teclado, o foco passa para o popup. */
function focarOcorrencia(id, { teclado = false } = {}) {
  const m = marcadores.get(id);
  if (!mapa || !m) return;
  // O popup só abre quando o mapa acaba de se mover: aberto a meio da animação, o Leaflet
  // não o consegue encaixar dentro do mapa (ficava cortado em cima). Antes, termina-se uma
  // deslocação que ainda esteja a decorrer (o "moveend" dela não é o desta).
  mapa.stop();
  mapa.once('moveend', () => {
    if (marcadores.get(id) !== m) return;          // entretanto a ocorrência saiu do mapa
    // Se o popup não cabe por cima do marcador, o Leaflet desloca o mapa ao abri-lo (autoPan,
    // ≈ 250 ms): só depois disso se sabe onde o popup fica no ecrã
    let deslocaMapa = false;
    const aoDeslocar = () => { deslocaMapa = true; };
    mapa.on('autopanstart', aoDeslocar);
    m.marcador.openPopup();
    mapa.off('autopanstart', aoDeslocar);
    const popup = () => m.marcador.getPopup()?.getElement();
    const verPopup = () => requestAnimationFrame(() => mostrarNoEcra(popup()));
    if (deslocaMapa) mapa.once('moveend', verPopup);
    else verPopup();
    // Teclado: o foco vai para o primeiro link do popup («Abrir ocorrência» ou «Como chegar»)
    if (teclado) requestAnimationFrame(() => popup()?.querySelector('.leaflet-popup-content a')?.focus({ preventScroll: true }));
  });
  mapa.setView(m.marcador.getLatLng(), Math.max(mapa.getZoom(), 15));
  // Em ecrãs estreitos a lista fica por baixo do mapa: subir até ao mapa se mal se vir
  const caixa = raiz.querySelector('.mapa-concelho');
  const r = caixa.getBoundingClientRect();
  const visivel = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
  if (visivel < r.height / 2) caixa.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/**
 * Rola a página só o necessário para o popup ficar todo à vista, por baixo da barra de topo.
 * O popup abre por cima do marcador, no centro do mapa: com metade do mapa fora do ecrã (lista
 * por baixo do mapa, num tablet) ficava escondido em cima. Se a página ainda estiver a rolar
 * (scrollIntoView acima), esta deslocação substitui-a e acaba com o popup à vista.
 */
function mostrarNoEcra(elemento) {
  const r = elemento?.getBoundingClientRect();
  if (!r?.height) return;
  const topo = (document.querySelector('.barra-topo')?.getBoundingClientRect().bottom || 0) + 12;
  const fundo = window.innerHeight - 12;
  let deslocar = 0;
  if (r.top < topo) deslocar = r.top - topo;                                  // escondido em cima
  else if (r.bottom > fundo) deslocar = Math.min(r.bottom - fundo, r.top - topo); // em baixo (sem tapar o topo)
  if (deslocar) window.scrollBy({ top: deslocar, behavior: 'smooth' });
}

function marcarSelecionada(id, { rolar = true } = {}) {
  selecionada = id;
  const caixa = raiz?.querySelector('.mapa-lista');
  if (!caixa) return;
  let escolhido = null;
  caixa.querySelectorAll('.mapa-item').forEach((b) => {
    const ativo = Number(b.dataset.id) === id;
    b.classList.toggle('ativo', ativo);
    if (ativo) { b.setAttribute('aria-current', 'true'); escolhido = b; } else b.removeAttribute('aria-current');
  });
  // Só a lista rola (nunca a página): mostrar o item escolhido se estiver fora de vista
  if (rolar && escolhido && caixa.scrollHeight > caixa.clientHeight) {
    const topo = escolhido.offsetTop;
    if (topo < caixa.scrollTop || topo + escolhido.offsetHeight > caixa.scrollTop + caixa.clientHeight) {
      caixa.scrollTo({ top: Math.max(0, topo - (caixa.clientHeight - escolhido.offsetHeight) / 2), behavior: 'smooth' });
    }
  }
}

function desmarcarSelecionada(id, popup) {
  if (selecionada !== id) return;
  selecionada = null;
  const botao = raiz?.querySelector(`.mapa-item[data-id="${id}"]`);
  if (!botao) return;
  botao.classList.remove('ativo');
  botao.removeAttribute('aria-current');
  // O popup fechou com o foco lá dentro (Esc): o foco volta ao item da lista. (O Leaflet ainda
  // deixa o popup na página uns instantes, a desaparecer — por isso se pergunta se o contém.)
  const foco = document.activeElement;
  if (!foco || foco === document.body || popup?.getElement()?.contains(foco)) botao.focus({ preventScroll: true });
}

// =====================================================================================
// Mapa (Leaflet) e camadas opcionais
// =====================================================================================
async function montarMapa() {
  const contentor = raiz;
  const caixa = raiz.querySelector('.mapa-concelho');
  let m;
  try {
    m = await criarMapa(caixa, { limites: ZONAS_CONCELHO.concelho });
  } catch {
    if (raiz !== contentor) return;
    caixa.classList.add('mapa');
    caixa.innerHTML = html`<div class="mapa-indisponivel mapa-falhou">${icone('wifi-off', 18)}Não foi possível carregar o mapa — a lista continua a funcionar.</div>`;
    return;
  }
  if (raiz !== contentor) { m.remove(); return; }
  mapa = m;
  // As camadas ficam POR BAIXO das ocorrências (painel próprio com z-index menor que o dos
  // marcadores circulares, 400); o SVG das ocorrências deixa passar os cliques (mapa.css)
  m.createPane('mapa-avisos').style.zIndex = '350';
  m.createPane('mapa-obras').style.zIndex = '380';
  for (const c of Object.values(camadas)) c.grupo = window.L.layerGroup().addTo(m);
  caixa.append(el('div', { class: 'mapa-vazio-aviso oculto', role: 'status' }));
  // A roda do rato só faz zoom depois de clicar no mapa (senão "prendia" o deslocamento da página)
  m.on('focus', () => m.scrollWheelZoom.enable());
  m.on('blur', () => m.scrollWheelZoom.disable());
  m.on('zoomend', redimensionarMarcadores);
  // Esc fecha o popup aberto — também quando o foco está num link dentro dele
  caixa.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') m.closePopup(); });
  if (dados) desenharResultados();
  for (const nome of Object.keys(camadas)) desenharCamada(nome);
}

async function alternarCamada(nome) {
  const c = camadas[nome];
  if (!c?.disponivel || c.ocupada) return;
  c.ativa = !c.ativa;
  desenharBotaoCamada(nome);
  if (!c.ativa) {
    c.grupo?.clearLayers();
    desenharLegendaAtual();
    return;
  }
  if (c.dados) desenharCamada(nome);           // já tinha os dados: mostrar logo e atualizar
  await carregarCamada(nome);
}

async function carregarCamada(nome, { silencioso = false } = {}) {
  const c = camadas[nome];
  const def = CAMADAS[nome];
  const contentor = raiz;
  if (!silencioso) { c.ocupada = true; desenharBotaoCamada(nome); }
  try {
    const [resposta] = await Promise.all([api(def.caminho), def.estilos()]);
    if (raiz !== contentor || !c.ativa) return;
    const valores = Array.isArray(resposta?.[def.campo]) ? resposta[def.campo] : [];
    const nova = JSON.stringify(valores);
    if (c.dados && nova === c.assinatura) return;
    c.assinatura = nova;
    c.dados = valores;
    desenharCamada(nome);
  } catch (erro) {
    if (raiz !== contentor || silencioso) return;
    c.ativa = false;
    c.grupo?.clearLayers();
    toast({ tipo: 'erro', titulo: def.erro, mensagem: erro?.mensagem || erro?.message || 'Tente de novo dentro de momentos.' });
  } finally {
    if (raiz === contentor) {
      if (!silencioso) c.ocupada = false;
      desenharBotaoCamada(nome);
      desenharLegendaAtual();
    }
  }
}

function desenharBotaoCamada(nome) {
  const c = camadas[nome];
  const botao = raiz?.querySelector(`[data-camada="${nome}"]`);
  if (!botao) return;
  botao.setAttribute('aria-pressed', String(c.ativa));
  botao.setAttribute('aria-busy', String(c.ocupada));
  const n = !c.ativa || !c.dados ? null : nome === 'obras' ? c.dados.filter(temCoordenadas).length : freguesiasComAviso().length;
  const contagem = botao.querySelector('.contagem');
  contagem.textContent = n == null ? '' : String(n);
  contagem.classList.toggle('oculto', n == null);
}

function desenharCamada(nome) {
  const c = camadas[nome];
  if (!mapa || !c?.grupo) return;
  c.grupo.clearLayers();
  if (!c.ativa || !c.dados) return;
  if (nome === 'obras') desenharObras(c);
  else desenharAvisos(c);
}

// Obras: quadrado com o capacete, na cor do estado da obra (contorno vermelho = atrasada).
// O popup e o link «Abrir obra» são os da página Obras do concelho (obras-comum.js).
function desenharObras(c) {
  const L = window.L;
  for (const o of c.dados) {
    if (!temCoordenadas(o)) continue;
    const corObra = cor('estados_obra', o.estado);
    const descricao = `${o.codigo} — ${o.designacao}`;
    const icon = L.divIcon({
      className: 'mapa-obra-marcador', iconSize: [24, 24], popupAnchor: [0, -10], tooltipAnchor: [10, 0],
      html: String(html`<span class="mapa-obra-icone${estaAtrasada(o) ? ' atrasada' : ''}" style="--obra-cor:${corObra};--obra-texto:${corTexto(corObra)}">${icone('capacete', 13)}<span class="sr-only">Obra ${descricao}</span></span>`),
    });
    L.marker([o.latitude, o.longitude], { pane: 'mapa-obras', icon, keyboard: true })
      .bindTooltip(esc(descricao))
      .bindPopup(String(popupObra(o)), OPCOES_POPUP)
      .addTo(c.grupo);
  }
}

/** Freguesias abrangidas por avisos à população em vigor (situacaoPorFreguesia de pc/mapa.js) */
const freguesiasComAviso = () => situacaoPorFreguesia(camadas.avisos.dados || []).filter((s) => s.nivel);

// Avisos à população: halo na cor do nível à volta do centro de cada freguesia abrangida e
// um megafone com o popup da Sala de Operações (lista dos avisos e a marca EXERCÍCIO).
function desenharAvisos(c) {
  const L = window.L;
  for (const s of freguesiasComAviso()) {
    const f = s.freguesia;
    const corAviso = corNivel(s.nivel);
    const descricao = `Aviso ${s.nivel} — ${f.nome_curto || f.nome}${s.avisos.length > 1 ? ` (${s.avisos.length} avisos)` : ''} · EXERCÍCIO`;
    L.circleMarker([f.latitude, f.longitude], {
      pane: 'mapa-avisos', radius: 30, stroke: false, fillColor: corAviso, fillOpacity: 0.22, interactive: false,
    }).addTo(c.grupo);
    const icon = L.divIcon({
      className: 'mapa-aviso-marcador', iconSize: [28, 28], popupAnchor: [0, -12], tooltipAnchor: [12, 0],
      html: String(html`<span class="mapa-aviso-icone" style="--nivel-cor:${corAviso};--nivel-texto:${corTexto(corAviso)}">${icone('megafone', 14)}<span class="sr-only">${descricao}</span></span>`),
    });
    L.marker([f.latitude, f.longitude], { pane: 'mapa-avisos', icon, keyboard: true })
      .bindTooltip(esc(descricao))
      .bindPopup(String(htmlPopupFreguesia(s)), OPCOES_POPUP)
      .addTo(c.grupo);
  }
}

// =====================================================================================
// Eventos
// =====================================================================================
function ligarEventos() {
  const pesquisa = raiz.querySelector('input[name="q"]');
  const pesquisar = debounce(() => desenharResultados(), 200);
  pesquisa.addEventListener('input', () => { filtros.q = pesquisa.value; pesquisar(); });
  pesquisa.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && pesquisa.value) { pesquisa.value = ''; filtros.q = ''; pesquisar(); }
  });
  aoSairDaPagina(() => pesquisar.cancelar());

  raiz.addEventListener('change', (ev) => {
    if (!ev.target.matches('select[name="unidade"]')) return;
    filtros.unidade = ev.target.value;
    desenharResultados();
  });

  raiz.addEventListener('click', (ev) => {
    const alvo = ev.target.closest('button');
    // !raiz: o mesmo clique já saiu da página (ex.: "Tentar de novo" volta a abri-la pelo router)
    if (!raiz || !alvo || !raiz.contains(alvo)) return;
    if (alvo.dataset.estado !== undefined) {
      // um estado de cada vez; clicar no que está escolhido volta a "Todas"
      filtros.estado = filtros.estado === alvo.dataset.estado ? '' : alvo.dataset.estado;
      desenharResultados();
    } else if (alvo.dataset.id) {
      // ev.detail === 0 → o botão foi ativado com o teclado (Enter / Espaço)
      focarOcorrencia(Number(alvo.dataset.id), { teclado: ev.detail === 0 });
    } else if (alvo.dataset.zona) {
      verZona(alvo.dataset.zona);
    } else if (alvo.dataset.camada) {
      alternarCamada(alvo.dataset.camada);
    } else if (alvo.dataset.acao === 'urgentes') {
      filtros.urgentes = !filtros.urgentes;
      sincronizarControlos();
      desenharResultados();
    } else if (alvo.dataset.acao === 'fechadas') {
      filtros.fechadas = !filtros.fechadas;
      if (!filtros.fechadas && ['encerrada', 'arquivada'].includes(filtros.estado)) filtros.estado = '';
      sincronizarControlos();
      atualizarEndereco();
      carregar();
    } else if (alvo.dataset.acao === 'limpar') {
      filtros = { ...FILTROS_VAZIOS, fechadas: filtros.fechadas };
      sincronizarControlos();
      desenharResultados();
      // o botão escondeu-se: o foco passa para o chip "Todas" (o filtro que ficou escolhido);
      // a página só rola até lá quando se usou o teclado (ev.detail === 0)
      raiz.querySelector('.mapa-estados [data-estado=""]')?.focus({ preventScroll: ev.detail !== 0 });
    } else if (alvo.dataset.acao === 'filtros') {
      // telemóvel: mostra/esconde a unidade, as urgentes e as encerradas
      const abrir = alvo.getAttribute('aria-expanded') !== 'true';
      alvo.setAttribute('aria-expanded', String(abrir));
      raiz.querySelector('.mapa-controlos').classList.toggle('filtros-abertos', abrir);
    } else if (alvo.dataset.acao === 'atualizar') {
      // aria-disabled e não disabled: um botão desativado perde o foco (ia para o <body>)
      if (alvo.getAttribute('aria-disabled') === 'true') return;
      alvo.classList.add('a-carregar');
      alvo.setAttribute('aria-disabled', 'true');
      atualizarTudo().finally(() => { alvo.classList.remove('a-carregar'); alvo.removeAttribute('aria-disabled'); });
    }
  });
}
