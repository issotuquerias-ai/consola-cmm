// =====================================================================================
// paginas/notificacoes.js — Notificações (#/notificacoes) — todos os perfis
// -------------------------------------------------------------------------------------
// Lista das minhas notificações agrupadas por dia (Hoje, Ontem, data), as não lidas a negrito
// com um ponto azul, filtro Todas / Não lidas e por tipo, "Marcar todas como lidas".
// Clicar numa notificação marca-a como lida e abre o destino (ocorrência, obra, alertas...).
// Atualiza sozinha quando chega uma notificação nova (WebSocket ou plano B do tempo-real.js).
// As notificações das extensões desligadas neste servidor não vêm do servidor e os textos não as referem.
// Dados: GET /api/notificacoes?limite=200 · POST /api/notificacoes/:id/lida · POST /api/notificacoes/lidas
// =====================================================================================
import { api } from '../api.js';
import { item, moduloAtivo } from '../constantes.js';
import * as tempoReal from '../tempo-real.js';
import {
  html, icone, chip, toast, erroCarregamento, esqueleto, estadoVazio, formatarHora, formatarDataLonga,
  tempoRelativo, paraData, dataIso, destinoNotificacao, aoSairDaPagina, debounce,
} from '../ui.js';
import { atualizarContadores } from '../layout.js';
import { garantirEstilos, somarDiasIso } from './equipa-comum.js';

const LIMITE = 200;
const ICONES = {
  ocorrencia: 'caixa', tarefa: 'prancheta', alerta: 'megafone', assiduidade: 'calendario-check',
  obra: 'capacete', protecao_civil: 'escudo-alerta', sistema: 'info',
};

let raiz = null;
let notificacoes = [];
let naoLidasServidor = 0;
let idsNovos = new Set();       // chegaram agora por tempo real (pequena animação)
const filtro = { leitura: 'todas', tipo: '' };

// Destino de uma notificação: o mesmo do sino (ui.destinoNotificacao — os avisos e eventos de
// Proteção Civil vão para a Sala de Operações dos membros do SMPC ou para a página de Alertas).
const destino = (n) => destinoNotificacao(n);

// 'a, b e c' — com os assuntos das extensões ligadas neste servidor
function assuntos(nucleo, assiduidade, protecaoCivil) {
  const itens = [...nucleo, ...(moduloAtivo('protecao_civil') ? [protecaoCivil] : []), ...(moduloAtivo('assiduidade') ? [assiduidade] : [])];
  return itens.length > 1 ? `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}` : itens[0];
}

// =====================================================================================
// Ciclo de vida
// =====================================================================================

export async function render(contentor, params) {
  raiz = contentor;
  notificacoes = [];
  idsNovos = new Set();
  filtro.leitura = params?.query?.filtro === 'nao_lidas' ? 'nao_lidas' : 'todas';
  filtro.tipo = '';
  await garantirEstilos();
  if (raiz !== contentor) return;

  contentor.innerHTML = html`
    <div class="cabecalho-pagina">
      <div>
        <h2 class="titulo-pagina">Notificações</h2>
        <p class="texto-suave nt-subtitulo">As mensagens que a consola lhe enviou: ${assuntos(['tarefas', 'ocorrências'], 'assiduidade', 'avisos de Proteção Civil')}.</p>
      </div>
      <div class="cabecalho-pagina-acoes">
        <button type="button" class="btn btn-secundario nt-marcar-todas" disabled>${icone('check', 16)}Marcar todas como lidas</button>
      </div>
    </div>
    <section class="cartao nt-cartao">
      <div class="nt-barra">
        <div class="segmentado" role="group" aria-label="Mostrar">
          <button type="button" data-leitura="todas" aria-pressed="${String(filtro.leitura === 'todas')}">Todas</button>
          <button type="button" data-leitura="nao_lidas" aria-pressed="${String(filtro.leitura === 'nao_lidas')}">Não lidas <span class="nt-contagem-nao-lidas"></span></button>
        </div>
        <div class="filtros-chips nt-tipos"></div>
      </div>
      <div class="nt-conteudo">${html`<div style="padding:20px">${esqueleto(6)}</div>`}</div>
    </section>`;

  contentor.addEventListener('click', aoClicar);
  await carregar();

  // Nova notificação em tempo real → recarregar a lista (o layout já mostra o toast)
  const recarregarAdiado = debounce(() => carregar({ silencioso: true }), 300);
  const cancelar = tempoReal.on('notificacao', (msg) => {
    if (msg?.notificacao?.id) idsNovos.add(msg.notificacao.id);
    recarregarAdiado();
  });
  aoSairDaPagina(() => { cancelar(); recarregarAdiado.cancelar(); });
}

export function destruir() {
  raiz = null;
}

export function aoMudarParametros(params) {
  if (!raiz) return;
  filtro.leitura = params?.query?.filtro === 'nao_lidas' ? 'nao_lidas' : 'todas';
  raiz.querySelectorAll('[data-leitura]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.leitura === filtro.leitura)));
  desenhar();
}

async function carregar({ silencioso = false } = {}) {
  const conteudo = raiz?.querySelector('.nt-conteudo');
  if (!conteudo) return;
  try {
    const r = await api(`/notificacoes?limite=${LIMITE}`);
    if (!raiz) return;
    notificacoes = r?.notificacoes || [];
    naoLidasServidor = Number(r?.nao_lidas) || 0;
    desenhar();
  } catch (e) {
    if (!raiz || (silencioso && notificacoes.length)) return;
    erroCarregamento(conteudo, e, () => carregar());
  }
}

// =====================================================================================
// Desenho
// =====================================================================================

function rotuloDia(iso) {
  const hoje = dataIso();
  if (iso === hoje) return 'Hoje';
  if (iso === somarDiasIso(hoje, -1)) return 'Ontem';
  const longo = formatarDataLonga(iso);                          // 'quinta-feira, 8 de outubro de 2026'
  const semAno = iso.slice(0, 4) === hoje.slice(0, 4) ? longo.replace(/ de \d{4}$/, '') : longo;
  return semAno.charAt(0).toUpperCase() + semAno.slice(1);
}

function visiveis() {
  return notificacoes.filter((n) => (filtro.leitura === 'todas' || !n.lida) && (!filtro.tipo || n.tipo === filtro.tipo));
}

function desenhar() {
  if (!raiz) return;
  const naoLidas = notificacoes.filter((n) => !n.lida).length;
  const totalNaoLidas = Math.max(naoLidas, naoLidasServidor);
  raiz.querySelector('.nt-subtitulo').textContent = totalNaoLidas
    ? `${totalNaoLidas} ${totalNaoLidas === 1 ? 'notificação por ler' : 'notificações por ler'} · ${notificacoes.length} no total`
    : `Está tudo lido · ${notificacoes.length} ${notificacoes.length === 1 ? 'notificação' : 'notificações'}`;
  raiz.querySelector('.nt-contagem-nao-lidas').textContent = totalNaoLidas ? `(${totalNaoLidas})` : '';
  raiz.querySelector('.nt-marcar-todas').disabled = !totalNaoLidas;
  desenharTipos();

  const conteudo = raiz.querySelector('.nt-conteudo');
  const lista = visiveis();
  if (!lista.length) {
    conteudo.innerHTML = estadoVazio(filtro.leitura === 'nao_lidas' && !filtro.tipo
      ? { icone: 'check-circle', titulo: 'Não tem notificações por ler', texto: 'Quando houver novidades aparecem aqui e no sino da barra de topo.' }
      : notificacoes.length
        ? { icone: 'filtro', titulo: 'Nenhuma notificação com estes filtros', texto: 'Escolha outro tipo ou mostre todas.' }
        : { icone: 'sino', titulo: 'Ainda não recebeu notificações', texto: `As ${assuntos(['tarefas', 'encaminhamentos'], 'mensagens de assiduidade', 'avisos de Proteção Civil')} aparecem aqui.` });
    return;
  }

  // Agrupar por dia (a lista já vem da mais recente para a mais antiga)
  const grupos = [];
  for (const n of lista) {
    const dia = dataIso(paraData(n.criada_em) || new Date());
    let g = grupos[grupos.length - 1];
    if (!g || g.dia !== dia) { g = { dia, itens: [] }; grupos.push(g); }
    g.itens.push(n);
  }

  conteudo.innerHTML = html`${grupos.map((g) => html`
    <section aria-label="${rotuloDia(g.dia)}">
      <h3 class="nt-grupo-titulo">${rotuloDia(g.dia)} <span class="texto-fraco">· ${g.itens.length}</span></h3>
      <ul class="nt-lista">${g.itens.map(htmlNotificacao)}</ul>
    </section>`)}
    ${notificacoes.length >= LIMITE ? html`<p class="nt-rodape">A mostrar as ${LIMITE} notificações mais recentes.</p>` : ''}`;
  idsNovos.clear();
}

function htmlNotificacao(n) {
  const tipo = item('tipos_notificacao', n.tipo)?.rotulo || 'Notificação';
  const classes = ['nt-item', n.lida ? '' : 'nao-lida', n.urgente ? 'urgente' : '', idsNovos.has(n.id) ? 'nova' : ''].filter(Boolean).join(' ');
  return html`<li class="${classes}" data-id="${n.id}">
    <a class="nt-ligacao" href="${destino(n)}" data-notificacao="${n.id}">
      <span class="notificacao-icone tipo-${n.tipo}">${icone(n.urgente && n.tipo !== 'alerta' ? 'alerta-triangulo' : (ICONES[n.tipo] || 'sino'), 18)}</span>
      <span class="nt-texto">
        <span class="nt-titulo-linha">
          <span class="nt-titulo">${n.titulo}</span>
          ${n.urgente ? chip('Urgente', '#dc2626', { pequeno: true, icone: 'raio' }) : ''}
        </span>
        ${n.mensagem ? html`<span class="nt-mensagem">${n.mensagem}</span>` : ''}
        <span class="nt-meta"><span>${tipo}</span><span class="ponto-sep"></span><time title="${n.criada_em}">${formatarHora(n.criada_em)}</time><span class="ponto-sep"></span><span>${tempoRelativo(n.criada_em)}</span></span>
      </span>
    </a>
    ${n.lida ? '' : html`<span class="nt-ponto" aria-hidden="true"></span>
      <button type="button" class="btn-icone nt-marcar" data-marcar="${n.id}" title="Marcar como lida" aria-label="Marcar como lida">${icone('check', 16)}</button>`}
  </li>`;
}

function desenharTipos() {
  const contagem = new Map();
  const base = notificacoes.filter((n) => filtro.leitura === 'todas' || !n.lida);
  for (const n of base) contagem.set(n.tipo, (contagem.get(n.tipo) || 0) + 1);
  if (filtro.tipo && !contagem.has(filtro.tipo)) contagem.set(filtro.tipo, 0);
  const tipos = Object.keys(ICONES).filter((t) => contagem.has(t));
  raiz.querySelector('.nt-tipos').innerHTML = tipos.length > 1 || filtro.tipo ? html`
    <button type="button" class="chip-filtro" data-tipo="" aria-pressed="${String(!filtro.tipo)}">Todos os tipos <span class="contagem">${base.length}</span></button>
    ${tipos.map((t) => html`<button type="button" class="chip-filtro" data-tipo="${t}" aria-pressed="${String(filtro.tipo === t)}">${icone(ICONES[t], 14)}${item('tipos_notificacao', t)?.rotulo || t} <span class="contagem">${contagem.get(t)}</span></button>`)}` : '';
}

// =====================================================================================
// Ações
// =====================================================================================

async function aoClicar(ev) {
  const t = ev.target;
  const leitura = t.closest('[data-leitura]');
  if (leitura) {
    filtro.leitura = leitura.dataset.leitura;
    raiz.querySelectorAll('[data-leitura]').forEach((b) => b.setAttribute('aria-pressed', String(b === leitura)));
    history.replaceState(null, '', filtro.leitura === 'nao_lidas' ? '#/notificacoes?filtro=nao_lidas' : '#/notificacoes');
    desenhar();
    return;
  }
  const tipo = t.closest('[data-tipo]');
  if (tipo) { filtro.tipo = tipo.dataset.tipo === filtro.tipo ? '' : tipo.dataset.tipo; desenhar(); return; }
  if (t.closest('.nt-marcar-todas')) { marcarTodas(t.closest('.nt-marcar-todas')); return; }
  const marcar = t.closest('[data-marcar]');
  if (marcar) { ev.preventDefault(); await marcarLida(Number(marcar.dataset.marcar)); desenhar(); return; }
  const ligacao = t.closest('[data-notificacao]');
  if (ligacao) {
    ev.preventDefault();
    const n = notificacoes.find((x) => String(x.id) === ligacao.dataset.notificacao);
    if (!n) return;
    const alvo = destino(n);
    await marcarLida(n.id);
    if (alvo === '#/notificacoes' || alvo === location.hash) desenhar();
    else location.hash = alvo;
  }
}

async function marcarLida(id) {
  const n = notificacoes.find((x) => x.id === id);
  if (!n || n.lida) return;
  n.lida = 1;
  naoLidasServidor = Math.max(0, naoLidasServidor - 1);
  try {
    await api(`/notificacoes/${id}/lida`, { metodo: 'POST' });
  } catch { /* se falhar, a próxima atualização volta a mostrá-la por ler */ }
  atualizarContadores();
}

async function marcarTodas(botao) {
  botao.disabled = true;
  botao.classList.add('a-carregar');
  try {
    await api('/notificacoes/lidas', { metodo: 'POST' });
    notificacoes.forEach((n) => { n.lida = 1; });
    naoLidasServidor = 0;
    toast({ tipo: 'sucesso', mensagem: 'Todas as notificações foram marcadas como lidas.', duracao: 3000 });
    atualizarContadores();
  } catch (e) {
    toast({ tipo: 'erro', titulo: 'Não foi possível marcar como lidas', mensagem: e.mensagem || e.message });
  } finally {
    botao.classList.remove('a-carregar');
    desenhar();
  }
}
