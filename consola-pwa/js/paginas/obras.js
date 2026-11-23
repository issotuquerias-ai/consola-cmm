// =====================================================================================
// paginas/obras.js — Obras do concelho (#/obras)
// -------------------------------------------------------------------------------------
// Para as unidades de obras, urbanismo/loteamentos e engenharia (permissão ver_obras):
//  • indicadores: em execução, a aguardar vistoria, atrasadas, concluídas no ano, valor em execução;
//  • filtros rápidos por GRUPO de estados (com contagens), tipo, freguesia, pesquisa e "só atrasadas";
//  • vista Lista (tabela) ou Mapa (Leaflet, concelho descontínuo: zona Oeste + zona Este);
//  • botão "Nova obra" para quem pode gerir obras (gerir_obras).
// Os filtros ficam no endereço (#/obras?grupo=vistoria&tipo=empreitada&vista=mapa), por isso
// os links do painel abrem a lista já filtrada (concluidas_em=2026 → concluídas nesse ano, como o indicador). A lista completa vem de GET /api/obras e é
// filtrada no browser (são poucas dezenas de obras) — as contagens atualizam-se ao instante.
// Atualiza-se sozinha quando o servidor avisa que uma obra (ou uma vistoria) mudou.
// =====================================================================================
import { api } from '../api.js';
import { obterUtilizador, temPermissao } from '../sessao.js';
import { rotulo, cor, item, lista } from '../constantes.js';
import {
  html, icone, cartaoKpi, tabela, barraProgresso, estadoVazio, esqueleto, erroCarregamento, formatarData,
  formatarMoeda, formatarNumero, toast, aoAtualizar, criarMapa, marcadorMapa, LIMITES_CONCELHO, ZONAS_CONCELHO, debounce,
  formularioModal, pluralizar, nomeCurtoUnidade,
} from '../ui.js';
import { recarregar } from '../router.js';
import {
  garantirEstilosObras, COR_GRUPO, chipObra, etiquetaTipo, estaAtrasada, diasDeAtraso, corProgresso,
  freguesiaCurta, nomeCurto, normalizar, opcoesTecnico, opcoesFreguesias, popupObra,
} from './obras-comum.js';

// ---------- Estado da página ----------
let raiz = null;
let obras = [];                 // todas as obras visíveis para o utilizador
let assinatura = '';            // evita redesenhar quando a atualização não trouxe mudanças
let filtros = {};
let vista = 'lista';
let mapa = null;
let marcadores = [];

const FILTROS_VAZIOS = { grupo: '', estado: '', ano: '', tipo: '', freguesia: '', q: '', atrasadas: false };

// Ordem "de atenção" por omissão: o que precisa de ação aparece primeiro
const PRIORIDADE_ESTADO = {
  aguarda_vistoria: 0, embargada: 1, suspensa: 2, em_curso: 3, licenciada: 4, em_contratacao: 5,
  em_apreciacao: 5, em_projeto: 6, rececao_provisoria: 7, concluida: 8, arquivada: 9,
};

const grupoDe = (estado) => item('estados_obra', estado)?.grupo || '';

// Atalhos do mapa (Concelho / Zona Oeste / Zona Este): ZONAS_CONCELHO em ui.js, partilhado
// com o «Mapa do concelho»
const ZONAS = ZONAS_CONCELHO;

// =====================================================================================
// Ciclo de vida da página
// =====================================================================================
export async function render(contentor, params = {}) {
  raiz = contentor;
  obras = [];
  assinatura = '';
  mapa = null;
  marcadores = [];
  lerFiltros(params.query || {});
  await garantirEstilosObras();
  if (raiz !== contentor) return;

  const podeGerir = temPermissao('gerir_obras');
  contentor.innerHTML = html`
    <div class="pagina-obras">
      <div class="cabecalho-pagina">
        <div>
          <h2 class="titulo-pagina">Obras do concelho</h2>
          <p class="texto-suave">Empreitadas municipais, obras particulares, loteamentos e redes dos SMAS — em execução, a aguardar vistoria, concluídas…</p>
        </div>
        <div class="cabecalho-pagina-acoes">
          ${podeGerir ? html`<button type="button" class="btn btn-primario" data-acao="nova-obra">${icone('plus', 16)}Nova obra</button>` : ''}
        </div>
      </div>
      <div class="kpis obras-kpis">${esqueleto(2)}</div>
      <div class="barra-filtros obras-controlos">
        <label class="pesquisa">${icone('pesquisa', 16)}
          <input class="controlo" type="search" name="q" placeholder="Pesquisar obra, código, entidade, morada…" aria-label="Pesquisar obras" value="${filtros.q}">
        </label>
        <select class="controlo" name="tipo" aria-label="Tipo de obra">
          <option value="">Todos os tipos</option>
          ${lista('tipos_obra').map((t) => html`<option value="${t.chave}">${t.rotulo}</option>`)}
        </select>
        <select class="controlo" name="freguesia" aria-label="Freguesia">
          <option value="">Todas as freguesias</option>
          ${opcoesFreguesias().map((f) => html`<option value="${f.rotulo}">${f.rotulo}</option>`)}
        </select>
        <button type="button" class="chip-filtro filtro-atrasadas" data-acao="atrasadas" style="--chip-cor:#dc2626" aria-pressed="false">
          ${icone('alerta-triangulo', 14)}Só atrasadas<span class="contagem">0</span>
        </button>
        <span class="espacador"></span>
        <div class="segmentado" role="group" aria-label="Forma de ver as obras">
          <button type="button" data-vista="lista" aria-pressed="true">${icone('lista', 16)}Lista</button>
          <button type="button" data-vista="mapa" aria-pressed="false">${icone('mapa', 16)}Mapa</button>
        </div>
      </div>
      <div class="filtros-chips obras-grupos" role="group" aria-label="Filtrar por situação"></div>
      <section class="cartao obras-lista">
        <div class="cartao-cabecalho">
          <div><h3 class="cartao-titulo">${icone('capacete', 18)}<span class="obras-total">Obras</span></h3>
            <p class="cartao-subtitulo obras-resumo-filtros">A carregar…</p></div>
          <button type="button" class="link-botao oculto" data-acao="limpar">Limpar filtros</button>
        </div>
        <div class="cartao-tabela obras-tabela">${esqueleto(6)}</div>
      </section>
      <section class="cartao obras-mapa-cartao oculto">
        <div class="cartao-cabecalho">
          <div><h3 class="cartao-titulo">${icone('mapa', 18)}<span class="obras-total-mapa">Mapa das obras</span></h3>
            <p class="cartao-subtitulo">O concelho do Montijo é descontínuo: zona Oeste (cidade, Afonsoeiro, Atalaia, Sarilhos Grandes) e zona Este (Canha, Pegões).</p></div>
          <div class="linha">
            <button type="button" class="link-botao oculto" data-acao="limpar">Limpar filtros</button>
            <div class="segmentado segmentado-zonas" role="group" aria-label="Aproximar o mapa">
              <button type="button" data-zona="concelho" aria-pressed="true">Concelho</button>
              <button type="button" data-zona="oeste" aria-pressed="false">Zona Oeste</button>
              <button type="button" data-zona="este" aria-pressed="false">Zona Este</button>
            </div>
          </div>
        </div>
        <div class="obras-mapa mapa grande"></div>
        <div class="legenda-mapa"></div>
      </section>
    </div>`;

  ligarEventos();
  sincronizarControlos();
  await carregar();
  // Atualização em tempo real: obras e vistorias (uma vistoria concluída muda a obra)
  aoAtualizar(['obra', 'ocorrencia'], () => carregar({ silencioso: true }));
}

export function destruir() {
  raiz = null;
  mapa = null;
  marcadores = [];
}

/** O router chama isto quando só muda a query (ex.: clique num indicador do painel) */
export function aoMudarParametros(params = {}) {
  if (!raiz) return;
  lerFiltros(params.query || {});
  sincronizarControlos();
  desenharResultados();
}

// =====================================================================================
// Filtros ⇄ endereço
// =====================================================================================
function lerFiltros(query) {
  const grupos = lista('grupos_obra').map((g) => g.chave);
  filtros = {
    ...FILTROS_VAZIOS,
    grupo: grupos.includes(query.grupo) ? query.grupo : '',
    estado: item('estados_obra', query.estado) ? query.estado : '',
    ano: /^\d{4}$/.test(query.concluidas_em || '') ? query.concluidas_em : '',
    tipo: item('tipos_obra', query.tipo) ? query.tipo : '',
    freguesia: query.freguesia ? freguesiaCurta(query.freguesia) : '',
    q: query.q || '',
    atrasadas: query.atrasadas === '1' || query.atrasadas === 'true',
  };
  vista = query.vista === 'mapa' ? 'mapa' : 'lista';
}

function hashAtual() {
  const p = new URLSearchParams();
  if (filtros.grupo) p.set('grupo', filtros.grupo);
  if (filtros.estado) p.set('estado', filtros.estado);
  if (filtros.ano) p.set('concluidas_em', filtros.ano);
  if (filtros.tipo) p.set('tipo', filtros.tipo);
  if (filtros.freguesia) p.set('freguesia', filtros.freguesia);
  if (filtros.q) p.set('q', filtros.q);
  if (filtros.atrasadas) p.set('atrasadas', '1');
  if (vista === 'mapa') p.set('vista', 'mapa');
  const qs = p.toString();
  return `#/obras${qs ? `?${qs}` : ''}`;
}

// replaceState: os filtros não enchem o histórico do browser (Retroceder volta à página anterior)
function atualizarEndereco() {
  const hash = hashAtual();
  if (location.hash !== hash) history.replaceState(null, '', hash);
  try { sessionStorage.setItem('cmm.obras.lista', hash); } catch { /* ignorar */ }
}

function temFiltros() {
  return Boolean(filtros.grupo || filtros.estado || filtros.ano || filtros.tipo || filtros.freguesia || filtros.q || filtros.atrasadas);
}

function filtrar({ ignorarGrupo = false, ignorarAtrasadas = false } = {}) {
  const q = normalizar(filtros.q.trim());
  return obras.filter((o) => {
    if (filtros.tipo && o.tipo !== filtros.tipo) return false;
    if (filtros.freguesia && freguesiaCurta(o.freguesia) !== filtros.freguesia) return false;
    if (!ignorarAtrasadas && filtros.atrasadas && !estaAtrasada(o)) return false;
    if (q && !normalizar([o.codigo, o.designacao, o.entidade, o.morada, o.tecnico_nome, o.freguesia, o.unidade_sigla].join(' ')).includes(q)) return false;
    if (!ignorarGrupo) {
      if (filtros.estado && o.estado !== filtros.estado) return false;
      if (filtros.grupo && grupoDe(o.estado) !== filtros.grupo) return false;
      if (filtros.ano && !concluidaNoAno(o, filtros.ano)) return false;
    }
    return true;
  });
}

// Concluída (receção definitiva / utilização) num dado ano — a mesma regra do indicador
function concluidaNoAno(o, ano) {
  return o.estado === 'concluida' && String(o.data_conclusao || '').startsWith(String(ano));
}

// =====================================================================================
// Dados
// =====================================================================================
async function carregar({ silencioso = false } = {}) {
  const contentor = raiz;
  let resposta;
  try {
    resposta = await api('/obras');
  } catch (erro) {
    if (raiz !== contentor) return;
    if (silencioso) return;                      // falha numa atualização automática: manter o que está
    mostrarErro(erro);
    return;
  }
  if (raiz !== contentor) return;                // o utilizador entretanto saiu da página
  const novas = Array.isArray(resposta?.obras) ? resposta.obras : [];
  const nova = JSON.stringify(novas);
  if (silencioso && nova === assinatura) return;
  assinatura = nova;
  obras = novas;
  raiz.querySelector('.obras-controlos')?.classList.remove('oculto');
  desenharKpis();
  desenharResultados();
}

function mostrarErro(erro) {
  raiz.querySelector('.obras-kpis').innerHTML = '';
  raiz.querySelector('.obras-controlos').classList.add('oculto');
  raiz.querySelector('.obras-grupos').innerHTML = '';
  raiz.querySelector('.obras-mapa-cartao').classList.add('oculto');
  const cartao = raiz.querySelector('.obras-lista');
  cartao.classList.remove('oculto');
  cartao.innerHTML = '';
  if (erro?.estado === 403) {
    cartao.innerHTML = estadoVazio({
      icone: 'cadeado', titulo: 'Sem acesso às obras do concelho',
      texto: 'O seu perfil não tem acesso a este módulo: só as unidades de obras, urbanismo/loteamentos e engenharia (e os SMAS) consultam as obras do concelho.',
      acao: { texto: 'Voltar ao painel', href: '#/painel', icone: 'casa' },
    });
    return;
  }
  // "Tentar de novo" volta a abrir a página pelo router (limpa os ouvintes e o aoAtualizar da
  // tentativa anterior — chamar render() outra vez no mesmo contentor duplicava-os)
  erroCarregamento(cartao, erro, () => { if (raiz) recarregar(); });
}

// =====================================================================================
// Indicadores
// =====================================================================================
function valorCompacto(v) {
  if (v >= 1e6) return `${formatarNumero(v / 1e6, 1)} M€`;
  if (v >= 1e4) return `${formatarNumero(v / 1e3, 0)} mil €`;
  return formatarMoeda(v, { casas: 0 });
}

function desenharKpis() {
  const ano = new Date().getFullYear();
  const emCurso = obras.filter((o) => o.estado === 'em_curso');
  const paradas = obras.filter((o) => grupoDe(o.estado) === 'parada').length;
  const aguarda = obras.filter((o) => o.estado === 'aguarda_vistoria').length;
  const vistoriasAgendadas = obras.reduce((s, o) => s + (Number(o.vistorias_pendentes) || 0), 0);
  const atrasadas = obras.filter(estaAtrasada).length;
  const concluidasAno = obras.filter((o) => concluidaNoAno(o, ano)).length;
  const emGarantia = obras.filter((o) => o.estado === 'rececao_provisoria').length;
  const valor = emCurso.reduce((s, o) => s + (Number(o.valor) || 0), 0);

  raiz.querySelector('.obras-kpis').innerHTML = html`${[
    cartaoKpi({ icone: 'capacete', rotulo: 'Em execução', valor: emCurso.length, cor: '#2563eb', href: '#/obras?grupo=em_curso',
      detalhe: paradas ? `+ ${pluralizar(paradas, 'parada', 'paradas')}` : 'Nenhuma obra parada' }),
    cartaoKpi({ icone: 'prancheta-check', rotulo: 'A aguardar vistoria', valor: aguarda, cor: '#ea580c', href: '#/obras?grupo=vistoria', destaque: true,
      detalhe: vistoriasAgendadas ? `${pluralizar(vistoriasAgendadas, 'vistoria agendada', 'vistorias agendadas')}` : 'Sem vistorias agendadas' }),
    cartaoKpi({ icone: 'alerta-triangulo', rotulo: 'Atrasadas', valor: atrasadas, cor: '#dc2626', href: '#/obras?atrasadas=1', destaque: true,
      detalhe: 'Fim previsto ultrapassado' }),
    cartaoKpi({ icone: 'check-circle', rotulo: `Concluídas em ${ano}`, valor: concluidasAno, cor: '#16a34a', href: `#/obras?concluidas_em=${ano}`,
      detalhe: emGarantia ? `+ ${emGarantia} em garantia` : 'Receção definitiva / utilização' }),
    cartaoKpi({ icone: 'euro', rotulo: 'Valor em execução', valor: valorCompacto(valor), cor: '#0f8b8d',
      detalhe: `${formatarMoeda(valor, { casas: 0 })} · sem IVA` }),
  ]}`;
}

// =====================================================================================
// Filtros (chips por grupo com contagens) e resultados
// =====================================================================================
function sincronizarControlos() {
  if (!raiz) return;
  const q = raiz.querySelector('input[name="q"]');
  if (q && q.value !== filtros.q) q.value = filtros.q;
  raiz.querySelector('select[name="tipo"]').value = filtros.tipo;
  raiz.querySelector('select[name="freguesia"]').value = filtros.freguesia;
  raiz.querySelector('.filtro-atrasadas').setAttribute('aria-pressed', String(filtros.atrasadas));
  raiz.querySelectorAll('.segmentado [data-vista]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.vista === vista)));
  raiz.querySelector('.obras-lista').classList.toggle('oculto', vista !== 'lista');
  raiz.querySelector('.obras-mapa-cartao').classList.toggle('oculto', vista !== 'mapa');
}

function desenharGrupos() {
  const base = filtrar({ ignorarGrupo: true });
  const contar = (g) => base.filter((o) => grupoDe(o.estado) === g).length;
  const focado = document.activeElement?.closest?.('.obras-grupos [data-grupo]')?.dataset.grupo;
  const chips = [
    html`<button type="button" class="chip-filtro" data-grupo="" aria-pressed="${String(!filtros.grupo && !filtros.estado && !filtros.ano)}">Todas<span class="contagem">${base.length}</span></button>`,
    ...lista('grupos_obra').map((g) => html`<button type="button" class="chip-filtro" data-grupo="${g.chave}" style="--chip-cor:${COR_GRUPO[g.chave] || '#0e4f86'}" aria-pressed="${String(filtros.grupo === g.chave)}">
      <span class="chip-ponto" style="background:${COR_GRUPO[g.chave] || '#0e4f86'}"></span>${g.rotulo}<span class="contagem">${contar(g.chave)}</span></button>`),
  ];
  if (filtros.ano) {
    chips.push(html`<button type="button" class="chip-filtro" data-acao="tirar-ano" style="--chip-cor:${COR_GRUPO.concluida || '#16a34a'}" aria-pressed="true" title="Tirar este filtro">
      Concluídas em ${filtros.ano}${icone('x', 14)}</button>`);
  }
  if (filtros.estado) {
    chips.push(html`<button type="button" class="chip-filtro" data-acao="tirar-estado" style="--chip-cor:${cor('estados_obra', filtros.estado)}" aria-pressed="true" title="Tirar este filtro">
      Estado: ${rotulo('estados_obra', filtros.estado)}${icone('x', 14)}</button>`);
  }
  const caixa = raiz.querySelector('.obras-grupos');
  caixa.innerHTML = html`${chips}`;
  if (focado != null) caixa.querySelector(`[data-grupo="${CSS.escape(focado)}"]`)?.focus();

  // contagem do "Só atrasadas" (respeita os outros filtros)
  const atrasadas = filtrar({ ignorarAtrasadas: true }).filter(estaAtrasada).length;
  raiz.querySelector('.filtro-atrasadas .contagem').textContent = String(atrasadas);
}

function desenharResultados() {
  if (!raiz) return;
  atualizarEndereco();
  desenharGrupos();
  const linhas = ordenarPorAtencao(filtrar());
  const n = linhas.length;
  const totalTexto = obras.length ? `${pluralizar(n, 'obra', 'obras')}${temFiltros() ? ` de ${obras.length}` : ''}` : 'Obras';
  raiz.querySelector('.obras-total').textContent = totalTexto;
  raiz.querySelector('.obras-total-mapa').textContent = `Mapa — ${totalTexto}`;
  raiz.querySelector('.obras-resumo-filtros').textContent = descreverFiltros();
  raiz.querySelectorAll('[data-acao="limpar"]').forEach((b) => b.classList.toggle('oculto', !temFiltros()));

  desenharTabela(linhas);
  if (vista === 'mapa') mostrarMapa(linhas);
}

function descreverFiltros() {
  const partes = [];
  if (filtros.grupo) partes.push(rotulo('grupos_obra', filtros.grupo));
  if (filtros.estado) partes.push(rotulo('estados_obra', filtros.estado));
  if (filtros.ano) partes.push(`concluídas em ${filtros.ano}`);
  if (filtros.tipo) partes.push(rotulo('tipos_obra', filtros.tipo));
  if (filtros.freguesia) partes.push(filtros.freguesia);
  if (filtros.atrasadas) partes.push('só atrasadas');
  if (filtros.q) partes.push(`“${filtros.q}”`);
  return partes.length
    ? `Filtro: ${partes.join(' · ')}`
    : 'Primeiro as que precisam de atenção: a aguardar vistoria, paradas e em execução. Clique numa coluna para ordenar.';
}

function ordenarPorAtencao(linhas) {
  return [...linhas].sort((a, b) =>
    (PRIORIDADE_ESTADO[a.estado] ?? 5) - (PRIORIDADE_ESTADO[b.estado] ?? 5)
    || Number(estaAtrasada(b)) - Number(estaAtrasada(a))
    || String(a.data_fim_prevista || '9999').localeCompare(String(b.data_fim_prevista || '9999'))
    || String(a.codigo).localeCompare(String(b.codigo), 'pt', { numeric: true }));
}

// ---------- Tabela ----------
function celulaFim(o) {
  if (o.estado === 'concluida' && o.data_conclusao) {
    return html`<div class="celula-principal"><span>${formatarData(o.data_conclusao)}</span><span class="celula-sub">concluída</span></div>`;
  }
  if (!o.data_fim_prevista) return html`<span class="texto-fraco">—</span>`;
  if (estaAtrasada(o)) {
    const d = diasDeAtraso(o);
    return html`<div class="celula-principal"><span class="texto-perigo negrito">${formatarData(o.data_fim_prevista)}</span>
      <span class="badge-atrasada" title="Fim previsto ultrapassado há ${d} dia(s)">${icone('alerta-triangulo', 12)}Atrasada${d ? html` · ${d} d` : ''}</span></div>`;
  }
  return html`<span>${formatarData(o.data_fim_prevista)}</span>`;
}

function celulaVistorias(o) {
  const n = Number(o.vistorias_pendentes) || 0;
  if (!n) return html`<span class="texto-fraco">—</span>`;
  return html`<span class="badge-vistorias" title="${pluralizar(n, 'vistoria agendada por realizar', 'vistorias agendadas por realizar')}">${icone('prancheta-check', 13)}${n}</span>`;
}

function desenharTabela(linhas) {
  const caixa = raiz.querySelector('.obras-tabela');
  const ordemEstados = lista('estados_obra').map((e) => e.chave);
  caixa.replaceChildren(tabela({
    linhas,
    colunas: [
      // O tipo aparece por baixo do código (poupa uma coluna e deixa espaço à designação)
      { titulo: 'Código / tipo', largura: '136px', ordenar: (o) => o.codigo,
        render: (o) => html`<div class="celula-principal celula-codigo"><span class="numero-oc">${o.codigo}</span>${etiquetaTipo(o.tipo)}</div>` },
      { titulo: 'Designação', ordenar: (o) => o.designacao,
        render: (o) => html`<div class="celula-principal"><span class="celula-titulo" title="${o.designacao}">${o.designacao}</span>
          <span class="celula-sub">${o.entidade || o.morada || '—'}</span></div>` },
      { titulo: 'Freguesia', largura: '118px', ordenar: (o) => freguesiaCurta(o.freguesia),
        render: (o) => html`<span class="obras-freguesia">${freguesiaCurta(o.freguesia) || '—'}</span>` },
      { titulo: 'Estado', largura: '150px', ordenar: (o) => ordemEstados.indexOf(o.estado), render: (o) => chipObra(o.estado, { curto: true }) },
      { titulo: 'Progresso', largura: '118px', ordenar: (o) => Number(o.percentagem) || 0,
        render: (o) => barraProgresso(o.percentagem, { cor: corProgresso(o), fina: true }) },
      { titulo: 'Fim previsto', largura: '116px', ordenar: (o) => o.data_fim_prevista || '9999', render: celulaFim },
      { titulo: 'Técnico', largura: '112px', classe: 'ocultar-md', ordenar: (o) => o.tecnico_nome || '',
        render: (o) => (o.tecnico_nome ? html`<span class="obras-tecnico" title="${o.tecnico_nome}">${nomeCurto(o.tecnico_nome)}</span>` : html`<span class="texto-fraco">—</span>`) },
      { titulo: html`<span title="Vistorias agendadas por realizar">Vist.</span>`, largura: '60px', alinhar: 'centro',
        ordenar: (o) => Number(o.vistorias_pendentes) || 0, render: celulaVistorias },
    ],
    classeLinha: (o) => (estaAtrasada(o) ? 'obra-atrasada' : ''),
    aoClicar: (o) => { location.hash = `#/obras/${o.id}`; },
    vazio: obras.length
      ? { icone: 'filtro', titulo: 'Nenhuma obra corresponde aos filtros', texto: 'Experimente outro estado, tipo ou freguesia, ou limpe os filtros.' }
      : { icone: 'capacete', titulo: 'Ainda não há obras registadas', texto: temPermissao('gerir_obras') ? 'Use «Nova obra» para registar a primeira.' : 'Quando as unidades registarem obras, aparecem aqui.' },
  }));
}

// ---------- Mapa ----------
async function mostrarMapa(linhas = ordenarPorAtencao(filtrar())) {
  const caixa = raiz?.querySelector('.obras-mapa');
  if (!caixa) return;
  if (!mapa) {
    const contentor = raiz;
    try {
      const m = await criarMapa(caixa, { limites: LIMITES_CONCELHO });
      if (raiz !== contentor) { m.remove(); return; }
      if (mapa) { m.remove(); } else mapa = m;
    } catch {
      caixa.innerHTML = estadoVazio({ icone: 'wifi-off', titulo: 'Mapa indisponível', texto: 'Não foi possível carregar o mapa. Use a vista de lista.', compacto: true });
      return;
    }
  } else {
    mapa.invalidateSize();
  }
  desenharMarcadores(linhas);
}

function desenharMarcadores(linhas) {
  if (!mapa) return;
  marcadores.forEach((m) => m.remove());
  marcadores = [];
  let semLocal = 0;
  const contagem = new Map();
  for (const o of linhas) {
    contagem.set(o.estado, (contagem.get(o.estado) || 0) + 1);
    if (o.latitude == null || o.longitude == null) { semLocal++; continue; }
    const atrasada = estaAtrasada(o);
    const m = marcadorMapa(mapa, o.latitude, o.longitude, {
      cor: cor('estados_obra', o.estado), raio: 9, popup: popupObra(o), titulo: `${o.codigo} — ${o.designacao}`,
    });
    if (m && atrasada) m.setStyle({ color: '#dc2626', weight: 3 });
    if (m) marcadores.push(m);
  }

  const legenda = raiz.querySelector('.legenda-mapa');
  const itens = lista('estados_obra').filter((e) => contagem.has(e.chave));
  legenda.innerHTML = html`
    ${itens.map((e) => html`<span class="legenda-item"><span class="legenda-marca" style="background:${e.cor}"></span>${e.rotulo}<strong>${contagem.get(e.chave)}</strong></span>`)}
    ${linhas.some(estaAtrasada) ? html`<span class="legenda-item"><span class="legenda-marca atrasada"></span>Contorno vermelho = atrasada</span>` : ''}
    ${semLocal ? html`<span class="legenda-item texto-suave">${icone('mapa-pin', 13)}${pluralizar(semLocal, 'obra sem localização', 'obras sem localização')} (só na lista)</span>` : ''}
    ${!linhas.length ? html`<span class="legenda-item texto-suave">Nenhuma obra corresponde aos filtros.</span>` : ''}`;
}

// =====================================================================================
// Eventos
// =====================================================================================
function ligarEventos() {
  const pesquisar = debounce(() => desenharResultados(), 220);
  raiz.querySelector('input[name="q"]').addEventListener('input', (ev) => { filtros.q = ev.target.value; pesquisar(); });
  raiz.querySelector('select[name="tipo"]').addEventListener('change', (ev) => { filtros.tipo = ev.target.value; desenharResultados(); });
  raiz.querySelector('select[name="freguesia"]').addEventListener('change', (ev) => { filtros.freguesia = ev.target.value; desenharResultados(); });

  raiz.addEventListener('click', (ev) => {
    const alvo = ev.target.closest('button');
    // !raiz: o mesmo clique já saiu da página (ex.: "Tentar de novo" volta a abri-la pelo router)
    if (!raiz || !alvo || !raiz.contains(alvo)) return;
    if (alvo.dataset.grupo !== undefined) {
      filtros.grupo = alvo.dataset.grupo;
      filtros.estado = '';
      filtros.ano = '';
      desenharResultados();
    } else if (alvo.dataset.zona) {
      if (!mapa || !ZONAS[alvo.dataset.zona]) return;
      mapa.fitBounds(ZONAS[alvo.dataset.zona], { padding: [16, 16] });
      raiz.querySelectorAll('[data-zona]').forEach((b) => b.setAttribute('aria-pressed', String(b === alvo)));
    } else if (alvo.dataset.vista) {
      vista = alvo.dataset.vista;
      sincronizarControlos();
      desenharResultados();
    } else if (alvo.dataset.acao === 'atrasadas') {
      filtros.atrasadas = !filtros.atrasadas;
      sincronizarControlos();
      desenharResultados();
    } else if (alvo.dataset.acao === 'tirar-estado') {
      filtros.estado = '';
      desenharResultados();
    } else if (alvo.dataset.acao === 'tirar-ano') {
      filtros.ano = '';
      desenharResultados();
    } else if (alvo.dataset.acao === 'limpar') {
      filtros = { ...FILTROS_VAZIOS };
      sincronizarControlos();
      desenharResultados();
    } else if (alvo.dataset.acao === 'nova-obra') {
      abrirNovaObra(alvo);
    }
  });
}

// =====================================================================================
// Nova obra (gerir_obras) — POST /api/obras
// =====================================================================================
// Estados possíveis no registo, por tipo (as obras particulares começam na apreciação RJUE)
const ESTADOS_INICIAIS = {
  empreitada: ['em_projeto', 'em_contratacao', 'licenciada', 'em_curso'],
  rede_smas: ['em_projeto', 'em_contratacao', 'licenciada', 'em_curso'],
  particular: ['em_apreciacao', 'licenciada', 'em_curso'],
  loteamento: ['em_apreciacao', 'licenciada', 'em_curso'],
};
// Tipo mais comum para cada unidade e unidade habitual para cada tipo
const TIPO_POR_UNIDADE = { DPTU: 'particular', UMAU: 'particular', DOSUAQV: 'empreitada', UMOM: 'empreitada', SMAS: 'rede_smas', DTRAS: 'rede_smas', SPORPASGC: 'rede_smas' };
const UNIDADES_POR_TIPO = { empreitada: ['UMOM', 'DOSUAQV'], particular: ['UMAU', 'DPTU'], loteamento: ['UMAU', 'DPTU'], rede_smas: ['SPORPASGC', 'DTRAS', 'SMAS'] };
const ENTIDADE_POR_TIPO = {
  empreitada: 'Empreiteiro (adjudicatário)', rede_smas: 'Empreiteiro (adjudicatário)',
  particular: 'Requerente / titular', loteamento: 'Promotor do loteamento',
};

async function abrirNovaObra(botao) {
  const u = obterUtilizador() || {};
  botao.classList.add('a-carregar');
  botao.disabled = true;
  const [rm, ru] = await Promise.allSettled([
    api(`/unidades/${u.unidade?.id}/membros`),
    api('/unidades'),
  ]);
  botao.classList.remove('a-carregar');
  botao.disabled = false;
  if (!raiz) return;

  const membros = rm.status === 'fulfilled' ? (rm.value?.membros || []) : [];
  const todasUnidades = ru.status === 'fulfilled' ? (ru.value?.unidades || []) : [];
  const geridas = (u.unidades_geridas || []).map(Number);
  let unidades = todasUnidades.filter((x) => geridas.includes(Number(x.id)) && (x.ver_obras || x.gerir_obras));
  if (!unidades.length && u.unidade) unidades = [u.unidade];
  const unidadePara = (tipo) => {
    for (const s of UNIDADES_POR_TIPO[tipo] || []) { const x = unidades.find((y) => y.sigla === s); if (x) return x.id; }
    return unidades.find((y) => y.id === u.unidade?.id)?.id ?? unidades[0]?.id ?? '';
  };

  const tipoInicial = TIPO_POR_UNIDADE[u.unidade?.sigla] || TIPO_POR_UNIDADE[u.unidade_topo?.sigla] || 'empreitada';
  const todosIniciais = [...new Set(Object.values(ESTADOS_INICIAIS).flat())];
  const ordemEstados = lista('estados_obra').map((e) => e.chave);
  todosIniciais.sort((a, b) => ordemEstados.indexOf(a) - ordemEstados.indexOf(b));
  const idMapa = `mapa-nova-obra-${Date.now()}`;

  let tipoAnterior = tipoInicial;
  let freguesiaAnterior = '';
  let mapaEscolha = null;
  let marcador = null;

  const ajustarTipo = (tipo, controlo, caixaModal) => {
    // estados iniciais válidos para o tipo
    const validos = ESTADOS_INICIAIS[tipo] || todosIniciais;
    const select = caixaModal.querySelector('select[name="estado"]');
    select.querySelectorAll('option').forEach((op) => { const ok = validos.includes(op.value); op.hidden = !ok; op.disabled = !ok; });
    if (!validos.includes(select.value)) select.value = validos[0];
    // textos que dependem do tipo
    const ajudaTipo = caixaModal.querySelector('[data-campo="tipo"] .campo-ajuda');
    if (ajudaTipo) ajudaTipo.textContent = item('tipos_obra', tipo)?.descricao || '';
    const rotEntidade = caixaModal.querySelector('[data-campo="entidade"] .campo-rotulo');
    if (rotEntidade) rotEntidade.textContent = ENTIDADE_POR_TIPO[tipo] || 'Entidade';
    const codigo = caixaModal.querySelector('input[name="codigo"]');
    const prefixo = item('tipos_obra', tipo)?.prefixo || 'OBRA';
    if (codigo) codigo.placeholder = `Automático (ex.: ${prefixo}-1/${new Date().getFullYear()})`;
    const unidade = caixaModal.querySelector('select[name="unidade_id"]');
    const sugerida = unidadePara(tipo);
    if (unidade && sugerida !== '') unidade.value = String(sugerida);
    controlo?.limparErro?.();
  };

  const promessa = formularioModal({
    titulo: 'Nova obra',
    subtitulo: 'Registo de uma obra do concelho para acompanhamento',
    icone: 'capacete',
    largura: 'largo',
    textoSubmeter: 'Registar obra',
    iconeSubmeter: 'check',
    campos: [
      { nome: 'tipo', rotulo: 'Tipo de obra', tipo: 'select', obrigatorio: true, vazio: false, valor: tipoInicial,
        opcoes: lista('tipos_obra').map((t) => ({ valor: t.chave, rotulo: t.rotulo })), ajuda: item('tipos_obra', tipoInicial)?.descricao || '' },
      { nome: 'estado', rotulo: 'Estado inicial', tipo: 'select', obrigatorio: true, vazio: false, largura: 'metade',
        valor: (ESTADOS_INICIAIS[tipoInicial] || todosIniciais)[0],
        opcoes: todosIniciais.map((e) => ({ valor: e, rotulo: rotulo('estados_obra', e) })) },
      { nome: 'codigo', rotulo: 'Código / n.º de processo', tipo: 'texto', largura: 'metade', maxLength: 30,
        placeholder: 'Automático', ajuda: 'Deixe vazio para o código ser gerado.' },
      { nome: 'designacao', rotulo: 'Designação', tipo: 'texto', obrigatorio: true, maxLength: 200,
        placeholder: 'Ex.: Requalificação do largo e arruamentos envolventes — Canha' },
      { nome: 'descricao', rotulo: 'Descrição', tipo: 'textarea', linhas: 2, maxLength: 2000,
        placeholder: 'Âmbito dos trabalhos, prazo contratual, condicionantes…' },
      { nome: 'morada', rotulo: 'Morada / local', tipo: 'texto', largura: 'metade', maxLength: 200, placeholder: 'Ex.: Largo da Igreja, Canha' },
      { nome: 'freguesia', rotulo: 'Freguesia', tipo: 'select', largura: 'metade', textoVazio: 'Selecione…', opcoes: opcoesFreguesias() },
      { nome: 'mapa', rotulo: 'Localização no mapa', tipo: 'html',
        conteudo: html`<div class="mapa-escolha" id="${idMapa}"></div>
          <p class="campo-ajuda mapa-escolha-coords">${icone('mapa-pin', 14)}<span class="coords-texto">Clique no mapa para marcar o local da obra (opcional).</span>
            <button type="button" class="link-botao oculto" data-acao="limpar-ponto">Limpar</button></p>` },
      { nome: 'latitude', tipo: 'oculto' },
      { nome: 'longitude', tipo: 'oculto' },
      { nome: 'entidade', rotulo: ENTIDADE_POR_TIPO[tipoInicial] || 'Entidade', tipo: 'texto', largura: 'metade', maxLength: 200,
        placeholder: 'Ex.: Construções Exemplo, Lda. (fictícia)' },
      { nome: 'valor', rotulo: 'Valor (€, sem IVA)', tipo: 'numero', largura: 'metade', min: 0, passo: 0.01, placeholder: 'Ex.: 412300' },
      { nome: 'data_inicio', rotulo: 'Início (previsto ou real)', tipo: 'data', largura: 'metade' },
      { nome: 'data_fim_prevista', rotulo: 'Fim previsto', tipo: 'data', largura: 'metade',
        validar: (v, vs) => (v && vs.data_inicio && v < vs.data_inicio ? 'O fim previsto não pode ser anterior ao início.' : null) },
      { nome: 'percentagem', rotulo: 'Execução atual (%)', tipo: 'numero', largura: 'metade', min: 0, max: 100, passo: 1, valor: 0,
        visivelSe: (v) => v.estado === 'em_curso' },
      { nome: 'unidade_id', rotulo: 'Unidade responsável', tipo: 'select', largura: 'metade', vazio: false,
        valor: unidadePara(tipoInicial), opcoes: unidades.map((x) => ({ valor: x.id, rotulo: `${x.sigla} — ${nomeCurtoUnidade(x.nome)}`, titulo: `${x.sigla} — ${x.nome}` })) },
      { nome: 'tecnico_id', rotulo: 'Técnico responsável', tipo: 'select', textoVazio: membros.length ? 'Atribuir mais tarde' : 'Lista de técnicos indisponível',
        opcoes: opcoesTecnico(membros.filter((m) => m.perfil === 'trabalhador' || /t[ée]cnic|engenh|fiscal/i.test(m.cargo || ''))) },
    ],
    aoAlterar(valores, controlo) {
      const caixaModal = controlo.elemento;
      if (valores.tipo !== tipoAnterior) { tipoAnterior = valores.tipo; ajustarTipo(valores.tipo, controlo, caixaModal); }
      if (valores.freguesia !== freguesiaAnterior) {
        freguesiaAnterior = valores.freguesia;
        const f = lista('freguesias').find((x) => (x.nome || x.chave) === valores.freguesia);
        if (mapaEscolha && f && !marcador) mapaEscolha.setView([f.latitude, f.longitude], 14);
      }
    },
    async aoSubmeter(valores) {
      const corpo = {
        tipo: valores.tipo, estado: valores.estado, codigo: valores.codigo, designacao: valores.designacao,
        descricao: valores.descricao, morada: valores.morada, freguesia: valores.freguesia,
        latitude: valores.latitude != null ? Number(valores.latitude) : null,
        longitude: valores.longitude != null ? Number(valores.longitude) : null,
        entidade: valores.entidade, valor: valores.valor, data_inicio: valores.data_inicio, data_fim_prevista: valores.data_fim_prevista,
        percentagem: valores.estado === 'em_curso' ? (valores.percentagem ?? 0) : 0,
        unidade_id: valores.unidade_id, tecnico_id: valores.tecnico_id,
      };
      for (const k of Object.keys(corpo)) if (corpo[k] == null || corpo[k] === '') delete corpo[k];
      const r = await api('/obras', { metodo: 'POST', corpo });
      return r?.obra || r || {};
    },
  });

  // O modal já está no ecrã (é criado de forma síncrona): preparar o tipo e o mapa de escolha
  const caixaMapa = document.getElementById(idMapa);
  const caixaModal = caixaMapa?.closest('.modal');
  if (caixaModal) {
    ajustarTipo(tipoInicial, null, caixaModal);
    const coords = caixaModal.querySelector('.coords-texto');
    const limpar = caixaModal.querySelector('[data-acao="limpar-ponto"]');
    const definirPonto = (lat, lng) => {
      caixaModal.querySelector('input[name="latitude"]').value = lat == null ? '' : lat.toFixed(6);
      caixaModal.querySelector('input[name="longitude"]').value = lng == null ? '' : lng.toFixed(6);
      if (lat == null) {
        marcador?.remove(); marcador = null;
        coords.textContent = 'Clique no mapa para marcar o local da obra (opcional).';
        limpar.classList.add('oculto');
        return;
      }
      if (marcador) marcador.setLatLng([lat, lng]);
      else marcador = marcadorMapa(mapaEscolha, lat, lng, { cor: '#0e4f86', raio: 9, titulo: 'Local da obra' });
      coords.textContent = `Local marcado — lat. ${formatarNumero(lat, 5)} · long. ${formatarNumero(lng, 5)}`;
      limpar.classList.remove('oculto');
    };
    limpar.addEventListener('click', () => definirPonto(null, null));
    criarMapa(caixaMapa, { limites: LIMITES_CONCELHO, aoClicar: (lat, lng) => definirPonto(lat, lng) })
      .then((m) => { mapaEscolha = m; setTimeout(() => m.invalidateSize(), 250); })
      .catch(() => { caixaMapa.innerHTML = html`<p class="texto-suave texto-pequeno">Mapa indisponível — pode registar a obra sem coordenadas.</p>`; });
  }

  const obra = await promessa;
  try { mapaEscolha?.remove(); } catch { /* já removido */ }
  if (!obra) return;
  toast({ tipo: 'sucesso', titulo: 'Obra registada', mensagem: `${obra.codigo || ''} ${obra.designacao || ''}`.trim() });
  if (obra.id) location.hash = `#/obras/${obra.id}`;
  else carregar({ silencioso: true });
}
