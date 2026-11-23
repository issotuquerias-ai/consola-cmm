// =====================================================================================
// layout.js — a "casca" da consola: menu lateral, barra de topo, faixas e avisos em direto
// -------------------------------------------------------------------------------------
// • Menu lateral (spec 03 §4): primeiro o núcleo (Painel, Ocorrências), depois as «Extensões»
//   (mapa, obras, assiduidade, Proteção Civil), a Gestão e a Conta. Cada item aparece só se o
//   perfil tiver permissão e, nas extensões, se o módulo estiver ligado neste servidor
//   (constantes.modulos — ver CMM_MODULOS no servidor). Contadores (badges) nos itens.
// • Barra de topo: título da página, botão "Instalar aplicação", indicador da ligação
//   («Em tempo real», «Atualização automática» — o plano B do tempo-real.js — ou «Sem ligação»),
//   sino com as últimas 8 notificações e menu do utilizador.
// • Faixa global "AVISO <NÍVEL>" de Proteção Civil (GET /api/pc/estado → alertas_ativos), só com
//   a extensão da Proteção Civil ligada.
// • Faixa "Sem ligação ao servidor" quando a API não responde.
// • Eventos em tempo real (WebSocket ou plano B — as mensagens são as mesmas): toast + notificação
//   do sistema; janela bloqueante para avisos laranja/vermelho ("Tomei conhecimento") — também ao
//   entrar/recarregar, se ainda não foi confirmado (nunca a quem o emitiu); evento DOM
//   'cmm:atualizacao' para as páginas.
//
// API (usada pelo router, por app.js e pelas páginas):
//   montarShell() · desmontarShell() · novoContentorPagina() → div · marcarNavegacao(caminho)
//   definirTitulo(titulo, subtitulo)   — as páginas podem chamá-la para um título dinâmico
//   atualizarContadores()              — volta a pedir badges/sino/alertas (ex.: depois de uma ação)
//   ligarEventosTempoReal()            — chamada uma única vez por app.js
// =====================================================================================
import { api } from './api.js';
import { obterUtilizador, obterToken, limparSessao } from './sessao.js';
import {
  html, icone, toast, tempoRelativo, formatarHora, destinoNotificacao, notificacaoSistema,
  podeInstalar, instalar, aoMudarInstalacao, avatar, debounce, sigla,
} from './ui.js';
import { rotulo, cor, item, nomeCurtoFreguesia, moduloAtivo } from './constantes.js';
import * as tempoReal from './tempo-real.js';

// ---------- Itens do menu (visibilidade por permissão e, nas extensões, pelo módulo) ----------
// extensao: módulo a que o item pertence (só aparece com ele ligado neste servidor).
// "p.assiduidade !== false": uma sessão guardada antes desta versão ainda não tem a flag.
const MENU = [
  {
    grupo: '', itens: [
      { id: 'painel', href: '#/painel', rotulo: 'Painel', icone: 'painel' },
    ],
  },
  {
    grupo: 'Ocorrências', itens: [
      { id: 'ocorrencias', href: '#/ocorrencias', rotulo: 'Ocorrências', icone: 'caixa', contador: 'ocorrencias' },
      {
        id: 'nova', href: '#/ocorrencias/nova', icone: 'plus',
        rotulo: (p) => (p.receber_queixas ? 'Registar queixa' : 'Nova ocorrência'),
        visivel: (p) => p.receber_queixas || p.criar_ocorrencias,
      },
    ],
  },
  {
    grupo: 'Extensões', itens: [
      // unidades que trabalham sobretudo na rua, as chefias que as gerem e a Proteção Civil
      { id: 'mapa', href: '#/mapa', rotulo: 'Mapa do concelho', icone: 'mapa', extensao: 'mapa', visivel: (p) => p.ver_mapa },
      { id: 'obras', href: '#/obras', rotulo: 'Obras do concelho', icone: 'capacete', extensao: 'obras', visivel: (p) => p.ver_obras },
      { id: 'equipa', href: '#/equipa', rotulo: 'Equipa e assiduidade', icone: 'users', extensao: 'assiduidade', visivel: (p) => p.chefiar && p.assiduidade !== false },
      { id: 'assiduidade', href: '#/assiduidade', rotulo: 'A minha assiduidade', icone: 'calendario-check', extensao: 'assiduidade', visivel: (p) => p.assiduidade !== false },
      { id: 'protecao-civil', href: '#/protecao-civil', rotulo: 'Proteção Civil', icone: 'escudo-alerta', extensao: 'protecao_civil', visivel: (p) => p.protecao_civil, pc: true },
      { id: 'alertas', href: '#/alertas', rotulo: 'Alertas', icone: 'megafone', extensao: 'protecao_civil', contador: 'alertas' },
    ],
  },
  {
    grupo: 'Gestão', itens: [
      { id: 'visao-municipal', href: '#/visao-municipal', rotulo: 'Visão municipal', icone: 'globo', visivel: (p) => p.visao_global },
    ],
  },
  {
    grupo: 'Conta', itens: [
      { id: 'notificacoes', href: '#/notificacoes', rotulo: 'Notificações', icone: 'sino', contador: 'notificacoes' },
      { id: 'perfil', href: '#/perfil', rotulo: 'Perfil', icone: 'user-circle' },
    ],
  },
];

// Indicador da ligação na barra de topo (modo do tempo-real.js → texto e explicação)
const INDICADOR = {
  tempo_real: { texto: 'Em tempo real', titulo: 'Ligação em tempo real ao servidor (WebSocket)' },
  automatico: { texto: 'Atualização automática', titulo: 'Sem tempo real: a consola pergunta ao servidor de 15 em 15 segundos' },
  sem_ligacao: { texto: 'Sem ligação', titulo: 'O servidor não responde — a mostrar os últimos dados disponíveis' },
  a_ligar: { texto: 'A ligar…', titulo: 'A ligar ao servidor' },
  desligado: { texto: 'Sem ligação', titulo: 'Sem ligação ao servidor' },
};

const ICONE_NOTIFICACAO = {
  ocorrencia: 'caixa', tarefa: 'prancheta', alerta: 'megafone', assiduidade: 'calendario',
  obra: 'capacete', protecao_civil: 'escudo-alerta', sistema: 'info',
};

const PESO_NIVEL = { azul: 1, amarelo: 2, laranja: 3, vermelho: 4 };
const CHAVE_ALERTAS_VISTOS = 'cmm.alertas_vistos';

// ---------- Estado ----------
let shell = null;
let notificacoesCache = [];
let naoLidas = 0;
let cancelarInstalacao = null;

const $ = (seletor) => shell?.querySelector(seletor);

// Ouvintes globais (registados uma única vez): Esc e clique fora fecham os menus abertos
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') fecharMenusAbertos(); });
document.addEventListener('click', (ev) => { if (shell && !shell.contains(ev.target)) fecharMenusAbertos(); });

// =====================================================================================
// Montagem da casca
// =====================================================================================

function htmlMenu(utilizador) {
  const p = utilizador?.permissoes || {};
  return MENU.map((g) => {
    const itens = g.itens.filter((i) => (!i.extensao || moduloAtivo(i.extensao)) && (!i.visivel || i.visivel(p)));
    if (!itens.length) return '';
    return html`<div class="nav-grupo">
      ${g.grupo ? html`<p class="nav-grupo-titulo">${g.grupo}</p>` : ''}
      ${itens.map((i) => html`<a class="nav-item${i.pc ? ' pc' : ''}" href="${i.href}" data-nav="${i.id}">
        ${icone(i.icone, 18)}<span class="nav-rotulo">${typeof i.rotulo === 'function' ? i.rotulo(p) : i.rotulo}</span>
        ${i.contador ? html`<span class="nav-badge oculto" data-contador="${i.contador}"></span>` : ''}
      </a>`)}
    </div>`;
  });
}

/** Cria a casca (se ainda não existir). Chamada pelo router antes de cada página privada. */
export function montarShell() {
  if (shell && document.body.contains(shell)) return shell;
  const u = obterUtilizador() || {};
  const raiz = document.getElementById('app');
  const verAssiduidade = moduloAtivo('assiduidade') && u.permissoes?.assiduidade !== false;

  shell = document.createElement('div');
  shell.className = 'shell';
  shell.innerHTML = html`
    <aside class="barra-lateral" aria-label="Menu principal">
      <a class="marca" href="#/painel">
        <img src="/icons/emblema.svg" alt="" width="36" height="36">
        <span class="marca-texto"><strong>Consola CMM</strong><span>Simulação · Município do Montijo</span></span>
      </a>
      <div class="lateral-unidade" title="${u.unidade?.nome || ''}">
        ${sigla(u.unidade?.sigla || '—', '#1d5f99')}
        <span class="lateral-unidade-nome">${u.unidade?.nome || ''}</span>
      </div>
      <nav class="nav">${htmlMenu(u)}</nav>
      <div class="lateral-rodape">
        <button type="button" class="nav-item sair">${icone('sair', 18)}<span class="nav-rotulo">Terminar sessão</span></button>
        <p class="rodape-escolar">Projeto escolar (PAP) — simulação. Não é um sistema oficial do Município do Montijo.</p>
      </div>
    </aside>
    <div class="fundo-menu"></div>
    <div class="area-principal">
      <header class="barra-topo">
        <button type="button" class="btn-icone alternar-menu" aria-label="Abrir menu">${icone('menu', 20)}</button>
        <div class="topo-titulos">
          <h1 class="topo-titulo">Consola CMM</h1>
          <p class="topo-subtitulo oculto"></p>
        </div>
        <div class="topo-acoes">
          <button type="button" class="btn btn-secundario btn-pequeno botao-instalar oculto" aria-label="Instalar aplicação">${icone('instalar', 16)}<span class="botao-instalar-texto">Instalar aplicação</span></button>
          <span class="indicador-ligacao" data-ligado="false" data-modo="desligado" title="${INDICADOR.desligado.titulo}">
            <span class="indicador-ponto"></span><span class="indicador-texto">${INDICADOR.desligado.texto}</span>
          </span>
          <div class="sino-contentor">
            <button type="button" class="btn-icone sino" aria-label="Notificações" aria-haspopup="true" aria-expanded="false">
              ${icone('sino', 20)}<span class="sino-badge oculto"></span>
            </button>
            <div class="dropdown dropdown-notificacoes oculto" role="menu"></div>
          </div>
          <div class="utilizador-contentor">
            <button type="button" class="menu-utilizador" aria-haspopup="true" aria-expanded="false">
              ${avatar(u.nome, { tamanho: 32 })}
              <span class="menu-utilizador-texto">
                <span class="menu-utilizador-nome">${u.nome || ''}</span>
                <span class="menu-utilizador-perfil" title="${u.perfil_rotulo || ''}">${item('perfis', u.perfil)?.rotulo_curto || u.perfil_rotulo || ''}${u.unidade?.sigla ? ` · ${u.unidade.sigla}` : ''}</span>
              </span>
              ${icone('chevron-baixo', 16)}
            </button>
            <div class="dropdown dropdown-utilizador oculto" role="menu">
              <div class="dropdown-cabecalho-utilizador">
                <strong>${u.nome || ''}</strong>
                <span>${u.cargo || ''}</span>
                <span class="texto-suave">N.º ${u.numero_mecanografico || '—'} · ${u.unidade?.sigla || ''}</span>
              </div>
              <a class="dropdown-item" href="#/perfil" role="menuitem">${icone('user-circle', 16)}O meu perfil</a>
              ${verAssiduidade ? html`<a class="dropdown-item" href="#/assiduidade" role="menuitem">${icone('calendario-check', 16)}A minha assiduidade</a>` : ''}
              <button type="button" class="dropdown-item perigo sair" role="menuitem">${icone('sair', 16)}Terminar sessão</button>
            </div>
          </div>
        </div>
      </header>
      <div class="faixa faixa-offline oculto" role="status">${icone('wifi-off', 16)}<span>Sem ligação ao servidor — a mostrar os últimos dados disponíveis.</span></div>
      <div class="faixa faixa-alerta oculto" role="alert"></div>
      <main class="conteudo" id="conteudo" tabindex="-1"></main>
    </div>`;
  raiz.replaceChildren(shell);

  ligarEventosShell();
  // Garante a ligação em tempo real (não faz nada se já estiver ligada com o mesmo token).
  // Útil quando a sessão foi criada noutro separador ou injetada pelos testes automáticos.
  tempoReal.ligar(obterToken());
  atualizarIndicador(tempoReal.modoAtual());
  atualizarBotaoInstalar();
  cancelarInstalacao = aoMudarInstalacao(atualizarBotaoInstalar);
  atualizarContadores();
  return shell;
}

/** Remove a casca (ex.: ao voltar ao ecrã de login) */
export function desmontarShell() {
  cancelarInstalacao?.();
  cancelarInstalacao = null;
  avisosGravesPendentes = [];
  document.querySelector('.sobreposicao-alerta')?.remove();
  shell?.remove();
  shell = null;
  notificacoesCache = [];
  naoLidas = 0;
}

/** Cria (e devolve) um contentor novo e vazio para a página que vai ser mostrada */
export function novoContentorPagina() {
  const main = $('.conteudo');
  const pagina = document.createElement('div');
  pagina.className = 'pagina';
  main.replaceChildren(pagina);
  fecharMenusAbertos();
  shell.classList.remove('menu-aberto');
  return pagina;
}

/** Marca o item do menu correspondente ao caminho atual ('/ocorrencias/42' → Ocorrências) */
export function marcarNavegacao(caminho) {
  if (!shell) return;
  let melhor = null;
  shell.querySelectorAll('.nav-item[data-nav]').forEach((a) => {
    const alvo = a.getAttribute('href').replace(/^#/, '');
    const corresponde = caminho === alvo || caminho.startsWith(`${alvo}/`);
    if (corresponde && (!melhor || alvo.length > melhor.alvo.length)) melhor = { a, alvo };
  });
  // '/ocorrencias/nova' tem item próprio; '/ocorrencias/42' fica em "Ocorrências"
  shell.querySelectorAll('.nav-item[data-nav]').forEach((a) => {
    const ativo = melhor?.a === a;
    a.classList.toggle('ativo', ativo);
    if (ativo) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

/** Título (e subtítulo opcional) na barra de topo + título da janela */
export function definirTitulo(titulo, subtitulo = '') {
  document.title = `${titulo} · Consola CMM`;
  if (!shell) return;
  $('.topo-titulo').textContent = titulo;
  const sub = $('.topo-subtitulo');
  sub.textContent = subtitulo || '';
  sub.classList.toggle('oculto', !subtitulo);
}

// =====================================================================================
// Eventos da casca (menus, sino, sair, instalar)
// =====================================================================================

function fecharMenusAbertos(exceto) {
  shell?.querySelectorAll('.dropdown:not(.oculto)').forEach((d) => {
    if (d === exceto) return;
    d.classList.add('oculto');
    d.previousElementSibling?.setAttribute('aria-expanded', 'false');
  });
}

function alternarDropdown(botao, dropdown) {
  const abrir = dropdown.classList.contains('oculto');
  fecharMenusAbertos(dropdown);
  dropdown.classList.toggle('oculto', !abrir);
  botao.setAttribute('aria-expanded', String(abrir));
  return abrir;
}

async function terminarSessao() {
  // Desligar já o tempo real: ao terminar a sessão, o servidor fecha esta ligação (código 4001) e,
  // se ela ainda estivesse aberta, o separador tomava esse fecho por uma sessão expirada (pedia
  // /auth/eu → 401 e mostrava «A sua sessão expirou.» por cima de «Sessão terminada.»).
  tempoReal.desligar();
  try { await api('/auth/sair', { metodo: 'POST' }); } catch { /* mesmo sem servidor, sai localmente */ }
  limparSessao();
  location.hash = '#/login';
  toast({ mensagem: 'Sessão terminada.', tipo: 'sucesso', duracao: 3000 });
}

function ligarEventosShell() {
  const sino = $('.sino');
  const dropNotif = $('.dropdown-notificacoes');
  sino.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (alternarDropdown(sino, dropNotif)) {
      desenharDropdownNotificacoes();
      carregarNotificacoes().then(desenharDropdownNotificacoes);
    }
  });
  const botaoUtilizador = $('.menu-utilizador');
  const dropUtilizador = $('.dropdown-utilizador');
  botaoUtilizador.addEventListener('click', (ev) => { ev.stopPropagation(); alternarDropdown(botaoUtilizador, dropUtilizador); });

  shell.addEventListener('click', (ev) => {
    if (ev.target.closest('.sair')) { ev.preventDefault(); terminarSessao(); return; }
    if (!ev.target.closest('.dropdown')) fecharMenusAbertos();
    else if (ev.target.closest('a.dropdown-item')) fecharMenusAbertos();
    if (ev.target.closest('.nav-item')) shell.classList.remove('menu-aberto');
  });

  $('.alternar-menu').addEventListener('click', () => shell.classList.toggle('menu-aberto'));
  $('.fundo-menu').addEventListener('click', () => shell.classList.remove('menu-aberto'));
  $('.botao-instalar').addEventListener('click', () => instalar());

  // Clique numa notificação do dropdown
  dropNotif.addEventListener('click', async (ev) => {
    const todas = ev.target.closest('[data-acao="marcar-todas"]');
    if (todas) {
      ev.stopPropagation();
      try { await api('/notificacoes/lidas', { metodo: 'POST' }); } catch { /* ignorar */ }
      notificacoesCache.forEach((n) => { n.lida = 1; });
      naoLidas = 0;
      atualizarBadges({ notificacoes: 0 });
      desenharDropdownNotificacoes();
      return;
    }
    const linha = ev.target.closest('[data-notificacao]');
    if (!linha) return;
    ev.preventDefault();
    const n = notificacoesCache.find((x) => String(x.id) === linha.dataset.notificacao);
    fecharMenusAbertos();
    if (n) abrirNotificacao(n);
  });
}

function atualizarBotaoInstalar() {
  $('.botao-instalar')?.classList.toggle('oculto', !podeInstalar());
}

// modo: 'tempo_real' (verde) · 'automatico' (âmbar — plano B) · 'sem_ligacao' / 'a_ligar' / 'desligado' (cinzento)
function atualizarIndicador(modo) {
  const ind = $('.indicador-ligacao');
  if (!ind) return;
  const info = INDICADOR[modo] || INDICADOR.desligado;
  ind.dataset.ligado = String(modo === 'tempo_real');
  ind.dataset.modo = modo;
  ind.title = info.titulo;
  ind.querySelector('.indicador-texto').textContent = info.texto;
}

// =====================================================================================
// Notificações (sino)
// =====================================================================================

async function carregarNotificacoes() {
  try {
    const r = await api('/notificacoes?limite=8');
    notificacoesCache = r?.notificacoes || [];
    naoLidas = Number(r?.nao_lidas) || 0;
    atualizarBadges({ notificacoes: naoLidas });
  } catch { /* rota ainda não disponível ou sem ligação: manter o que havia */ }
}

function desenharDropdownNotificacoes() {
  const drop = $('.dropdown-notificacoes');
  if (!drop) return;
  const lista = notificacoesCache.slice(0, 8);
  drop.innerHTML = html`
    <div class="dropdown-cabecalho">
      <strong>Notificações</strong>
      ${naoLidas ? html`<button type="button" class="link-botao" data-acao="marcar-todas">Marcar todas como lidas</button>` : ''}
    </div>
    <div class="dropdown-lista">
      ${lista.length ? lista.map((n) => html`
        <a href="${destinoNotificacao(n)}" class="notificacao-item${n.lida ? '' : ' nao-lida'}${n.urgente ? ' urgente' : ''}" data-notificacao="${n.id}" role="menuitem">
          <span class="notificacao-icone tipo-${n.tipo}">${icone(ICONE_NOTIFICACAO[n.tipo] || 'sino', 16)}</span>
          <span class="notificacao-texto">
            <span class="notificacao-titulo">${n.titulo}</span>
            ${n.mensagem ? html`<span class="notificacao-mensagem">${n.mensagem}</span>` : ''}
            <span class="notificacao-quando">${tempoRelativo(n.criada_em)}</span>
          </span>
        </a>`) : html`<div class="dropdown-vazio">${icone('sino', 22)}<span>Sem notificações.</span></div>`}
    </div>
    <a class="dropdown-rodape" href="#/notificacoes">Ver todas as notificações ${icone('seta-direita', 14)}</a>`;
}

async function abrirNotificacao(n) {
  if (!n.lida) {
    n.lida = 1;
    naoLidas = Math.max(0, naoLidas - 1);
    atualizarBadges({ notificacoes: naoLidas });
    api(`/notificacoes/${n.id}/lida`, { metodo: 'POST' }).catch(() => {});
  }
  location.hash = destinoNotificacao(n);
}

// =====================================================================================
// Contadores (badges) e faixa de alertas
// =====================================================================================

function atualizarBadges(valores) {
  if (!shell) return;
  for (const [nome, valor] of Object.entries(valores)) {
    const n = Number(valor) || 0;
    shell.querySelectorAll(`[data-contador="${nome}"]`).forEach((b) => {
      b.textContent = n > 99 ? '99+' : String(n);
      b.classList.toggle('oculto', n === 0);
    });
    if (nome === 'notificacoes') {
      const s = $('.sino-badge');
      s.textContent = n > 99 ? '99+' : String(n);
      s.classList.toggle('oculto', n === 0);
    }
  }
}

let aAtualizar = false;
let pendente = false;

/** Volta a pedir ao servidor os contadores do menu, as notificações do sino e os alertas ativos */
export async function atualizarContadores() {
  if (!shell) return;
  if (aAtualizar) { pendente = true; return; }
  aAtualizar = true;
  try {
    const p = obterUtilizador()?.permissoes || {};
    // Proteção Civil desligada neste servidor: nem faixa, nem contador, nem janela de avisos
    const comPc = moduloAtivo('protecao_civil');
    const [painel, , estadoPc] = await Promise.allSettled([api('/painel'), carregarNotificacoes(), comPc ? api('/pc/estado') : null]);
    if (painel.status === 'fulfilled' && painel.value?.ocorrencias) {
      const o = painel.value.ocorrencias;
      const valor = p.receber_queixas ? o.triagem : p.chefiar ? o.caixa : o.minhas_tarefas;
      atualizarBadges({ ocorrencias: valor });
    }
    let alertas = null;
    if (!comPc) alertas = [];
    else if (estadoPc.status === 'fulfilled') alertas = estadoPc.value?.alertas_ativos || [];
    else if (painel.status === 'fulfilled') alertas = painel.value?.alertas_ativos || null;
    if (alertas) {
      atualizarBadges({ alertas: alertas.length });
      desenharFaixaAlerta(alertas);
      // Ao entrar / recarregar: avisos laranja/vermelho em vigor que ainda não confirmou
      verificarAvisosGraves(alertas);
    }
  } finally {
    aAtualizar = false;
    if (pendente) { pendente = false; atualizarContadoresAdiado(); }
  }
}
const atualizarContadoresAdiado = debounce(atualizarContadores, 800);

function desenharFaixaAlerta(alertas) {
  const faixa = $('.faixa-alerta');
  if (!faixa) return;
  if (!alertas.length) { faixa.classList.add('oculto'); faixa.innerHTML = ''; return; }
  const ordenados = [...alertas].sort((a, b) => (PESO_NIVEL[b.nivel] || 0) - (PESO_NIVEL[a.nivel] || 0));
  const a = ordenados[0];
  const freguesias = (a.freguesias || []).map(nomeCurtoFreguesia).join(', ');
  faixa.className = `faixa faixa-alerta nivel-${a.nivel}`;
  faixa.style.setProperty('--nivel-cor', cor('niveis_alerta', a.nivel));
  faixa.innerHTML = html`
    ${icone('megafone', 18)}
    <span class="faixa-alerta-texto"><strong>AVISO ${String(a.nivel || '').toUpperCase()}</strong> · ${a.titulo}${freguesias ? html` · ${freguesias}` : ''}</span>
    <span class="faixa-simulacao">EXERCÍCIO</span>${ordenados.length > 1 ? html`<span class="faixa-mais">+${ordenados.length - 1} ${ordenados.length === 2 ? 'outro' : 'outros'}</span>` : ''}
    <a class="faixa-link" href="#/alertas">Ver detalhes ${icone('seta-direita', 14)}</a>`;
}

// =====================================================================================
// Janela bloqueante para avisos laranja / vermelho
// =====================================================================================

// Aparece (1) em tempo real quando é emitido um aviso laranja/vermelho e (2) ao entrar ou
// recarregar a consola, para os avisos graves em vigor que a pessoa ainda não confirmou.
// Nunca aparece a quem emitiu o aviso. "Tomei conhecimento" fica guardado neste computador,
// por pessoa (localStorage), para não voltar a aparecer.
const NIVEIS_GRAVES = ['laranja', 'vermelho'];
let avisosGravesPendentes = [];      // avisos graves em vigor ainda por confirmar (mais graves primeiro)

function chaveAlertasVistos() {
  return `${CHAVE_ALERTAS_VISTOS}.${obterUtilizador()?.id ?? 'anonimo'}`;
}

function alertasVistos() {
  try { return JSON.parse(localStorage.getItem(chaveAlertasVistos())) || []; } catch { return []; }
}

const jaVisto = (id) => alertasVistos().some((x) => String(x) === String(id));

function marcarAlertaVisto(id) {
  const vistos = alertasVistos().filter((x) => String(x) !== String(id));
  vistos.push(id);
  try { localStorage.setItem(chaveAlertasVistos(), JSON.stringify(vistos.slice(-50))); } catch { /* sem storage */ }
}

const emitidoPorMim = (alerta) => alerta?.emitido_por != null && String(alerta.emitido_por) === String(obterUtilizador()?.id);

/** Guarda os avisos graves por confirmar e mostra o primeiro (se ainda não houver janela aberta) */
function verificarAvisosGraves(alertas) {
  avisosGravesPendentes = (alertas || [])
    .filter((a) => NIVEIS_GRAVES.includes(a.nivel) && a.estado !== 'terminado' && !emitidoPorMim(a) && !jaVisto(a.id))
    .sort((a, b) => (PESO_NIVEL[b.nivel] || 0) - (PESO_NIVEL[a.nivel] || 0));
  mostrarProximoAvisoGrave();
}

function mostrarProximoAvisoGrave() {
  if (!shell || document.querySelector('.sobreposicao-alerta')) return;
  const proximo = avisosGravesPendentes.find((a) => !jaVisto(a.id));
  if (proximo) mostrarSobreposicaoAlerta(proximo);
}

function mostrarSobreposicaoAlerta(alerta) {
  if (!alerta || jaVisto(alerta.id)) return;
  const aberta = document.querySelector('.sobreposicao-alerta');
  if (aberta && aberta.dataset.alerta === String(alerta.id)) return;
  aberta?.remove();          // um aviso novo substitui o que estava aberto (esse volta a aparecer depois)
  const corNivel = cor('niveis_alerta', alerta.nivel);
  const medidas = String(alerta.medidas || '').split('\n').map((m) => m.trim()).filter(Boolean);
  const freguesias = (alerta.freguesias || []).map(nomeCurtoFreguesia).join(', ');
  const tipoAviso = item('tipos_aviso', alerta.tipo_aviso)?.rotulo || (alerta.tipo_aviso === 'acao' ? 'Aviso de ação' : 'Aviso preventivo');

  const camada = document.createElement('div');
  camada.className = `sobreposicao-alerta nivel-${alerta.nivel}`;
  camada.dataset.alerta = String(alerta.id);
  camada.style.setProperty('--nivel-cor', corNivel);
  camada.setAttribute('role', 'alertdialog');
  camada.setAttribute('aria-modal', 'true');
  camada.setAttribute('aria-labelledby', 'alerta-sobreposicao-titulo');
  camada.innerHTML = html`
    <div class="sa-caixa">
      <div class="sa-topo">
        <span class="sa-icone">${icone('sirene', 30)}</span>
        <div>
          <p class="sa-exercicio">EXERCÍCIO — Proteção Civil do Montijo (simulação)</p>
          <p class="sa-nivel">AVISO ${String(alerta.nivel || '').toUpperCase()} · ${tipoAviso}</p>
        </div>
      </div>
      <div class="sa-corpo">
        <p class="sa-risco">${icone('alerta-triangulo', 16)}${rotulo('riscos', alerta.tipo_risco)}${freguesias ? html` · ${freguesias}` : ''}</p>
        <h2 class="sa-titulo" id="alerta-sobreposicao-titulo">${alerta.titulo}</h2>
        <p class="sa-mensagem">${alerta.mensagem}</p>
        ${medidas.length ? html`<div class="sa-medidas"><p class="sa-medidas-titulo">Medidas de autoproteção</p>
          <ul>${medidas.map((m) => html`<li>${icone('check', 15)}<span>${m}</span></li>`)}</ul></div>` : ''}
        <p class="sa-meta">${alerta.codigo || ''}${alerta.emitido_por_cargo ? html` · Emitido por: ${alerta.emitido_por_cargo}` : ''}${alerta.emitido_em ? html` às ${formatarHora(alerta.emitido_em)}` : ''}</p>
      </div>
      <div class="sa-acoes">
        <a class="btn btn-secundario" href="#/alertas">Ver detalhes</a>
        <button type="button" class="btn btn-primario sa-confirmar">${icone('check', 16)}Tomei conhecimento</button>
      </div>
    </div>`;
  const fechar = () => {
    marcarAlertaVisto(alerta.id);
    camada.classList.add('a-fechar');
    setTimeout(() => {
      camada.remove();
      mostrarProximoAvisoGrave();      // havia outro aviso grave por confirmar?
    }, 180);
  };
  camada.querySelector('.sa-confirmar').addEventListener('click', fechar);
  camada.querySelector('a.btn').addEventListener('click', fechar);
  document.body.append(camada);
  setTimeout(() => camada.querySelector('.sa-confirmar').focus(), 50);
}

// =====================================================================================
// Tempo real
// =====================================================================================

function avisarPaginas(recurso, id = null) {
  window.dispatchEvent(new CustomEvent('cmm:atualizacao', { detail: { recurso, id } }));
}

function aoReceberNotificacao({ notificacao: n }) {
  if (!n) return;
  notificacoesCache = [n, ...notificacoesCache.filter((x) => x.id !== n.id)].slice(0, 20);
  if (!n.lida) naoLidas++;
  atualizarBadges({ notificacoes: naoLidas });
  if (shell && !$('.dropdown-notificacoes').classList.contains('oculto')) desenharDropdownNotificacoes();

  // Avisos laranja/vermelho já mostram a janela bloqueante — não repetir com um toast
  const avisoGrave = n.tipo === 'alerta' && n.urgente;
  if (!avisoGrave) {
    toast({
      titulo: n.titulo, mensagem: n.mensagem,
      tipo: n.tipo === 'alerta' ? 'alerta' : n.urgente ? 'aviso' : 'info',
      urgente: Boolean(n.urgente),
      acao: { texto: 'Abrir', aoClicar: () => abrirNotificacao(n) },
    });
  }
  if (document.hidden) {
    notificacaoSistema(n.titulo, { corpo: n.mensagem || '', url: `/${destinoNotificacao(n)}`, urgente: Boolean(n.urgente), etiqueta: `cmm-${n.id}` });
  }
  atualizarContadoresAdiado();
}

let eventosLigados = false;

/** Liga os eventos do WebSocket à interface (chamada uma única vez por app.js) */
export function ligarEventosTempoReal() {
  if (eventosLigados) return;
  eventosLigados = true;

  tempoReal.on('estado', ({ modo }) => atualizarIndicador(modo));
  tempoReal.on('notificacao', aoReceberNotificacao);
  tempoReal.on('alerta', ({ acao, alerta }) => {
    // A janela bloqueante não aparece a quem emitiu o aviso (fica só com a faixa)
    if (acao === 'emitido' && NIVEIS_GRAVES.includes(alerta?.nivel) && shell && !emitidoPorMim(alerta)) mostrarSobreposicaoAlerta(alerta);
    atualizarContadoresAdiado();
    avisarPaginas('alerta', alerta?.id ?? null);
  });
  tempoReal.on('pc_evento', ({ evento }) => {
    atualizarContadoresAdiado();
    avisarPaginas('pc', evento?.id ?? null);
  });
  tempoReal.on('atualizacao', ({ recurso, id }) => {
    avisarPaginas(recurso, id ?? null);
    atualizarContadoresAdiado();
  });

  // Faixa "Sem ligação ao servidor"
  window.addEventListener('cmm:ligacao', (ev) => $('.faixa-offline')?.classList.toggle('oculto', ev.detail.online));
  window.addEventListener('offline', () => $('.faixa-offline')?.classList.remove('oculto'));
}

// Só para depuração/testes automáticos (ex.: mostrar a janela de alerta sem servidor)
export const _interno = { mostrarSobreposicaoAlerta, desenharFaixaAlerta, verificarAvisosGraves };
