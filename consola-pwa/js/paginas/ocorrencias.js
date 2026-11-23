// =====================================================================================
// paginas/ocorrencias.js — lista de ocorrências e queixas (#/ocorrencias?vista=...)
// -------------------------------------------------------------------------------------
// Abas ("vistas") conforme o papel de quem entra (spec 03 §5):
//   Triagem + Acompanhamento → serviços de atendimento (Gabinete do Munícipe, UMA, SGQR)
//   Caixa de entrada         → chefias (ocorrências abertas nas unidades que chefiam)
//   As minhas tarefas        → quem faz parte de equipas
//   Todas                    → tudo o que a pessoa pode consultar
// Filtros: estado (chips com contagens), prioridade, unidade (chefias com várias unidades),
// pesquisa. Os filtros ficam no endereço (ex.: #/ocorrencias?vista=caixa&estado=em_espera),
// por isso "Retroceder" e "Atualizar" no browser mantêm a mesma lista.
// A lista atualiza-se sozinha quando o servidor avisa (WebSocket) que uma ocorrência mudou.
// =====================================================================================
import { api } from '../api.js';
import { obterUtilizador } from '../sessao.js';
import { lista, rotulo, cor, nomeCurtoFreguesia } from '../constantes.js';
import {
  html, icone, tabela, chipEstado, chipPrioridade, tempoRelativo, formatarDataHora, formatarData,
  estadoVazio, esqueleto, abas, ligarAbas, debounce, aoSairDaPagina, erroCarregamento, seletorUnidade, pluralizar,
} from '../ui.js';
import { carregarEstilos, obterUnidades, ESTADOS_ABERTOS, ICONE_TIPO } from './ocorrencias-comum.js';

// Descrição de cada vista (ordem = ordem das abas)
const VISTAS = {
  triagem: {
    rotulo: 'Triagem', icone: 'caixa', descricao: 'Queixas registadas pelo seu serviço que aguardam encaminhamento.',
    vazio: { icone: 'check-circle', titulo: 'Triagem em dia', texto: 'Não há queixas à espera de encaminhamento. As novas queixas registadas aparecem aqui.' },
  },
  acompanhamento: {
    rotulo: 'Acompanhamento', icone: 'olho', descricao: 'Queixas registadas pelo seu serviço, em qualquer estado — para responder ao munícipe.',
    vazio: { icone: 'olho', titulo: 'Sem queixas para acompanhar', texto: 'Ainda não há queixas registadas pelo seu serviço.' },
  },
  caixa: {
    rotulo: 'Caixa de entrada', icone: 'caixa', descricao: 'Ocorrências abertas nas unidades que chefia — decida quem vai ao local.',
    vazio: { icone: 'caixa', titulo: 'Caixa de entrada vazia', texto: 'Não há ocorrências abertas nas unidades que chefia. Quando alguém lhe encaminhar uma, recebe uma notificação.' },
  },
  tarefas: {
    rotulo: 'As minhas tarefas', icone: 'prancheta', descricao: 'Ocorrências em que faz parte da equipa enviada ao local.',
    vazio: { icone: 'prancheta', titulo: 'Sem tarefas atribuídas', texto: 'Quando a chefia o(a) incluir numa equipa, a tarefa aparece aqui e recebe uma notificação.' },
  },
  todas: {
    rotulo: 'Todas', icone: 'lista', descricao: 'Todas as ocorrências que pode consultar.',
    vazio: { icone: 'caixa', titulo: 'Sem ocorrências', texto: 'Ainda não há ocorrências que possa consultar.' },
  },
};

const PESO_PRIORIDADE = { baixa: 1, normal: 2, alta: 3, urgente: 4 };
const ORDEM_ESTADO = ['registada', 'encaminhada', 'atribuida', 'em_curso', 'em_espera', 'resolvida', 'encerrada', 'arquivada'];

let raiz = null;
let utilizador = null;
let unidades = [];
let filtros = null;              // { vista, estado, prioridade, unidade_id, q }
let pedido = 0;                  // número do último pedido (ignora respostas antigas)
let contagens = {};              // contagens por estado da vista atual (para os chips)
let contadoresVistas = {};       // { caixa: 3, tarefas: 1, ... } para as abas
let conhecidas = new Map();      // id → atualizada_em (para realçar linhas que mudaram)

// ---------------------------------------------------------------------------------
// Que vistas pode este utilizador usar?
// ---------------------------------------------------------------------------------
function vistasPossiveis(u) {
  const p = u.permissoes || {};
  const v = [];
  if (p.receber_queixas) v.push('triagem', 'acompanhamento');
  if (p.chefiar) v.push('caixa');
  v.push('tarefas', 'todas');
  return v;
}

// "As minhas tarefas" só aparece a quem trabalha no terreno ou tem tarefas (evita abas vazias às chefias)
function vistasVisiveis(u) {
  const p = u.permissoes || {};
  return vistasPossiveis(u).filter((v) => v !== 'tarefas' || (!p.chefiar && !p.receber_queixas)
    || Number(contadoresVistas.tarefas) > 0 || filtros?.vista === 'tarefas');
}

function vistaPorOmissao(u) {
  const p = u.permissoes || {};
  if (p.receber_queixas) return 'triagem';
  if (p.chefiar) return 'caixa';
  return 'tarefas';
}

// Lê os filtros do endereço (#/ocorrencias?vista=...&estado=...)
function lerFiltros(query = {}, u) {
  const possiveis = vistasPossiveis(u);
  let vista = possiveis.includes(query.vista) ? query.vista : null;
  let estado = query.estado || '';
  const prioridade = PESO_PRIORIDADE[query.prioridade] ? query.prioridade : '';
  // Vindo do painel ("Urgentes abertas" → ?prioridade=urgente): todas as abertas
  if (!vista && prioridade) { vista = 'todas'; estado = estado || 'abertas'; }
  if (!vista) vista = vistaPorOmissao(u);
  if (estado && estado !== 'abertas' && !ORDEM_ESTADO.includes(estado)) estado = '';
  return { vista, estado, prioridade, unidade_id: /^\d+$/.test(query.unidade_id || '') ? query.unidade_id : '', q: (query.q || '').slice(0, 100) };
}

// Endereço correspondente aos filtros atuais
function hashDosFiltros(f) {
  const q = new URLSearchParams();
  q.set('vista', f.vista);
  if (f.estado) q.set('estado', f.estado);
  if (f.prioridade) q.set('prioridade', f.prioridade);
  if (f.unidade_id) q.set('unidade_id', f.unidade_id);
  if (f.q) q.set('q', f.q);
  return `#/ocorrencias?${q.toString()}`;
}

// Atualiza o endereço sem criar uma entrada nova no histórico (filtros, pesquisa)
function escreverEndereco() {
  history.replaceState(null, '', hashDosFiltros(filtros));
}

const temFiltros = () => Boolean(filtros.estado || filtros.prioridade || filtros.unidade_id || filtros.q);

// ---------------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------------
export async function render(contentor, params) {
  raiz = contentor;
  utilizador = obterUtilizador() || {};
  filtros = lerFiltros(params.query, utilizador);
  conhecidas = new Map();
  await carregarEstilos();
  try { unidades = await obterUnidades(); } catch { unidades = []; }
  if (!raiz) return;

  const p = utilizador.permissoes || {};
  const geridas = utilizador.unidades_geridas || [];
  // Seletor de unidade: chefias com várias unidades (ex.: Chefe de Divisão) ou visão global
  const idsUnidades = p.visao_global ? null : geridas;
  const mostrarUnidade = p.visao_global || geridas.length > 1;

  contentor.innerHTML = html`
    <div class="oc-lista">
      <div class="cabecalho-pagina">
        <div>
          <h2 class="titulo-pagina">Ocorrências e queixas</h2>
          <p class="texto-suave oc-lista-descricao"></p>
        </div>
        <div class="cabecalho-pagina-acoes">
          <button type="button" class="btn btn-secundario" data-atualizar title="Atualizar a lista">${icone('atualizar', 16)}Atualizar</button>
          ${p.criar_ocorrencias ? html`<a class="btn btn-primario" href="#/ocorrencias/nova">${icone('plus', 16)}${p.receber_queixas ? 'Registar queixa' : 'Nova ocorrência'}</a>` : ''}
        </div>
      </div>
      <div class="oc-abas"></div>
      <div class="barra-filtros">
        <label class="pesquisa">${icone('pesquisa', 16)}
          <input class="controlo" type="search" name="q" placeholder="Pesquisar n.º, assunto, morada ou munícipe…" value="${filtros.q}" aria-label="Pesquisar ocorrências" autocomplete="off">
        </label>
        <select class="controlo" name="prioridade" aria-label="Filtrar por prioridade">
          <option value="">Todas as prioridades</option>
          ${lista('prioridades').map((x) => html`<option value="${x.chave}">${x.rotulo}</option>`)}
        </select>
        ${mostrarUnidade && unidades.length ? seletorUnidade({ unidades, ids: idsUnidades || undefined, nome: 'unidade_id', incluirTodas: true, rotuloTodas: 'Todas as unidades', classe: 'oc-filtro-unidade' }) : ''}
        <span class="espacador"></span>
        <span class="texto-suave texto-pequeno oc-total" aria-live="polite"></span>
      </div>
      <div class="filtros-chips oc-chips" role="group" aria-label="Filtrar por estado"></div>
      <section class="cartao sem-padding oc-tabela">${esqueleto(6)}</section>
    </div>`;

  sincronizarControlos();
  ligarEventos();
  await carregar();

  // Tempo real: quando uma ocorrência muda, a lista (e os contadores das abas) atualizam-se
  const atualizarDepois = debounce(() => carregar({ silencioso: true }), 400);
  const ouvinte = (ev) => { if (ev.detail?.recurso === 'ocorrencia') atualizarDepois(); };
  window.addEventListener('cmm:atualizacao', ouvinte);
  aoSairDaPagina(() => { window.removeEventListener('cmm:atualizacao', ouvinte); atualizarDepois.cancelar(); });
}

export function destruir() {
  raiz = null;
}

// Só mudou a query (outra aba, "Limpar filtros", voltar atrás): não redesenhar a página toda
export async function aoMudarParametros(params) {
  if (!raiz) return;
  const novos = lerFiltros(params.query, utilizador);
  if (novos.vista !== filtros.vista) conhecidas = new Map();
  filtros = novos;
  sincronizarControlos();
  await carregar();
}

// Coloca nos controlos os valores dos filtros atuais
function sincronizarControlos() {
  const $ = (s) => raiz.querySelector(s);
  $('input[name="q"]').value = filtros.q;
  $('select[name="prioridade"]').value = filtros.prioridade;
  const sel = $('select[name="unidade_id"]');
  if (sel) sel.value = filtros.unidade_id;
  $('.oc-lista-descricao').textContent = VISTAS[filtros.vista].descricao;
}

function ligarEventos() {
  const pesquisa = raiz.querySelector('input[name="q"]');
  const pesquisar = debounce(() => {
    filtros.q = pesquisa.value.trim();
    escreverEndereco();
    carregar();
  }, 350);
  pesquisa.addEventListener('input', pesquisar);
  pesquisa.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && pesquisa.value) { pesquisa.value = ''; pesquisar(); }
  });
  aoSairDaPagina(() => pesquisar.cancelar());

  raiz.querySelector('select[name="prioridade"]').addEventListener('change', (ev) => {
    filtros.prioridade = ev.target.value;
    escreverEndereco();
    carregar();
  });
  raiz.querySelector('select[name="unidade_id"]')?.addEventListener('change', (ev) => {
    filtros.unidade_id = ev.target.value;
    escreverEndereco();
    carregar();
  });

  // Chips de estado (um de cada vez; clicar no ativo volta a "Todas")
  raiz.querySelector('.oc-chips').addEventListener('click', (ev) => {
    const botao = ev.target.closest('[data-estado]');
    if (!botao) return;
    const valor = botao.dataset.estado;
    filtros.estado = filtros.estado === valor ? '' : valor;
    escreverEndereco();
    carregar();
  });

  raiz.querySelector('[data-atualizar]').addEventListener('click', () => carregar());
}

// ---------------------------------------------------------------------------------
// Dados
// ---------------------------------------------------------------------------------
function parametrosApi(f, { limite } = {}) {
  const q = new URLSearchParams({ vista: f.vista });
  if (f.estado) q.set('estado', f.estado === 'abertas' ? ESTADOS_ABERTOS.join(',') : f.estado);
  if (f.prioridade) q.set('prioridade', f.prioridade);
  if (f.unidade_id) q.set('unidade_id', f.unidade_id);
  if (f.q) q.set('q', f.q);
  if (limite) q.set('limite', String(limite));
  return q.toString();
}

// Número mostrado em cada aba (sem filtros): ocorrências que ainda pedem atenção.
// "As minhas tarefas" usa o número do servidor (tarefas_por_fazer) — a mesma definição do
// painel e do contador do menu: sou elemento ativo, não concluí a minha parte e está a decorrer.
function contadorDaVista(vista, resposta = {}) {
  const c = resposta?.contagens || {};
  const soma = (estados) => estados.reduce((s, e) => s + (Number(c[e]) || 0), 0);
  if (vista === 'triagem') return soma(['registada']);
  if (vista === 'tarefas') return Number(resposta?.tarefas_por_fazer) || 0;
  return soma(ESTADOS_ABERTOS);
}

async function contarVistas() {
  const vistas = vistasPossiveis(utilizador);
  const respostas = await Promise.allSettled(vistas.map((v) => api(`/ocorrencias?vista=${v}&limite=1`)));
  const r = {};
  vistas.forEach((v, i) => { r[v] = respostas[i].status === 'fulfilled' ? contadorDaVista(v, respostas[i].value) : null; });
  return r;
}

async function carregar({ silencioso = false } = {}) {
  if (!raiz) return;
  const numero = ++pedido;
  const caixaTabela = raiz.querySelector('.oc-tabela');
  if (!silencioso) caixaTabela.classList.add('a-carregar');
  try {
    const [resposta, contadores] = await Promise.all([
      api(`/ocorrencias?${parametrosApi(filtros)}`),
      contarVistas(),
    ]);
    if (!raiz || numero !== pedido) return;          // entretanto houve outro pedido / saiu da página
    contagens = resposta?.contagens || {};
    contadoresVistas = contadores;
    desenharAbas();
    desenharChips();
    desenharTabela(resposta?.ocorrencias || [], silencioso);
  } catch (erro) {
    if (!raiz || numero !== pedido) return;
    if (silencioso) return;                            // atualização automática falhou: manter o que está
    caixaTabela.classList.remove('a-carregar');
    const caixa = document.createElement('div');
    caixaTabela.replaceChildren(caixa);
    erroCarregamento(caixa, erro, () => carregar());
  }
}

// ---------------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------------
function desenharAbas() {
  const caixa = raiz.querySelector('.oc-abas');
  const itens = vistasVisiveis(utilizador).map((v) => ({
    id: v, rotulo: VISTAS[v].rotulo, icone: VISTAS[v].icone, contador: contadoresVistas[v] ?? null,
  }));
  caixa.innerHTML = abas(itens, filtros.vista);
  caixa.querySelectorAll('.aba').forEach((b) => {
    const v = b.dataset.aba;
    b.title = v === 'triagem' ? 'Queixas por encaminhar' : v === 'tarefas' ? 'Tarefas por concluir' : 'Ocorrências abertas';
  });
  // Mudar de aba cria uma entrada no histórico (o botão "Retroceder" volta à aba anterior)
  ligarAbas(caixa, (vista) => { location.hash = hashDosFiltros({ ...filtros, vista, estado: '' }); });
}

function desenharChips() {
  const caixa = raiz.querySelector('.oc-chips');
  const total = Object.values(contagens).reduce((s, n) => s + (Number(n) || 0), 0);
  const abertas = ESTADOS_ABERTOS.reduce((s, e) => s + (Number(contagens[e]) || 0), 0);
  const fechadas = total - abertas;
  // Só mostramos os estados que existem nesta vista (e o que estiver escolhido)
  const estados = ORDEM_ESTADO.filter((e) => Number(contagens[e]) > 0 || filtros.estado === e);
  const botao = (valor, texto, n, corChip, titulo) => html`<button type="button" class="chip-filtro" data-estado="${valor}"
      aria-pressed="${String(filtros.estado === valor)}" style="--chip-cor:${corChip}"${titulo ? html` title="${titulo}"` : ''}>
      ${valor && valor !== 'abertas' ? html`<span class="chip-ponto"></span>` : ''}${texto}<span class="contagem">${n}</span></button>`;
  caixa.innerHTML = html`
    ${botao('', 'Todas', total, '#0e4f86')}
    ${fechadas > 0 || filtros.estado === 'abertas' ? botao('abertas', 'Abertas', abertas, '#0e4f86', 'Todas exceto encerradas e arquivadas') : ''}
    ${estados.map((e) => botao(e, rotulo('estados_ocorrencia', e), Number(contagens[e]) || 0, cor('estados_ocorrencia', e)))}`;
}

const estaAberta = (o) => ESTADOS_ABERTOS.includes(o.estado);

function desenharTabela(linhas, silencioso) {
  const caixa = raiz.querySelector('.oc-tabela');
  caixa.classList.remove('a-carregar');

  // Linhas novas ou alteradas desde a última vista (só nas atualizações automáticas)
  const mudaram = new Set();
  if (silencioso) {
    for (const o of linhas) if (conhecidas.get(o.id) !== o.atualizada_em) mudaram.add(o.id);
  }
  conhecidas = new Map(linhas.map((o) => [o.id, o.atualizada_em]));

  const total = raiz.querySelector('.oc-total');
  total.textContent = linhas.length >= 200 ? 'A mostrar as 200 mais relevantes' : pluralizar(linhas.length, 'ocorrência', 'ocorrências');

  const vazio = temFiltros()
    ? { icone: 'filtro', titulo: 'Nenhuma ocorrência corresponde aos filtros', texto: 'Experimente outro estado ou limpe a pesquisa.', acao: { texto: 'Limpar filtros', href: `#/ocorrencias?vista=${filtros.vista}`, icone: 'x' } }
    : { ...VISTAS[filtros.vista].vazio, ...(filtros.vista === 'triagem' && utilizador.permissoes?.criar_ocorrencias ? { acao: { texto: 'Registar queixa', href: '#/ocorrencias/nova', icone: 'plus' } } : {}) };

  const elemento = tabela({
    linhas,
    vazio,
    colunas: [
      {
        titulo: 'N.º', largura: '128px', ordenar: (o) => o.numero,
        render: (o) => html`<a class="numero-oc" href="#/ocorrencias/${o.id}">${o.numero}</a>
          <span class="oc-tipo-mini" title="${rotulo('tipos_ocorrencia', o.tipo)}">${icone(ICONE_TIPO[o.tipo] || 'documento', 12)}${rotuloTipoCurto(o.tipo)}</span>`,
      },
      {
        titulo: 'Assunto',
        render: (o) => html`<div class="celula-principal">
            <span class="celula-titulo">${o.assunto}</span>
            <span class="celula-sub">${o.categoria_nome || rotulo('tipos_ocorrencia', o.tipo)}</span>
            ${o.minha_participacao?.ativo ? html`<span class="oc-minha-parte">A minha parte: ${chipEstado('estados_equipa', o.minha_participacao.estado, { pequeno: true })}</span>` : ''}
          </div>`,
      },
      {
        titulo: 'Local', largura: '190px',
        render: (o) => (o.morada || o.freguesia
          ? html`<div class="celula-principal"><span class="oc-local">${o.morada || '—'}</span><span class="celula-sub">${nomeCurtoFreguesia(o.freguesia) || ''}</span></div>`
          : html`<span class="texto-fraco">—</span>`),
      },
      {
        titulo: 'Unidade', largura: '104px', ordenar: (o) => o.unidade_atual_sigla,
        render: (o) => html`<div class="celula-principal"><span class="sigla-texto">${o.unidade_atual_sigla || '—'}</span>${
          o.unidade_origem_sigla && o.unidade_origem_sigla !== o.unidade_atual_sigla ? html`<span class="celula-sub">de ${o.unidade_origem_sigla}</span>` : ''}</div>`,
      },
      {
        titulo: 'Estado', largura: '150px', ordenar: (o) => ORDEM_ESTADO.indexOf(o.estado),
        render: (o) => html`<div class="celula-principal oc-celula-estado">${chipEstado('estados_ocorrencia', o.estado)}${
          o.previsao_conclusao && ['em_espera', 'em_curso', 'atribuida'].includes(o.estado)
            ? html`<span class="celula-sub" title="Previsão de conclusão">${icone('ampulheta', 12)} previsão ${formatarData(o.previsao_conclusao).slice(0, 5)}</span>` : ''}${
          o.resultado_vistoria ? html`<span class="celula-sub">${rotulo('resultados_vistoria', o.resultado_vistoria)}</span>` : ''}</div>`,
      },
      {
        titulo: 'Prioridade', largura: '112px', ordenar: (o) => PESO_PRIORIDADE[o.prioridade] || 0,
        render: (o) => chipPrioridade(o.prioridade),
      },
      {
        titulo: 'Equipa', largura: '100px', classe: 'ocultar-md',
        render: (o) => (Number(o.equipa_total) > 0
          ? html`<div class="oc-equipa-mini" title="${o.equipa_concluidos} de ${o.equipa_total} elementos concluíram">
              <span>${icone('users', 13)} ${o.equipa_concluidos}/${o.equipa_total}</span>
              <span class="oc-equipa-barra"><span style="width:${Math.round((o.equipa_concluidos / o.equipa_total) * 100)}%"></span></span></div>`
          : html`<span class="texto-fraco">—</span>`),
      },
      {
        titulo: 'Atualizada', largura: '108px', ordenar: (o) => o.atualizada_em,
        render: (o) => html`<span class="texto-suave" title="${formatarDataHora(o.atualizada_em)}">${tempoRelativo(o.atualizada_em)}</span>`,
      },
    ],
    aoClicar: (o) => { location.hash = `#/ocorrencias/${o.id}`; },
    classeLinha: (o) => [
      `estado-${o.estado}`,          // cor do estado na linha (barra lateral, Direção B)
      o.prioridade === 'urgente' && estaAberta(o) ? 'linha-destaque oc-linha-urgente' : '',
      mudaram.has(o.id) ? 'oc-linha-atualizada' : '',
      !estaAberta(o) ? 'oc-linha-fechada' : '',
    ].filter(Boolean).join(' '),
  });
  caixa.replaceChildren(elemento);
}

function rotuloTipoCurto(tipo) {
  return { queixa: 'Queixa', interna: 'Interna', vistoria: 'Vistoria', protecao_civil: 'Prot. Civil' }[tipo] || '';
}
