// =====================================================================================
// ui.js — ajudas e componentes de interface partilhados por TODAS as páginas
// -------------------------------------------------------------------------------------
// Regra de segurança (XSS): texto vindo da API/utilizador → esc(valor) ou html`...${valor}...`.
// Os componentes daqui devolvem HtmlSeguro (um String "de confiança") que pode ser posto
// diretamente em innerHTML ou dentro de html`` sem ser escapado outra vez.
//
// ÍNDICE (assinaturas resumidas — ver o comentário de cada função)
//  HTML      esc(v) · html`...` · seguro(str) · el(tag, atributos, ...filhos) · icone(nome, tamanho, classe)
//  Datas     formatarData(v) '09/10/2026' · formatarDataHora(v) '09/10/2026 14:05' · formatarHora(v) '14:05'
//            formatarDataLonga(v) 'sexta-feira, 9 de outubro de 2026' · tempoRelativo(v) 'há 5 min'
//            tempoNaFrase(v) 'há 5 min' / 'em 09/10/2026' (a meio de uma frase: «Atualizada …»)
//            dataIso(d) 'AAAA-MM-DD' · paraData(v) → Date|null
//  Números   formatarMoeda(v, {casas}) '845 000,00 €' · formatarNumero(v, casas) · formatarPercentagem(v) '60 %'
//            pluralizar(n, sing, plural)
//  Chips     chip(texto, cor, opcoes) · chipEstado(grupo, chave, opcoes) · chipPrioridade(chave) · chipNivel(nivel)
//            chipSituacao(situacao) · etiqueta(texto, opcoes) · sigla(texto, cor) · avatar(nome, opcoes)
//  Blocos    barraProgresso(pct, opcoes) · cartaoKpi({...}) · estadoVazio({...}) · linhaTempo(itens)
//            abas(lista, ativa) + ligarAbas(raiz, aoMudar) · esqueleto(linhas)
//  Feedback  toast({titulo, mensagem, tipo, urgente, acao, duracao}) · modal({...}) → Promise
//            confirmar(texto, opcoes) → Promise<bool> · formularioModal({...}) → Promise<valores|null>
//            abrirImagem(url, legenda)
//  Estados   carregando(contentor, texto) · erroCarregamento(contentor, erro, tentarDeNovo)
//  Tabelas   tabela({colunas, linhas, aoClicar, ...}) → HTMLElement
//  Unidades  opcoesUnidades(unidades, filtro) · seletorUnidade({...}) · nomeCurtoUnidade(nome)
//  Mapas     CENTRO_MONTIJO · LIMITES_CONCELHO · ZONAS_CONCELHO · territorioDe(lng) 'oeste'|'este'
//            carregarLeaflet() · criarMapa(el, opcoes) · marcadorMapa(mapa, lat, lng, opcoes)
//            urlComoChegar(lat, lng) (percurso no Google Maps)
//  Outros    telefone(numero, opcoes) (fictício: aviso em vez de chamada; só o 112 liga)
//            debounce(fn, ms) · lerImagem(ficheiro, opcoes) · destinoNotificacao(n)
//  Ciclo de vida da página  aoSairDaPagina(fn) · aoAtualizar(recursos, fn, atraso) · intervaloPagina(fn, ms)
//  PWA       podeInstalar · instalar · estaInstalada · aoMudarInstalacao · estadoNotificacoes
//            pedirPermissaoNotificacoes · notificacaoSistema  (reexportados de pwa.js)
// =====================================================================================
import { esc, html, seguro, HtmlSeguro } from './html.js';
import { icone } from './icones.js';
import { rotulo, cor, item } from './constantes.js';
import { temPermissao } from './sessao.js';

export { esc, html, seguro, HtmlSeguro, icone };
export {
  podeInstalar, instalar, estaInstalada, aoMudarInstalacao,
  estadoNotificacoes, pedirPermissaoNotificacoes, notificacaoSistema,
} from './pwa.js';

// =====================================================================================
// 1. Construtor de elementos DOM
// =====================================================================================

/**
 * Cria um elemento: el('button', { class: 'btn btn-primario', onclick: fn }, icone('plus'), 'Nova')
 * Atributos especiais: class/classe, style (texto ou objeto), dataset (objeto), texto (textContent),
 * html (APENAS HtmlSeguro — texto simples é inserido como texto), on<evento> (função).
 * Filhos: Node, HtmlSeguro (inserido como HTML), texto (inserido como texto), arrays; null/false ignorados.
 */
export function el(tag, atributos = {}, ...filhos) {
  const elemento = document.createElement(tag);
  for (const [nome, valor] of Object.entries(atributos || {})) {
    if (valor == null || valor === false) continue;
    if (nome === 'class' || nome === 'classe') elemento.className = valor;
    else if (nome === 'style' && typeof valor === 'object') Object.assign(elemento.style, valor);
    else if (nome === 'dataset') Object.assign(elemento.dataset, valor);
    else if (nome === 'texto') elemento.textContent = valor;
    else if (nome === 'html') {
      if (valor instanceof HtmlSeguro) elemento.innerHTML = valor;
      else elemento.textContent = valor;
    } else if (nome.startsWith('on') && typeof valor === 'function') {
      elemento.addEventListener(nome.slice(2).toLowerCase(), valor);
    } else if (valor === true) elemento.setAttribute(nome, '');
    else elemento.setAttribute(nome, valor);
  }
  acrescentarFilhos(elemento, filhos);
  return elemento;
}

function acrescentarFilhos(pai, filhos) {
  for (const f of filhos.flat(Infinity)) {
    if (f == null || f === false) continue;
    if (f instanceof Node) pai.append(f);
    else if (f instanceof HtmlSeguro) pai.insertAdjacentHTML('beforeend', f);
    else pai.append(String(f));
  }
}

// =====================================================================================
// 2. Datas, horas e números (formato português: 09/10/2026 14:05)
// =====================================================================================

const dois = (n) => String(n).padStart(2, '0');

/** Converte 'AAAA-MM-DD', 'AAAA-MM-DD HH:MM[:SS]', ISO, número ou Date em Date (hora local). */
export function paraData(valor) {
  if (valor == null || valor === '') return null;
  if (valor instanceof Date) return isNaN(valor) ? null : valor;
  if (typeof valor === 'number') return new Date(valor);
  const t = String(valor).trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] || 0));
  const d = new Date(t);
  return isNaN(d) ? null : d;
}

const soData = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim());

/** Date → 'AAAA-MM-DD' (hora local). Sem argumento → hoje. */
export function dataIso(data = new Date()) {
  const d = paraData(data);
  return d ? `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}` : '';
}

/** '09/10/2026' */
export function formatarData(valor) {
  const d = paraData(valor);
  return d ? `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}` : '—';
}

/** '09/10/2026 14:05' (se o valor só tiver data, mostra só a data) */
export function formatarDataHora(valor) {
  if (soData(valor)) return formatarData(valor);
  const d = paraData(valor);
  return d ? `${formatarData(d)} ${dois(d.getHours())}:${dois(d.getMinutes())}` : '—';
}

/** '14:05' — aceita também 'HH:MM' tal como está */
export function formatarHora(valor) {
  if (valor == null || valor === '') return '—';
  if (/^\d{2}:\d{2}(:\d{2})?$/.test(String(valor))) return String(valor).slice(0, 5);
  const d = paraData(valor);
  return d ? `${dois(d.getHours())}:${dois(d.getMinutes())}` : '—';
}

/** 'sexta-feira, 9 de outubro de 2026' */
export function formatarDataLonga(valor = new Date()) {
  const d = paraData(valor);
  if (!d) return '—';
  return d.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/** Tempo relativo em português: 'agora mesmo', 'há 5 min', 'há 2 h', 'ontem às 14:05', 'há 3 dias',
 *  'daqui a 10 min', 'amanhã às 09:00', 'hoje', 'amanhã', 'daqui a 4 dias'. Datas antigas → '09/10/2026'. */
export function tempoRelativo(valor) {
  const d = paraData(valor);
  if (!d) return '—';
  const agora = new Date();
  const inicioDia = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const difDias = Math.round((inicioDia(d) - inicioDia(agora)) / 86400000);

  if (soData(valor)) {               // só data (ex.: previsão de conclusão)
    if (difDias === 0) return 'hoje';
    if (difDias === 1) return 'amanhã';
    if (difDias === -1) return 'ontem';
    if (difDias > 1 && difDias <= 14) return `daqui a ${difDias} dias`;
    if (difDias < -1 && difDias >= -14) return `há ${-difDias} dias`;
    return formatarData(d);
  }

  const seg = Math.round((agora - d) / 1000);
  const hora = formatarHora(d);
  if (Math.abs(seg) < 45) return 'agora mesmo';
  if (seg > 0) {
    if (seg < 3600) return `há ${Math.max(1, Math.round(seg / 60))} min`;
    if (difDias === 0) return `há ${Math.round(seg / 3600)} h`;
    if (difDias === -1) return `ontem às ${hora}`;
    if (difDias >= -6) return `há ${-difDias} dias`;
    return formatarData(d);
  }
  if (-seg < 3600) return `daqui a ${Math.max(1, Math.round(-seg / 60))} min`;
  if (difDias === 0) return `hoje às ${hora}`;
  if (difDias === 1) return `amanhã às ${hora}`;
  if (difDias <= 6) return `daqui a ${difDias} dias`;
  return formatarDataHora(d);
}

/** tempoRelativo a meio de uma frase: 'há 5 min', 'ontem às 14:05', 'em 09/10/2026'.
 *  Ex.: `Atualizada ${tempoNaFrase(data)}` — com tempoRelativo ficava «Atualizada 09/10/2026». */
export function tempoNaFrase(valor) {
  const texto = tempoRelativo(valor);
  return /^\d/.test(texto) ? `em ${texto}` : texto;
}

// useGrouping 'always': em pt-PT o Intl não separa os milhares de números com 4 algarismos
// (5500 → '5500,00 €'); assim fica sempre '5 500,00 €', igual aos números maiores.

/** 845000 → '845 000,00 €' · 5500 → '5 500,00 €'  ({ casas: 0 } → '845 000 €') */
export function formatarMoeda(valor, { casas = 2 } = {}) {
  if (valor == null || valor === '' || isNaN(Number(valor))) return '—';
  return new Intl.NumberFormat('pt-PT', {
    style: 'currency', currency: 'EUR', minimumFractionDigits: casas, maximumFractionDigits: casas, useGrouping: 'always',
  }).format(Number(valor));
}

/** 1234.5 → '1 234,5' / '1 234,50' (agrupamento português) */
export function formatarNumero(valor, casas = 0) {
  if (valor == null || valor === '' || isNaN(Number(valor))) return '—';
  return new Intl.NumberFormat('pt-PT', { minimumFractionDigits: casas, maximumFractionDigits: casas, useGrouping: 'always' }).format(Number(valor));
}

/** 60 → '60 %' (com espaço inseparável, como manda a norma portuguesa) */
export function formatarPercentagem(valor) {
  if (valor == null || valor === '' || isNaN(Number(valor))) return '—';
  return `${Math.round(Number(valor))} %`;
}

/** pluralizar(3, 'ocorrência', 'ocorrências') → '3 ocorrências' */
export function pluralizar(n, singular, plural) {
  return `${n} ${Number(n) === 1 ? singular : plural}`;
}

// =====================================================================================
// 3. Chips, etiquetas, siglas e avatares
// =====================================================================================

/** Escolhe texto escuro ou branco para um fundo de cor sólida (#rrggbb). */
export function corTexto(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return '#ffffff';
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const luminancia = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminancia > 0.62 ? '#1b2733' : '#ffffff';
}

const corSegura = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : '#64748b');

/**
 * Chip de estado: fundo colorido suave + texto da cor + ponto.
 * opcoes: { ponto = true, solido = false, titulo (tooltip), icone, pequeno, classe }
 */
export function chip(texto, corChip = '#64748b', { ponto = true, solido = false, titulo, icone: ic, pequeno = false, classe = '' } = {}) {
  const c = corSegura(corChip);
  const estilo = solido ? `--chip-cor:${c};--chip-texto:${corTexto(c)}` : `--chip-cor:${c}`;
  const classes = ['chip', solido ? 'solido' : '', pequeno ? 'pequeno' : '', classe].filter(Boolean).join(' ');
  return html`<span class="${classes}" style="${estilo}"${titulo ? seguro(` title="${esc(titulo)}"`) : ''}>${
    ic ? icone(ic, 13) : (ponto && !solido ? seguro('<span class="chip-ponto"></span>') : '')}${texto}</span>`;
}

/** Chip a partir das constantes: chipEstado('estados_ocorrencia', 'em_curso') */
export function chipEstado(grupo, chave, opcoes = {}) {
  if (chave == null || chave === '') return seguro('<span class="texto-suave">—</span>');
  const i = item(grupo, chave);
  // classe do grupo (ex.: chip-estados_ocorrencia, chip-prioridades): permite ao CSS tratar o estado e a prioridade de forma diferente
  return chip(rotulo(grupo, chave), cor(grupo, chave), { titulo: i?.descricao, ...opcoes, classe: [`chip-${grupo}`, opcoes.classe].filter(Boolean).join(' ') });
}

/** Chip de prioridade (urgente leva um raio) */
export function chipPrioridade(chave, opcoes = {}) {
  return chipEstado('prioridades', chave, { icone: chave === 'urgente' ? 'raio' : null, ...opcoes });
}

/** Chip sólido para níveis de alerta (azul/amarelo/laranja/vermelho) */
export function chipNivel(nivel, opcoes = {}) {
  return chip(rotulo('niveis_alerta', nivel) || nivel, cor('niveis_alerta', nivel), { solido: true, ...opcoes });
}

/** Chip da "situação" de um membro (objeto { codigo, rotulo, cor, detalhe, atrasado }) */
export function chipSituacao(situacao, opcoes = {}) {
  if (!situacao) return seguro('<span class="texto-suave">—</span>');
  // o servidor já pode enviar o rótulo com o atraso ('Sem registo (atraso)'): não repetir
  const jaTemAtraso = /atraso/i.test(String(situacao.rotulo || ''));
  const texto = situacao.atrasado && situacao.codigo === 'sem_registo' && !jaTemAtraso ? `${situacao.rotulo} (atraso)` : situacao.rotulo;
  return chip(texto, situacao.cor || cor('estados_assiduidade', situacao.codigo), { titulo: situacao.detalhe, ...opcoes });
}

/** Etiqueta neutra (ex.: tipo de ocorrência, "3 níveis"). opcoes: { icone, cor } */
export function etiqueta(texto, { icone: ic, cor: c } = {}) {
  const estilo = c ? ` style="--etiqueta-cor:${corSegura(c)}"` : '';
  return html`<span class="etiqueta${c ? ' com-cor' : ''}"${seguro(estilo)}>${ic ? icone(ic, 13) : ''}${texto}</span>`;
}

/** Sigla de unidade num retângulo colorido (ex.: SMAS). */
export function sigla(texto, corSigla = '#0e4f86', { grande = false } = {}) {
  const c = corSegura(corSigla);
  return html`<span class="sigla${grande ? ' grande' : ''}" style="--sigla-cor:${c};--sigla-texto:${corTexto(c)}">${texto}</span>`;
}

const CORES_AVATAR = ['#0e4f86', '#0f8b8d', '#7c3aed', '#b45309', '#be185d', '#15803d', '#1d4ed8', '#9a3412', '#0e7490', '#4338ca'];

/** Iniciais do nome: 'Ana Costa Ribeiro' → 'AR' */
export function iniciais(nome) {
  const partes = String(nome || '?').trim().split(/\s+/);
  return ((partes[0]?.[0] || '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

/** Círculo com as iniciais (cor estável calculada a partir do nome). opcoes: { tamanho = 32, cor } */
export function avatar(nome, { tamanho = 32, cor: c } = {}) {
  let soma = 0;
  for (const ch of String(nome || '')) soma = (soma * 31 + ch.charCodeAt(0)) >>> 0;
  const fundo = corSegura(c || CORES_AVATAR[soma % CORES_AVATAR.length]);
  return html`<span class="avatar" style="--avatar-cor:${fundo};width:${Number(tamanho)}px;height:${Number(tamanho)}px;font-size:${Math.round(Number(tamanho) * 0.38)}px" aria-hidden="true">${iniciais(nome)}</span>`;
}

// =====================================================================================
// 4. Blocos de conteúdo
// =====================================================================================

/** Barra de progresso. opcoes: { cor, mostrarTexto = true, fina = false } */
export function barraProgresso(pct, { cor: c, mostrarTexto = true, fina = false } = {}) {
  const v = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  const corBarra = c ? corSegura(c) : (v >= 100 ? 'var(--cor-sucesso)' : 'var(--cor-primaria)');
  return html`<div class="progresso${fina ? ' fina' : ''}">
    <div class="progresso-pista" role="progressbar" aria-valuenow="${v}" aria-valuemin="0" aria-valuemax="100">
      <div class="progresso-barra" style="width:${v}%;background:${corBarra}"></div>
    </div>${mostrarTexto ? html`<span class="progresso-texto">${formatarPercentagem(v)}</span>` : ''}</div>`;
}

/**
 * Mosaico de indicador (KPI).
 * { icone, rotulo, valor, cor, href, detalhe, destaque (bool: realça quando valor > 0) }
 */
export function cartaoKpi({ icone: ic = 'grafico', rotulo: r, valor, cor: c = '#0e4f86', href, detalhe, destaque = false }) {
  const vazio = valor == null || valor === '';
  const classes = ['kpi', href ? 'clicavel' : '', destaque && Number(valor) > 0 ? 'destaque' : ''].filter(Boolean).join(' ');
  const conteudo = html`
    <span class="kpi-cabecalho"><span class="kpi-rotulo">${r}</span><span class="kpi-icone">${icone(ic, 18)}</span></span>
    <span class="kpi-valor">${vazio ? '—' : valor}</span>
    <span class="kpi-detalhe">${detalhe || ''}${href ? icone('seta-direita', 14, 'kpi-seta') : ''}</span>`;
  return href
    ? html`<a class="${classes}" href="${href}" style="--kpi-cor:${corSegura(c)}">${conteudo}</a>`
    : html`<div class="${classes}" style="--kpi-cor:${corSegura(c)}">${conteudo}</div>`;
}

/** Estado vazio: { icone, titulo, texto, acao: { texto, href, icone }, compacto } */
export function estadoVazio({ icone: ic = 'caixa', titulo = 'Sem resultados', texto = '', acao, compacto = false } = {}) {
  return html`<div class="estado-vazio${compacto ? ' compacto' : ''}">
    <div class="estado-vazio-icone">${icone(ic, compacto ? 22 : 28)}</div>
    <p class="estado-vazio-titulo">${titulo}</p>
    ${texto ? html`<p class="estado-vazio-texto">${texto}</p>` : ''}
    ${acao ? html`<a class="btn btn-secundario btn-pequeno" href="${acao.href || '#/painel'}">${acao.icone ? icone(acao.icone, 16) : ''}${acao.texto}</a>` : ''}
  </div>`;
}

/**
 * Linha do tempo (histórico).
 * itens: [{ icone, cor, titulo, texto, meta, quando, extra (HtmlSeguro) }]
 *   titulo/texto/meta são escapados; quando = data → mostra tempo relativo (data completa no tooltip).
 */
export function linhaTempo(itens = []) {
  if (!itens.length) return estadoVazio({ icone: 'historico', titulo: 'Sem registos', compacto: true });
  return html`<ol class="linha-tempo">${itens.map((i) => html`
    <li class="lt-item" style="--lt-cor:${corSegura(i.cor || '#0e4f86')}">
      <span class="lt-icone">${icone(i.icone || 'ponto', 14)}</span>
      <div class="lt-conteudo">
        <div class="lt-cabecalho">
          <span class="lt-titulo">${i.titulo}</span>
          ${i.quando ? html`<time class="lt-quando" title="${formatarDataHora(i.quando)}">${tempoRelativo(i.quando)}</time>` : ''}
        </div>
        ${i.meta ? html`<div class="lt-meta">${i.meta}</div>` : ''}
        ${i.texto ? html`<div class="lt-texto">${i.texto}</div>` : ''}
        ${i.extra || ''}
      </div>
    </li>`)}</ol>`;
}

/**
 * Barra de abas. lista: [{ id, rotulo, icone, contador }]; ativa = id.
 * Depois de inserir no DOM: ligarAbas(raiz, (id) => ...) trata dos cliques.
 */
export function abas(lista, ativa, { classe = '' } = {}) {
  return html`<div class="abas ${classe}" role="tablist">${lista.map((a) => html`
    <button type="button" class="aba" role="tab" data-aba="${a.id}" aria-selected="${String(String(a.id) === String(ativa))}">
      ${a.icone ? icone(a.icone, 16) : ''}<span>${a.rotulo}</span>${a.contador != null && a.contador !== '' ? html`<span class="aba-contador">${a.contador}</span>` : ''}
    </button>`)}</div>`;
}

/** Liga os cliques de uma barra de abas (criada com abas()). Chama aoMudar(id). */
export function ligarAbas(raiz, aoMudar) {
  const barra = raiz.matches?.('.abas') ? raiz : raiz.querySelector('.abas');
  if (!barra) return;
  barra.addEventListener('click', (ev) => {
    const botao = ev.target.closest('.aba');
    if (!botao || botao.getAttribute('aria-selected') === 'true') return;
    barra.querySelectorAll('.aba').forEach((b) => b.setAttribute('aria-selected', String(b === botao)));
    aoMudar(botao.dataset.aba);
  });
}

/** Linhas "esqueleto" (cinzentas a brilhar) enquanto os dados chegam */
export function esqueleto(linhas = 4) {
  return seguro(`<div class="esqueleto">${Array.from({ length: linhas }, (_, i) =>
    `<span class="esqueleto-linha" style="width:${[92, 78, 85, 64, 88, 70][i % 6]}%"></span>`).join('')}</div>`);
}

// =====================================================================================
// 5. Estados de carregamento e erro
// =====================================================================================

/** Mostra "A carregar…" dentro do contentor */
export function carregando(contentor, texto = 'A carregar…') {
  if (!contentor) return;
  contentor.innerHTML = html`<div class="carregando" role="status"><span class="spinner"></span><span>${texto}</span></div>`;
}

/** Mostra um erro de carregamento com botão "Tentar de novo" (se tentarDeNovo for dado) */
export function erroCarregamento(contentor, erro, tentarDeNovo) {
  if (!contentor) return;
  const estado = erro?.estado;
  const semLigacao = estado === 0;
  const titulo = semLigacao ? 'Sem ligação ao servidor'
    : estado === 403 ? 'Sem permissão'
      : estado === 404 ? 'Não encontrado'
        : 'Não foi possível carregar';
  const texto = semLigacao
    ? 'Verifique se o servidor da consola está ligado e tente de novo.'
    : (erro?.mensagem || erro?.message || 'Ocorreu um erro inesperado.');
  contentor.innerHTML = html`<div class="estado-erro" role="alert">
    <div class="estado-erro-icone">${icone(semLigacao ? 'wifi-off' : estado === 403 ? 'cadeado' : 'alerta-triangulo', 26)}</div>
    <p class="estado-erro-titulo">${titulo}</p>
    <p class="estado-erro-texto">${texto}</p>
    ${tentarDeNovo ? html`<button type="button" class="btn btn-secundario">${icone('atualizar', 16)}Tentar de novo</button>` : ''}
  </div>`;
  if (tentarDeNovo) contentor.querySelector('.estado-erro .btn').addEventListener('click', () => tentarDeNovo());
}

// =====================================================================================
// 6. Toasts (mensagens no canto superior direito)
// =====================================================================================

const ICONE_TOAST = { info: 'info', sucesso: 'check-circle', aviso: 'alerta-triangulo', erro: 'x-circle', alerta: 'megafone' };

function contentorToasts() {
  let c = document.querySelector('.toasts');
  if (!c) {
    c = el('div', { class: 'toasts', 'aria-live': 'polite' });
    document.body.append(c);
  }
  return c;
}

/**
 * Mostra um toast.
 * toast('Guardado.')  ou  toast({ titulo, mensagem, tipo: 'info'|'sucesso'|'aviso'|'erro'|'alerta',
 *   urgente (fica até fechar; ao fim de 12 s encolhe para só o título), duracao (ms, 6000),
 *   acao: { texto, href } | { texto, aoClicar } })
 * No máximo 4 visíveis: os mais antigos saem sozinhos. Devolve { fechar }.
 */
export function toast(opcoes) {
  const o = typeof opcoes === 'string' ? { mensagem: opcoes } : (opcoes || {});
  const tipo = ICONE_TOAST[o.tipo] ? o.tipo : 'info';
  const classes = `toast toast-${tipo}${o.urgente ? ' urgente' : ''}${o.titulo && o.mensagem ? ' tem-titulo' : ''}`;
  const elemento = el('div', { class: classes, role: o.urgente ? 'alert' : 'status' });
  elemento.innerHTML = html`
    <span class="toast-icone">${icone(ICONE_TOAST[tipo], 18)}</span>
    <div class="toast-texto">
      ${o.titulo ? html`<p class="toast-titulo">${o.titulo}</p>` : ''}
      ${o.mensagem ? html`<p class="toast-mensagem">${o.mensagem}</p>` : ''}
      ${o.acao ? html`<a class="toast-acao" href="${o.acao.href || '#'}">${o.acao.texto}${icone('seta-direita', 14)}</a>` : ''}
    </div>
    <button type="button" class="toast-fechar" aria-label="Fechar">${icone('x', 16)}</button>`;

  let temporizador = null;
  let temporizadorCompacto = null;
  const fechar = () => {
    clearTimeout(temporizador);
    clearTimeout(temporizadorCompacto);
    if (elemento.classList.contains('a-sair')) return;
    elemento.classList.add('a-sair');
    setTimeout(() => elemento.remove(), 200);
  };
  elemento._fechar = fechar;
  const agendar = () => {
    clearTimeout(temporizador);
    if (o.urgente) {
      // Os urgentes ficam até serem fechados, mas encolhem (só o título) para não taparem
      // a coluna da direita durante muito tempo; voltam a abrir com o rato por cima.
      clearTimeout(temporizadorCompacto);
      temporizadorCompacto = setTimeout(() => elemento.classList.add('compacto'), TOAST_URGENTE_COMPACTAR_MS);
      return;
    }
    temporizador = setTimeout(fechar, o.duracao || 6000);
  };
  elemento.querySelector('.toast-fechar').addEventListener('click', fechar);
  elemento.querySelector('.toast-acao')?.addEventListener('click', (ev) => {
    if (o.acao.aoClicar) { ev.preventDefault(); o.acao.aoClicar(); }
    fechar();
  });
  elemento.addEventListener('mouseenter', () => { clearTimeout(temporizador); clearTimeout(temporizadorCompacto); });
  elemento.addEventListener('mouseleave', agendar);

  const c = contentorToasts();
  c.prepend(elemento);
  limitarToasts(c);
  agendar();
  return { fechar };
}

// No máximo TOAST_MAXIMO visíveis: os mais antigos saem sozinhos (primeiro os não urgentes;
// as notificações continuam no sino).
const TOAST_MAXIMO = 4;
const TOAST_URGENTE_COMPACTAR_MS = 12000;

function limitarToasts(c) {
  const visiveis = () => [...c.querySelectorAll(':scope > .toast:not(.a-sair)')];
  let lista = visiveis();
  while (lista.length > TOAST_MAXIMO) {
    const antigos = lista.slice(1).reverse();          // o mais recente (o primeiro) fica sempre
    const alvo = antigos.find((t) => !t.classList.contains('urgente')) || antigos[0];
    if (alvo._fechar) alvo._fechar(); else alvo.remove();
    lista = visiveis();
  }
}

// =====================================================================================
// 7. Janelas modais
// =====================================================================================

const pilhaModais = [];
const LARGURAS = { normal: 560, largo: 760, grande: 960 };
const SELETOR_FOCAVEL = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

document.addEventListener('keydown', (ev) => {
  const topo = pilhaModais[pilhaModais.length - 1];
  if (!topo) return;
  if (ev.key === 'Escape' && topo.podeFechar) { ev.preventDefault(); topo.fechar(null); }
  if (ev.key === 'Tab') {                              // manter o foco dentro do modal
    const focaveis = [...topo.elemento.querySelectorAll(SELETOR_FOCAVEL)].filter((e) => e.offsetParent !== null);
    if (!focaveis.length) return;
    const primeiro = focaveis[0], ultimo = focaveis[focaveis.length - 1];
    if (ev.shiftKey && document.activeElement === primeiro) { ev.preventDefault(); ultimo.focus(); }
    else if (!ev.shiftKey && document.activeElement === ultimo) { ev.preventDefault(); primeiro.focus(); }
  }
});

/**
 * Abre um modal e devolve uma Promise com o "valor" do botão clicado (null se fechado com Esc/X/fundo).
 * {
 *   titulo, subtitulo, icone,
 *   conteudo: HtmlSeguro/texto HTML (JÁ escapado!) ou Node,
 *   botoes: [{ texto, tipo: 'primario'|'secundario'|'perigo'|'fantasma'|'sucesso'|'pc', valor, icone,
 *              aoClicar: async (controlo) => { ... return false para manter aberto } }],
 *   largura: 'normal' (560) | 'largo' (760) | 'grande' (960) | número em px,
 *   fecharAoClicarFora = true, podeFechar = true, aoAbrir(controlo), classe
 * }
 * controlo = { elemento, corpo, fechar(valor), mostrarErro(msg), limparErro(), ocupado(bool), botao(valor) }
 * Se aoClicar lançar um erro, a mensagem aparece dentro do modal e ele fica aberto.
 */
export function modal({
  titulo = '', subtitulo = '', icone: ic, conteudo = '', botoes, largura = 'normal',
  fecharAoClicarFora = true, podeFechar = true, aoAbrir, classe = '',
} = {}) {
  return new Promise((resolver) => {
    const focoAnterior = document.activeElement;
    const listaBotoes = botoes || [{ texto: 'Fechar', tipo: 'secundario', valor: null }];
    const px = typeof largura === 'number' ? largura : (LARGURAS[largura] || 560);
    const idTitulo = `modal-titulo-${Date.now()}`;

    const fundo = el('div', { class: 'modal-fundo' });
    const caixa = el('div', { class: `modal ${classe}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': idTitulo, style: { maxWidth: `${px}px` } });
    caixa.innerHTML = html`
      <div class="modal-cabecalho">
        ${ic ? html`<span class="modal-icone">${icone(ic, 20)}</span>` : ''}
        <div class="modal-titulos">
          <h2 class="modal-titulo" id="${idTitulo}">${titulo}</h2>
          ${subtitulo ? html`<p class="modal-subtitulo">${subtitulo}</p>` : ''}
        </div>
        ${podeFechar ? html`<button type="button" class="btn-icone modal-fechar" aria-label="Fechar">${icone('x', 18)}</button>` : ''}
      </div>
      <div class="modal-corpo"></div>
      <div class="modal-erro oculto" role="alert"></div>
      <div class="modal-rodape"></div>`;
    const corpo = caixa.querySelector('.modal-corpo');
    if (conteudo instanceof Node) corpo.append(conteudo);
    else corpo.innerHTML = conteudo;   // HTML já escapado por quem chama
    fundo.append(caixa);

    const caixaErro = caixa.querySelector('.modal-erro');
    const rodape = caixa.querySelector('.modal-rodape');
    const mapaBotoes = new Map();

    let fechado = false;
    const controlo = {
      elemento: caixa,
      corpo,
      fechar(valor = null) {
        if (fechado) return;
        fechado = true;
        const i = pilhaModais.indexOf(registo);
        if (i >= 0) pilhaModais.splice(i, 1);
        if (!pilhaModais.length) document.documentElement.classList.remove('modal-aberto');
        fundo.classList.add('a-fechar');
        setTimeout(() => fundo.remove(), 160);
        if (focoAnterior && document.contains(focoAnterior)) focoAnterior.focus?.();
        resolver(valor);
      },
      mostrarErro(msg) {
        caixaErro.innerHTML = html`${icone('alerta-circulo', 16)}<span>${msg}</span>`;
        caixaErro.classList.remove('oculto');
      },
      limparErro() { caixaErro.classList.add('oculto'); caixaErro.textContent = ''; },
      ocupado(sim) {
        caixa.classList.toggle('ocupado', sim);
        mapaBotoes.forEach((b) => { b.disabled = sim || b.dataset.desativado === '1'; });
      },
      botao(valor) { return mapaBotoes.get(valor) || null; },
    };
    const registo = { elemento: caixa, fechar: controlo.fechar, podeFechar };

    listaBotoes.forEach((b, indice) => {
      const botao = el('button', {
        type: 'button',
        class: `btn btn-${b.tipo || 'secundario'}${b.alinharEsquerda ? ' alinhar-esquerda' : ''}`,
        disabled: Boolean(b.desativado),
        dataset: { desativado: b.desativado ? '1' : '0' },
      }, b.icone ? icone(b.icone, 16) : null, b.texto);
      mapaBotoes.set(b.valor !== undefined ? b.valor : indice, botao);
      botao.addEventListener('click', async () => {
        if (!b.aoClicar) { controlo.fechar(b.valor ?? null); return; }
        controlo.limparErro();
        controlo.ocupado(true);
        botao.classList.add('a-carregar');
        try {
          const r = await b.aoClicar(controlo);
          if (r !== false) controlo.fechar(r !== undefined ? r : (b.valor ?? null));
        } catch (e) {
          controlo.mostrarErro(e?.mensagem || e?.message || 'Ocorreu um erro.');
        } finally {
          botao.classList.remove('a-carregar');
          if (!fechado) controlo.ocupado(false);
        }
      });
      rodape.append(botao);
    });

    caixa.querySelector('.modal-fechar')?.addEventListener('click', () => controlo.fechar(null));
    fundo.addEventListener('mousedown', (ev) => {
      if (ev.target === fundo && fecharAoClicarFora && podeFechar) controlo.fechar(null);
    });

    document.body.append(fundo);
    document.documentElement.classList.add('modal-aberto');
    pilhaModais.push(registo);
    aoAbrir?.(controlo);

    // foco inicial: primeiro campo do corpo, senão o último botão (normalmente o principal)
    requestAnimationFrame(() => {
      const campo = corpo.querySelector('input:not([type="hidden"]):not([disabled]), select, textarea');
      (campo || rodape.lastElementChild || caixa).focus?.();
    });
  });
}

/** Pergunta de confirmação. Devolve Promise<boolean>.
 *  opcoes: { titulo, textoConfirmar, textoCancelar, perigo (botão vermelho), icone } */
export async function confirmar(texto, { titulo = 'Confirmar', textoConfirmar = 'Confirmar', textoCancelar = 'Cancelar', perigo = false, icone: ic } = {}) {
  const r = await modal({
    titulo,
    icone: ic || (perigo ? 'alerta-triangulo' : 'info'),
    conteudo: html`<p class="modal-texto">${texto}</p>`,
    botoes: [
      { texto: textoCancelar, tipo: 'secundario', valor: false },
      { texto: textoConfirmar, tipo: perigo ? 'perigo' : 'primario', valor: true },
    ],
    classe: perigo ? 'modal-perigo' : '',
  });
  return r === true;
}

/** Mostra uma imagem grande (fotografias das ocorrências) */
export function abrirImagem(url, legenda = '') {
  return modal({
    titulo: legenda || 'Fotografia',
    largura: 'grande',
    conteudo: html`<figure class="lightbox"><img src="${url}" alt="${legenda || 'Fotografia'}"></figure>`,
    botoes: [{ texto: 'Abrir em novo separador', tipo: 'fantasma', icone: 'link-externo', alinharEsquerda: true,
      aoClicar: () => { window.open(url, '_blank', 'noopener'); return false; } },
    { texto: 'Fechar', tipo: 'secundario', valor: null }],
  });
}

// =====================================================================================
// 8. Formulário num modal
// =====================================================================================

// Normaliza as opções: array de {valor, rotulo, ...} | array de textos | objeto {valor: rotulo}
function normalizarOpcoes(opcoes) {
  if (!opcoes) return [];
  if (Array.isArray(opcoes)) {
    return opcoes.map((o) => (typeof o === 'object' && o !== null
      ? { ...o, valor: o.valor ?? o.chave ?? o.id, rotulo: o.rotulo ?? o.nome ?? String(o.valor ?? o.chave ?? o.id) }
      : { valor: o, rotulo: String(o) }));
  }
  return Object.entries(opcoes).map(([valor, r]) => ({ valor, rotulo: typeof r === 'object' ? r.rotulo : r, ...(typeof r === 'object' ? r : {}) }));
}

// 'AAAA-MM-DD HH:MM[:SS]' → 'AAAA-MM-DDTHH:MM' (formato do <input type="datetime-local">)
const paraInputDataHora = (v) => (v ? String(v).replace(' ', 'T').slice(0, 16) : '');

function htmlCampo(campo, indice) {
  const id = `campo-${indice}-${campo.nome}`;
  const tipo = campo.tipo || 'texto';
  const opcoes = normalizarOpcoes(campo.opcoes);
  const comum = html`id="${id}" name="${campo.nome}"${campo.obrigatorio ? seguro(' required aria-required="true"') : ''}${campo.desativado ? seguro(' disabled') : ''}`;
  const ph = campo.placeholder ? html` placeholder="${campo.placeholder}"` : '';
  const valor = campo.valor ?? '';
  let controlo;

  switch (tipo) {
    case 'textarea':
      controlo = html`<textarea class="controlo" rows="${campo.linhas || 4}" ${comum}${ph}${campo.maxLength ? html` maxlength="${campo.maxLength}"` : ''}>${valor}</textarea>`;
      break;
    case 'select': {
      const grupos = [];
      for (const o of opcoes) {
        const g = o.grupo || '';
        let grupo = grupos.find((x) => x.nome === g);
        if (!grupo) { grupo = { nome: g, opcoes: [] }; grupos.push(grupo); }
        grupo.opcoes.push(o);
      }
      const opcao = (o) => html`<option value="${o.valor}"${String(o.valor) === String(valor) ? seguro(' selected') : ''}${o.desativado ? seguro(' disabled') : ''}${o.titulo ? html` title="${o.titulo}"` : ''}>${o.rotulo}</option>`;
      controlo = html`<select class="controlo" ${comum}>
        ${campo.vazio !== false ? html`<option value="">${campo.textoVazio || (campo.obrigatorio ? 'Selecione…' : '—')}</option>` : ''}
        ${grupos.map((g) => (g.nome ? html`<optgroup label="${g.nome}">${g.opcoes.map(opcao)}</optgroup>` : g.opcoes.map(opcao)))}
      </select>`;
      break;
    }
    case 'radio':
      controlo = html`<div class="opcoes-radio${campo.estilo === 'cartoes' ? ' cartoes' : ''}" role="radiogroup">${opcoes.map((o, i) => html`
        <label class="opcao-radio${o.desativado ? ' desativada' : ''}"${o.cor ? html` style="--opcao-cor:${corSegura(o.cor)}"` : ''}${o.titulo ? html` title="${o.titulo}"` : ''}>
          <input type="radio" name="${campo.nome}" value="${o.valor}"${String(o.valor) === String(valor) ? seguro(' checked') : ''}${o.desativado ? seguro(' disabled') : ''}${i === 0 ? html` id="${id}"` : ''}>
          <span class="opcao-texto"><span class="opcao-rotulo">${o.rotulo}</span>${o.descricao ? html`<span class="opcao-descricao">${o.descricao}</span>` : ''}</span>
        </label>`)}</div>`;
      break;
    case 'checkboxes': {
      const marcados = (Array.isArray(valor) ? valor : []).map(String);
      controlo = html`<div class="grupo-checkboxes${opcoes.length > 6 ? ' colunas' : ''}">${opcoes.map((o, i) => html`
        <label class="caixa-verificacao${o.desativado ? ' desativada' : ''}">
          <input type="checkbox" name="${campo.nome}" value="${o.valor}"${marcados.includes(String(o.valor)) ? seguro(' checked') : ''}${o.desativado ? seguro(' disabled') : ''}${i === 0 ? html` id="${id}"` : ''}>
          <span>${o.rotulo}</span>
        </label>`)}</div>`;
      break;
    }
    case 'checkbox':
      controlo = html`<label class="caixa-verificacao"><input type="checkbox" ${comum}${valor ? seguro(' checked') : ''}><span>${campo.textoCaixa || campo.rotulo}</span></label>`;
      break;
    case 'senha':
      controlo = html`<div class="campo-senha"><input class="controlo" type="password" autocomplete="${campo.autocomplete || 'current-password'}" ${comum}${ph} value="${valor}">
        <button type="button" class="btn-icone mostrar-senha" aria-label="Mostrar senha" title="Mostrar senha">${icone('olho', 18)}</button></div>`;
      break;
    case 'html':
      controlo = campo.conteudo || '';
      break;
    case 'oculto':
      return html`<input type="hidden" name="${campo.nome}" value="${valor}">`;
    default: {
      const tipoInput = { texto: 'text', numero: 'number', data: 'date', datahora: 'datetime-local', hora: 'time', email: 'email', telefone: 'tel' }[tipo] || 'text';
      const v = tipo === 'datahora' ? paraInputDataHora(valor) : valor;
      const extra = [
        campo.min != null ? html` min="${campo.min}"` : '', campo.max != null ? html` max="${campo.max}"` : '',
        campo.passo != null ? html` step="${campo.passo}"` : '', campo.maxLength ? html` maxlength="${campo.maxLength}"` : '',
        campo.autocomplete ? html` autocomplete="${campo.autocomplete}"` : '',
      ];
      controlo = html`<input class="controlo" type="${tipoInput}" ${comum}${ph} value="${v}"${extra}>`;
    }
  }

  const semRotulo = tipo === 'checkbox' || tipo === 'html' && !campo.rotulo;
  return html`<div class="campo${campo.largura === 'metade' ? ' metade' : ''}" data-campo="${campo.nome}">
    ${semRotulo ? '' : html`<label class="campo-rotulo" for="${id}">${campo.rotulo}${campo.obrigatorio ? seguro(' <span class="obrigatorio" aria-hidden="true">*</span>') : ''}</label>`}
    ${controlo}
    ${campo.ajuda ? html`<p class="campo-ajuda">${campo.ajuda}</p>` : ''}
    <p class="campo-erro oculto"></p>
  </div>`;
}

// Lê os valores do formulário convertendo-os para o tipo certo
function lerValores(form, campos) {
  const valores = {};
  for (const c of campos) {
    const tipo = c.tipo || 'texto';
    if (tipo === 'html') continue;
    const opcoes = normalizarOpcoes(c.opcoes);
    const original = (v) => opcoes.find((o) => String(o.valor) === v)?.valor ?? v;
    if (tipo === 'checkboxes') {
      valores[c.nome] = [...form.querySelectorAll(`input[name="${CSS.escape(c.nome)}"]:checked`)].map((i) => original(i.value));
    } else if (tipo === 'radio') {
      const marcado = form.querySelector(`input[name="${CSS.escape(c.nome)}"]:checked`);
      valores[c.nome] = marcado ? original(marcado.value) : null;
    } else if (tipo === 'checkbox') {
      valores[c.nome] = Boolean(form.querySelector(`[name="${CSS.escape(c.nome)}"]`)?.checked);
    } else {
      const entrada = form.querySelector(`[name="${CSS.escape(c.nome)}"]`);
      let v = entrada ? entrada.value : '';
      if (tipo !== 'senha') v = v.trim();
      if (v === '') valores[c.nome] = null;
      else if (tipo === 'numero') valores[c.nome] = Number(v);
      else if (tipo === 'datahora') valores[c.nome] = v.replace('T', ' ');
      else if (tipo === 'select') valores[c.nome] = original(v);
      else valores[c.nome] = v;
    }
  }
  return valores;
}

/**
 * Modal com formulário. Devolve Promise com os valores (ou com o resultado de aoSubmeter), ou null se cancelado.
 * {
 *   titulo, subtitulo, icone, descricao (texto no topo),
 *   campos: [{ nome, rotulo, tipo: 'texto'|'textarea'|'select'|'data'|'datahora'|'hora'|'radio'|'checkboxes'|
 *              'checkbox'|'numero'|'senha'|'email'|'telefone'|'html'|'oculto',
 *              opcoes: [{ valor, rotulo, grupo (optgroup), descricao, cor, desativado, titulo }] | {valor: rotulo},
 *              obrigatorio, valor (inicial), ajuda, placeholder, min, max, passo, linhas, maxLength,
 *              largura: 'metade', estilo: 'cartoes' (radio), validar(valor, valores) → 'mensagem'|null,
 *              visivelSe(valores) → bool, conteudo (HtmlSeguro, tipo 'html') }],
 *   textoSubmeter = 'Guardar', iconeSubmeter, tipoSubmeter = 'primario', textoCancelar = 'Cancelar', largura,
 *   aoSubmeter: async (valores, controlo) => resultado   (erros ErroApi aparecem dentro do modal),
 *   aoAlterar: (valores, controlo) => {}                  (chamado a cada alteração)
 *   aoAbrir: (controlo) => {}                              (depois de o formulário aparecer: ligar botões próprios, etc.)
 * }
 * O aviso de erro de um campo desaparece logo que a pessoa o altera (volta a ser validado ao submeter).
 * Valores: texto aparado (vazio → null); numero → Number; datahora → 'AAAA-MM-DD HH:MM';
 *          checkboxes → array; checkbox → boolean; select/radio → valor original da opção.
 */
export function formularioModal({
  titulo, subtitulo, icone: ic, descricao, campos = [], textoSubmeter = 'Guardar', iconeSubmeter, tipoSubmeter = 'primario',
  textoCancelar = 'Cancelar', largura = 'normal', aoSubmeter, aoAlterar, aoAbrir,
} = {}) {
  const form = el('form', { class: 'formulario', novalidate: true });
  form.innerHTML = html`${descricao ? html`<p class="formulario-descricao">${descricao}</p>` : ''}
    <div class="form-grelha">${campos.map((c, i) => htmlCampo(c, i))}</div>`;

  // Mostrar/esconder senha
  form.querySelectorAll('.mostrar-senha').forEach((b) => b.addEventListener('click', () => {
    const input = b.previousElementSibling;
    const mostrar = input.type === 'password';
    input.type = mostrar ? 'text' : 'password';
    b.innerHTML = icone(mostrar ? 'olho-fechado' : 'olho', 18);
    b.setAttribute('aria-label', mostrar ? 'Esconder senha' : 'Mostrar senha');
  }));

  const atualizarVisibilidade = () => {
    const valores = lerValores(form, campos);
    for (const c of campos) {
      if (!c.visivelSe) continue;
      form.querySelector(`[data-campo="${CSS.escape(c.nome)}"]`)?.classList.toggle('oculto', !c.visivelSe(valores));
    }
    return valores;
  };

  const validar = () => {
    const valores = lerValores(form, campos);
    let primeiroErro = null;
    for (const c of campos) {
      const caixa = form.querySelector(`[data-campo="${CSS.escape(c.nome)}"]`);
      if (!caixa) continue;
      const erroEl = caixa.querySelector('.campo-erro');
      let erro = null;
      const visivel = !caixa.classList.contains('oculto');
      const v = valores[c.nome];
      if (visivel) {
        if (c.obrigatorio && (v == null || v === '' || (Array.isArray(v) && !v.length))) {
          erro = c.tipo === 'checkboxes' ? 'Selecione pelo menos uma opção.' : 'Preencha este campo.';
        } else if (c.tipo === 'numero' && v != null && ((c.min != null && v < c.min) || (c.max != null && v > c.max))) {
          erro = `Indique um valor entre ${c.min ?? '…'} e ${c.max ?? '…'}.`;
        } else if (c.validar) {
          erro = c.validar(v, valores) || null;
        }
      }
      caixa.classList.toggle('com-erro', Boolean(erro));
      if (erroEl) { erroEl.textContent = erro || ''; erroEl.classList.toggle('oculto', !erro); }
      if (erro && !primeiroErro) primeiroErro = caixa;
    }
    if (primeiroErro) {
      primeiroErro.querySelector('input, select, textarea')?.focus();
      return null;
    }
    return valores;
  };

  const submeter = async (controlo) => {
    const valores = validar();
    if (!valores) return false;
    if (!aoSubmeter) return valores;
    const r = await aoSubmeter(valores, controlo);
    return r === undefined ? valores : r;
  };

  return modal({
    titulo, subtitulo, icone: ic, largura, conteudo: form,
    botoes: [
      { texto: textoCancelar, tipo: 'secundario', valor: null },
      { texto: textoSubmeter, tipo: tipoSubmeter, icone: iconeSubmeter, valor: '__submeter', aoClicar: submeter },
    ],
    aoAbrir(controlo) {
      controlo.definirValor = (nome, valor) => {
        const entrada = form.querySelector(`[name="${CSS.escape(nome)}"]`);
        if (entrada) { entrada.value = valor ?? ''; entrada.dispatchEvent(new Event('change', { bubbles: true })); }
      };
      controlo.campo = (nome) => form.querySelector(`[data-campo="${CSS.escape(nome)}"]`);
      controlo.valores = () => lerValores(form, campos);
      atualizarVisibilidade();
      const aoMudar = (ev) => {
        // o campo alterado deixa de mostrar o erro (só volta a ser validado ao submeter)
        const caixa = ev?.target?.closest?.('.campo');
        if (caixa?.classList.contains('com-erro')) {
          caixa.classList.remove('com-erro');
          const erroEl = caixa.querySelector('.campo-erro');
          if (erroEl) { erroEl.textContent = ''; erroEl.classList.add('oculto'); }
        }
        const valores = atualizarVisibilidade();
        aoAlterar?.(valores, controlo);
      };
      form.addEventListener('input', aoMudar);
      form.addEventListener('change', aoMudar);
      // Enter num campo de uma linha (ou Ctrl+Enter numa área de texto) submete
      form.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Enter') return;
        const alvo = ev.target;
        if (alvo.tagName === 'TEXTAREA' && !ev.ctrlKey) return;
        if (alvo.tagName === 'BUTTON') return;
        ev.preventDefault();
        controlo.botao('__submeter')?.click();
      });
      form.addEventListener('submit', (ev) => { ev.preventDefault(); controlo.botao('__submeter')?.click(); });
      aoAbrir?.(controlo);
    },
  });
}

// =====================================================================================
// 9. Tabelas
// =====================================================================================

/**
 * Cria uma tabela (devolve um HTMLElement para inserir com append/replaceChildren).
 * {
 *   colunas: [{ titulo, campo, render(linha, indice) → HTML (HtmlSeguro ou texto JÁ escapado),
 *               classe, largura ('120px'), alinhar: 'direita'|'centro', ordenar: true | (linha) => valor }],
 *   linhas: [...], aoClicar(linha, evento), classeLinha(linha) → 'classe',
 *   vazio: { icone, titulo, texto }, compacta (bool), ordenacaoInicial: { coluna: indice, descendente }
 * }
 * Sem "render", o valor de linha[campo] é escapado automaticamente.
 * Cliques em botões/links dentro da linha NÃO disparam aoClicar.
 */
export function tabela({ colunas = [], linhas = [], aoClicar, classeLinha, vazio, compacta = false, ordenacaoInicial } = {}) {
  const contentor = el('div', { class: 'tabela-contentor' });
  let ordem = ordenacaoInicial ? { ...ordenacaoInicial } : null;

  const valorOrdenacao = (col, linha) => {
    const v = typeof col.ordenar === 'function' ? col.ordenar(linha) : linha[col.campo];
    return v == null ? '' : v;
  };

  const desenhar = () => {
    let dados = [...linhas];
    if (ordem && colunas[ordem.coluna]) {
      const col = colunas[ordem.coluna];
      dados.sort((a, b) => {
        const va = valorOrdenacao(col, a), vb = valorOrdenacao(col, b);
        const r = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'pt', { numeric: true });
        return ordem.descendente ? -r : r;
      });
    }
    const alinhamento = (c) => (c.alinhar ? ` alinhar-${c.alinhar}` : '');
    contentor.innerHTML = html`<table class="tabela${compacta ? ' compacta' : ''}${aoClicar ? ' clicavel' : ''}">
      <thead><tr>${colunas.map((c, i) => html`<th scope="col" class="${(c.classe || '') + alinhamento(c)}"${c.largura ? html` style="width:${c.largura}"` : ''}>${
        c.ordenar ? html`<button type="button" class="th-ordenar${ordem?.coluna === i ? ' ativo' : ''}" data-coluna="${i}">${c.titulo}${
          icone(ordem?.coluna === i ? (ordem.descendente ? 'chevron-baixo' : 'chevron-cima') : 'ordenar', 13)}</button>` : c.titulo}</th>`)}</tr></thead>
      <tbody>${dados.length ? dados.map((linha, i) => html`<tr data-indice="${i}" class="${classeLinha ? classeLinha(linha) || '' : ''}"${aoClicar ? seguro(' tabindex="0"') : ''}>${
        colunas.map((c) => html`<td class="${(c.classe || '') + alinhamento(c)}">${c.render ? seguro(c.render(linha, i) ?? '') : (linha[c.campo] ?? '—')}</td>`)}</tr>`)
        : html`<tr class="linha-vazia"><td colspan="${colunas.length}">${estadoVazio({ compacto: true, ...(vazio || {}) })}</td></tr>`}</tbody>
    </table>`;
    contentor._dados = dados;
  };

  contentor.addEventListener('click', (ev) => {
    const th = ev.target.closest('.th-ordenar');
    if (th) {
      const coluna = Number(th.dataset.coluna);
      ordem = ordem?.coluna === coluna ? { coluna, descendente: !ordem.descendente } : { coluna, descendente: false };
      desenhar();
      return;
    }
    if (!aoClicar) return;
    if (ev.target.closest('button, a, input, select, textarea, label')) return;
    const tr = ev.target.closest('tbody tr[data-indice]');
    if (tr) aoClicar(contentor._dados[Number(tr.dataset.indice)], ev);
  });
  contentor.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' || !aoClicar) return;
    const tr = ev.target.closest?.('tbody tr[data-indice]');
    if (tr && ev.target === tr) aoClicar(contentor._dados[Number(tr.dataset.indice)], ev);
  });

  desenhar();
  return contentor;
}

// =====================================================================================
// 10. Unidades orgânicas (selects agrupados por divisão)
// =====================================================================================

// Abreviaturas para caberem nos <select> estreitos ('Divisão de Obras, Serviços Urbanos…' → 'Div. de Obras, Serv. Urbanos…')
const ABREVIATURAS_UNIDADE = [
  [/^Divisão\b/, 'Div.'], [/^Unidade Municipal\b/, 'U. M.'], [/^Gabinete\b/, 'Gab.'], [/^Serviço Municipal\b/, 'S. M.'],
  [/^Serviços Municipalizados\b/, 'SM'], [/^Setor\b/, 'Set.'], [/\bServiços\b/g, 'Serv.'], [/\bDesenvolvimento\b/g, 'Desenv.'],
];

// Palavras de ligação que não podem ficar no fim de um nome cortado ('U. M. de Ambiente e…',
// 'Gab. da Presidência e Apoio à…')
const LIGACOES_NO_FIM = /(?:[\s,;:—-]+(?:de|da|do|das|dos|e|a|o|à|às|ao|aos|em|na|nas|no|nos|pela|pelas|pelo|pelos|para|com))+$/i;

/**
 * Nome curto de uma unidade orgânica para listas estreitas (o nome completo fica no title).
 * Corta sempre entre palavras ('U. M. de Ambiente…', nunca 'U. M. de Ambiente e Su…').
 */
export function nomeCurtoUnidade(nome, maximo = 40) {
  let n = String(nome || '').trim();
  if (n.length <= maximo) return n;
  for (const [padrao, curto] of ABREVIATURAS_UNIDADE) n = n.replace(padrao, curto);
  if (n.length <= maximo) return n;
  const corte = n.slice(0, maximo - 1);                     // fica lugar para as reticências
  // último espaço do corte (se o corte acabou mesmo no fim de uma palavra, fica a palavra toda);
  // uma palavra sem espaços, maior do que o máximo, é a única que se corta a meio
  const espaco = n[maximo - 1] === ' ' ? corte.length : corte.lastIndexOf(' ');
  const curto = (espaco > 0 ? corte.slice(0, espaco) : corte).replace(LIGACOES_NO_FIM, '').replace(/[\s,;:—-]+$/, '');
  return `${curto}…`;
}

/**
 * Converte a lista de GET /api/unidades em opções agrupadas (para formularioModal / seletorUnidade).
 * filtro: { ids: [..] (só estas), excluir: [..] } → [{ valor: id, rotulo: 'SIGLA — Nome curto', grupo, titulo (nome completo) }]
 */
export function opcoesUnidades(unidades = [], { ids, excluir = [] } = {}) {
  const porId = new Map(unidades.map((u) => [u.id, u]));
  const topo = (u) => { let x = u; let guarda = 0; while (x?.unidade_mae_id && porId.get(x.unidade_mae_id) && guarda++ < 10) x = porId.get(x.unidade_mae_id); return x; };
  const nomeGrupo = (t) => {
    if (!t) return 'Outras';
    if (t.tipo === 'divisao') return `${t.sigla} — ${t.nome}`;
    if (t.tipo === 'smas' || t.tipo === 'smas_setor') return 'SMAS — Serviços Municipalizados';
    return 'Gabinetes e serviços';
  };
  const pesoGrupo = (t) => (t?.tipo === 'divisao' ? 0 : (t?.tipo === 'smas' || t?.tipo === 'smas_setor') ? 2 : 1);
  return unidades
    .filter((u) => (!ids || ids.map(Number).includes(Number(u.id))) && !excluir.map(Number).includes(Number(u.id)))
    .map((u, ordemOriginal) => ({ u, t: topo(u), ordemOriginal }))
    .sort((a, b) => pesoGrupo(a.t) - pesoGrupo(b.t) || a.ordemOriginal - b.ordemOriginal)
    .map(({ u, t }) => ({ valor: u.id, rotulo: `${u.sigla} — ${nomeCurtoUnidade(u.nome)}`, titulo: `${u.sigla} — ${u.nome}`, grupo: nomeGrupo(t), sigla: u.sigla }));
}

/** <select> de unidades agrupado. { unidades, valor, nome = 'unidade_id', id, incluirTodas, rotuloTodas, ids, classe } */
export function seletorUnidade({ unidades = [], valor = '', nome = 'unidade_id', id, incluirTodas = false, rotuloTodas = 'Todas as unidades', ids, classe = '' } = {}) {
  const opcoes = opcoesUnidades(unidades, { ids });
  const grupos = [];
  for (const o of opcoes) {
    let g = grupos.find((x) => x.nome === o.grupo);
    if (!g) { g = { nome: o.grupo, opcoes: [] }; grupos.push(g); }
    g.opcoes.push(o);
  }
  return html`<select class="controlo ${classe}" name="${nome}"${id ? html` id="${id}"` : ''}>
    ${incluirTodas ? html`<option value="">${rotuloTodas}</option>` : ''}
    ${grupos.map((g) => html`<optgroup label="${g.nome}">${g.opcoes.map((o) => html`<option value="${o.valor}"${String(o.valor) === String(valor) ? seguro(' selected') : ''}${o.titulo ? html` title="${o.titulo}"` : ''}>${o.rotulo}</option>`)}</optgroup>`)}
  </select>`;
}

// =====================================================================================
// 11. Mapas (Leaflet, carregado só quando é preciso)
// =====================================================================================

export const CENTRO_MONTIJO = [38.7067, -8.9739];
// O concelho é descontínuo: zona Oeste (cidade) e zona Este (Canha, Pegões) — estes limites mostram as duas.
export const LIMITES_CONCELHO = [[38.64, -9.01], [38.80, -8.59]];

// Atalhos dos mapas (Obras do concelho, Mapa do concelho): o concelho inteiro ou cada uma
// das duas partes — retângulos à volta das zonas habitadas de cada território (do sul de
// Sarilhos Grandes e da Jardia até à Atalaia; de Faias e Pegões até Canha). São justos de
// propósito: maiores, o zoom afastava-se e «Território Este» passava a mostrar também a cidade.
export const ZONAS_CONCELHO = {
  concelho: LIMITES_CONCELHO,
  oeste: [[38.655, -9.005], [38.74, -8.915]],    // Montijo e Afonsoeiro, Atalaia e Alto Estanqueiro-Jardia, Sarilhos Grandes
  este: [[38.66, -8.76], [38.785, -8.60]],       // Canha e Pegões (com Faias)
};

/** Território de um ponto do concelho: 'oeste' (cidade) ou 'este' (Canha e Pegões). Os dois
 *  estão separados por uns 15 km de terras de Alcochete e Palmela; a fronteira é a longitude −8,85. */
export const territorioDe = (longitude) => (Number(longitude) < -8.85 ? 'oeste' : 'este');

let promessaLeaflet = null;

/**
 * Carrega vendor/leaflet (CSS + JS) uma única vez. Devolve o objeto global L.
 * O leaflet.css entra ANTES das folhas da consola: com a mesma especificidade ganha a regra que
 * vem depois, e assim valem as regras .leaflet-* de estilos.css (letra da consola, margens e
 * linhas dos popups) e não as do Leaflet.
 */
export function carregarLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (!promessaLeaflet) {
    promessaLeaflet = new Promise((resolver, rejeitar) => {
      if (!document.querySelector('link[data-leaflet]')) {
        const folha = el('link', { rel: 'stylesheet', href: '/vendor/leaflet/leaflet.css', 'data-leaflet': '1' });
        document.head.insertBefore(folha, document.head.querySelector('link[rel="stylesheet"]'));
      }
      const s = el('script', { src: '/vendor/leaflet/leaflet.js' });
      s.onload = () => resolver(window.L);
      s.onerror = () => { promessaLeaflet = null; rejeitar(new Error('Não foi possível carregar o Leaflet.')); };
      document.head.append(s);
    });
  }
  return promessaLeaflet;
}

/**
 * Cria um mapa Leaflet dentro de "elemento" (div com a classe .mapa, que define a altura).
 * opcoes: { centro = CENTRO_MONTIJO, zoom = 14, limites (ex.: LIMITES_CONCELHO), aoClicar(lat, lng), interativo = true }
 * Sem internet, mostra "Mapa indisponível sem internet" por cima (os marcadores continuam a funcionar).
 * Os botões de zoom, o "fechar" dos popups e a ligação «Leaflet» da atribuição ficam em português
 * (o Leaflet traz os textos em inglês).
 * O mapa é removido automaticamente quando se sai da página.
 */
export async function criarMapa(elemento, { centro = CENTRO_MONTIJO, zoom = 14, limites, aoClicar, interativo = true } = {}) {
  const L = await carregarLeaflet();
  elemento.classList.add('mapa');
  const mapa = L.map(elemento, {
    zoomControl: false, dragging: interativo, scrollWheelZoom: false, doubleClickZoom: interativo,
    boxZoom: interativo, keyboard: interativo, touchZoom: interativo, attributionControl: true,
  });
  mapa.attributionControl?.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener" title="Biblioteca JavaScript de mapas interativos">Leaflet</a>');
  if (interativo) L.control.zoom({ zoomInTitle: 'Aproximar', zoomOutTitle: 'Afastar' }).addTo(mapa);
  mapa.on('popupopen', (ev) => ev.popup.getElement()?.querySelector('.leaflet-popup-close-button')?.setAttribute('aria-label', 'Fechar'));
  if (limites) mapa.fitBounds(limites, { padding: [16, 16] });
  else mapa.setView(centro, zoom);

  let mosaicosOk = 0, mosaicosErro = 0;
  const camada = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  }).addTo(mapa);
  const mostrarIndisponivel = () => {
    if (elemento.querySelector('.mapa-indisponivel')) return;
    elemento.append(el('div', { class: 'mapa-indisponivel' }, icone('wifi-off', 18), 'Mapa indisponível sem internet'));
  };
  camada.on('tileload', () => { mosaicosOk++; elemento.querySelector('.mapa-indisponivel')?.remove(); });
  camada.on('tileerror', () => { mosaicosErro++; if (mosaicosOk === 0 && mosaicosErro >= 2) mostrarIndisponivel(); });
  if (navigator.onLine === false) mostrarIndisponivel();

  if (aoClicar) mapa.on('click', (ev) => aoClicar(ev.latlng.lat, ev.latlng.lng, ev));
  // O Leaflet não cancela o que deixou agendado quando o mapa é removido: um zoom animado
  // (≈ 250 ms) ou o invalidateSize abaixo mexeriam no mapa já removido (erro "_leaflet_pos").
  let removido = false;
  let aAnimar = false;
  mapa.on('unload', () => { removido = true; });
  mapa.on('zoomanim', () => { aAnimar = true; });
  mapa.on('zoomend', () => { aAnimar = false; });
  setTimeout(() => { if (!removido) mapa.invalidateSize(); }, 60);   // o contentor pode ter acabado de aparecer
  aoSairDaPagina(() => {
    const remover = () => { if (!removido) { try { mapa.remove(); } catch { /* já removido */ } } };
    if (!aAnimar) { remover(); return; }
    mapa.once('zoomend', remover);                     // a meio de um zoom: remover quando acabar
    setTimeout(remover, 500);                          // (e nunca mais tarde do que isto)
  });
  return mapa;
}

/**
 * Marcador circular colorido. opcoes: { cor, raio = 8, popup (HTML JÁ escapado / HtmlSeguro), titulo,
 *   opcoesPopup (opções do popup do Leaflet, ex.: { autoPanPaddingTopLeft: [12, 80] }) }
 * O titulo é a tooltip e também o nome do marcador para os leitores de ecrã (aria-label): o
 * Chrome deixa focar um marcador com tooltip e, sem nome, só anunciava "gráfico".
 * Devolve o marcador Leaflet (circleMarker).
 */
export function marcadorMapa(mapa, lat, lng, { cor: c = '#0e4f86', raio = 8, popup, titulo, opcoesPopup } = {}) {
  const L = window.L;
  if (!L || lat == null || lng == null) return null;
  const m = L.circleMarker([Number(lat), Number(lng)], {
    radius: raio, color: '#ffffff', weight: 2, fillColor: corSegura(c), fillOpacity: 0.95,
  }).addTo(mapa);
  if (titulo) {
    m.bindTooltip(esc(titulo));
    m.getElement()?.setAttribute('aria-label', titulo);
  }
  if (popup) m.bindPopup(String(popup), opcoesPopup);
  return m;
}

/**
 * «Como chegar»: endereço do Google Maps com o percurso desde onde a pessoa está até ao ponto.
 * Abre-se num separador novo (target="_blank" rel="noopener noreferrer") — é uma ligação
 * normal, não carrega nenhum script de fora. Sem coordenadas devolve ''.
 */
export function urlComoChegar(lat, lng) {
  if (lat == null || lng == null || lat === '' || lng === '') return '';
  const la = Number(lat), lo = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return '';
  return `https://www.google.com/maps/dir/?api=1&destination=${la},${lo}`;
}

// =====================================================================================
// 12. Outras ajudas
// =====================================================================================

/**
 * Telefone de uma pessoa ou entidade. Os números desta simulação são FICTÍCIOS: mostra-se o
 * número com «(fictício)» e, ao clicar em "Ligar", aparece um aviso — nunca se cria uma
 * ligação tel:. Só o 112 (número real de emergência) abre a chamada.
 * opcoes: { nome (para o aria-label), soIcone (botão só com o ícone), classe, tamanho }
 */
export function telefone(numero, { nome = '', soIcone = false, classe = '', tamanho = 13 } = {}) {
  const n = String(numero ?? '').trim();
  if (!n) return '';
  if (n === '112') {
    return html`<a class="${classe}" href="tel:112" title="Ligar 112 — Número Europeu de Emergência">${icone('telefone', tamanho)}${soIcone ? '' : '112'}</a>`;
  }
  const texto = /fict[ií]ci/i.test(n) ? n : `${n} (fictício)`;
  const rotuloAria = `Ligar${nome ? ` a ${nome}` : ''}: ${texto}`;
  return html`<button type="button" class="${soIcone ? 'btn-icone' : 'link-telefone'} ${classe}" data-telefone-ficticio="${texto}" title="${rotuloAria}" aria-label="${rotuloAria}">${icone('telefone', tamanho)}${soIcone ? '' : html`<span>${texto}</span>`}</button>`;
}

// Clique num telefone fictício (em qualquer página): aviso em vez de abrir uma chamada
document.addEventListener('click', (ev) => {
  const botao = ev.target.closest?.('[data-telefone-ficticio]');
  if (!botao) return;
  ev.preventDefault();
  toast({ tipo: 'info', titulo: `Ligar: ${botao.dataset.telefoneFicticio}`, mensagem: 'Número fictício — numa versão real abriria a chamada.' });
});

/** Atrasa a execução até "ms" sem novas chamadas. A função devolvida tem .cancelar(). */
export function debounce(fn, ms = 300) {
  let t = null;
  const f = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  f.cancelar = () => clearTimeout(t);
  return f;
}

/**
 * Lê uma imagem escolhida pelo utilizador e reduz-lhe o tamanho (para enviar em base64 à API).
 * opcoes: { maxLado = 1600, qualidade = 0.82 } → Promise<'data:image/jpeg;base64,...'>
 */
export function lerImagem(ficheiro, { maxLado = 1600, qualidade = 0.82 } = {}) {
  return new Promise((resolver, rejeitar) => {
    if (!ficheiro || !/^image\//.test(ficheiro.type)) { rejeitar(new Error('O ficheiro escolhido não é uma imagem.')); return; }
    const url = URL.createObjectURL(ficheiro);
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, maxLado / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolver(canvas.toDataURL('image/jpeg', qualidade));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rejeitar(new Error('Não foi possível ler a imagem.')); };
    img.src = url;
  });
}

/**
 * Para onde leva uma notificação quando se clica nela (hash da consola). Usada pelo sino,
 * pela página de notificações e pelas notificações do sistema.
 *  - ocorrencia → #/ocorrencias/:id · obra → #/obras/:id
 *  - alerta / pc_evento (Proteção Civil) → Sala de Operações para os membros do SMPC, senão Alertas
 *  - assiduidade → #/equipa quando é um pedido para a chefia analisar (justificação de um
 *    colaborador); as restantes (a minha falta, a decisão sobre a minha justificação) → #/assiduidade
 */
export function destinoNotificacao(n) {
  if (!n) return '#/notificacoes';
  const salaOuAlertas = () => (temPermissao('protecao_civil') ? '#/protecao-civil' : '#/alertas');
  switch (n.ref_tipo) {
    case 'ocorrencia': return n.ref_id ? `#/ocorrencias/${n.ref_id}` : '#/ocorrencias';
    case 'obra': return n.ref_id ? `#/obras/${n.ref_id}` : '#/obras';
    case 'alerta':
    case 'pc_evento':
    case 'pc':
    case 'protecao_civil': return salaOuAlertas();
    case 'assiduidade': {
      if (!temPermissao('chefiar')) return '#/assiduidade';
      // um chefe também recebe as notificações sobre a sua própria assiduidade
      const paraChefia = /para analisar/i.test(String(n.titulo || '')) || !n.titulo;
      return paraChefia ? '#/equipa' : '#/assiduidade';
    }
    default:
      if (n.tipo === 'alerta' || n.tipo === 'protecao_civil') return salaOuAlertas();
      return '#/notificacoes';
  }
}

// =====================================================================================
// 13. Ciclo de vida da página (limpeza automática ao mudar de página)
// =====================================================================================
// O router chama executarLimpezasPagina() antes de mostrar a página seguinte.
// Assim as páginas não precisam de se lembrar de remover listeners/intervalos/mapas.

const limpezas = [];

/** Regista uma função a executar quando o utilizador sair da página atual */
export function aoSairDaPagina(fn) {
  if (typeof fn === 'function') limpezas.push(fn);
  return fn;
}

/** (uso interno do router) */
export function executarLimpezasPagina() {
  while (limpezas.length) {
    try { limpezas.pop()(); } catch (e) { console.error(e); }
  }
}

/**
 * Atualiza a página quando o servidor avisa que algo mudou (evento 'cmm:atualizacao').
 * recursos: 'ocorrencia' | ['ocorrencia', 'obra'] | '*'.
 * Os avisos que chegam dentro da janela de "atraso" ms são juntados (nenhum se perde):
 *  - fn(detalhe) é chamada uma vez por cada {recurso, id} DIFERENTE recebido nessa janela;
 *  - se fn não declara parâmetros (ex.: () => carregar()), é chamada uma única vez.
 * Exemplo:  aoAtualizar('ocorrencia', (d) => { if (!d.id || d.id === idAtual) recarregar(); });
 * O registo é removido automaticamente ao sair da página.
 */
export function aoAtualizar(recursos, fn, atraso = 400) {
  const lista = [].concat(recursos || '*');
  let pendentes = new Map();                         // 'recurso|id' → detalhe
  const adiada = debounce(() => {
    const detalhes = [...pendentes.values()];
    pendentes = new Map();
    if (!detalhes.length) return;
    const chamar = (d) => { try { fn(d); } catch (e) { console.error(e); } };
    if (fn.length === 0) { chamar(detalhes[detalhes.length - 1]); return; }
    detalhes.forEach(chamar);
  }, atraso);
  const ouvinte = (ev) => {
    const d = ev.detail || {};
    if (!(lista.includes('*') || lista.includes(d.recurso))) return;
    const chave = `${d.recurso ?? ''}|${d.id ?? ''}`;
    pendentes.delete(chave);                         // fica na ordem do aviso mais recente
    pendentes.set(chave, d);
    adiada();
  };
  window.addEventListener('cmm:atualizacao', ouvinte);
  const cancelar = () => { window.removeEventListener('cmm:atualizacao', ouvinte); adiada.cancelar(); };
  aoSairDaPagina(cancelar);
  return cancelar;
}

/** setInterval que é limpo automaticamente ao sair da página */
export function intervaloPagina(fn, ms) {
  const id = setInterval(fn, ms);
  aoSairDaPagina(() => clearInterval(id));
  return id;
}
