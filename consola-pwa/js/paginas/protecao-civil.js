// =====================================================================================
// paginas/protecao-civil.js — Proteção Civil: "Sala de Operações" (#/protecao-civil)
// -------------------------------------------------------------------------------------
// Área dedicada aos cargos REAIS da proteção civil municipal (Presidente da Câmara,
// Vereador(a) com o pelouro, Coordenador(a) Municipal, técnicos do SMPC) onde se SIMULAM
// avisos e decisões municipais. TUDO é um EXERCÍCIO (marca visível em todos os elementos).
//
// Estrutura do ecrã:
//   1. Faixa escura "SALA DE OPERAÇÕES — EXERCÍCIO" com o cargo de quem está ligado e relógio;
//   2. Estado do concelho (8 cartões: situação municipal, PMEPC, CCOM, EPM, EPE, PIR, IPMA, avisos);
//   3. Avisos à população em vigor + mapa das 5 freguesias (concelho descontínuo Oeste/Este),
//      com ligação ao «Mapa do concelho» (#/mapa: as ocorrências de todo o concelho);
//   4. Separadores: Avisos à população · Decisões municipais · Entradas externas ·
//      Registo de eventos · Cargos e competências  (?separador=… no endereço).
// Cada secção vive num módulo próprio em paginas/pc/. Esta página carrega os dados,
// distribui-os pelas secções e volta a desenhar quando o servidor avisa (tempo real).
// API: GET /api/pc/estado, /alertas?estado=todos, /avisos-meteo?todos=1, /eventos, /cargos,
//      /contactos, /modelos (spec 02 §6.6).
// =====================================================================================
import { api } from '../api.js';
import { html, icone, el, aoAtualizar, intervaloPagina, formatarDataLonga, abas, pluralizar } from '../ui.js';
import { item } from '../constantes.js';
import { atualizarContadores, definirTitulo } from '../layout.js';
import {
  utilizador, pode, tagExercicio, corNivel, nivelMaisAlto, nomeNivel, dataHoraCurta, textoFreguesias,
} from './pc/comum.js';
import { montarAvisos, desenharRascunhos, desenharAtivos } from './pc/avisos.js';
import { desenharDecisoes } from './pc/decisoes.js';
import { montarExternos, desenharExternos } from './pc/externos.js';
import { desenharRegisto, desenharCargos } from './pc/registo.js';
import { montarMapa, htmlLegendaMapa } from './pc/mapa.js';

const SEPARADORES = [
  { id: 'avisos', rotulo: 'Avisos à população', icone: 'megafone' },
  { id: 'decisoes', rotulo: 'Decisões municipais', icone: 'balanca' },
  { id: 'externos', rotulo: 'Entradas externas', icone: 'chuva' },
  { id: 'registo', rotulo: 'Registo de eventos', icone: 'historico' },
  { id: 'cargos', rotulo: 'Cargos e competências', icone: 'users' },
];

let raiz = null;
let ctx = null;
let mapa = null;
let separador = 'avisos';

// Folha de estilos própria desta página (acrescentada uma única vez ao <head>)
function carregarEstilos() {
  if (document.querySelector('link[data-css="protecao-civil"]')) return Promise.resolve();
  return new Promise((resolver) => {
    const link = el('link', { rel: 'stylesheet', href: '/css/paginas/protecao-civil.css', 'data-css': 'protecao-civil' });
    link.addEventListener('load', resolver);
    link.addEventListener('error', resolver);
    document.head.append(link);
    setTimeout(resolver, 1500);   // nunca bloquear a página por causa do CSS
  });
}

const separadorValido = (id) => (SEPARADORES.some((s) => s.id === id) ? id : 'avisos');

export async function render(contentor, params = {}) {
  raiz = contentor;
  separador = separadorValido(params.query?.separador);
  ctx = { dados: {}, estaticos: false, filtroRegisto: 'todos', aposAcao };
  await carregarEstilos();
  if (!raiz) return;

  const u = utilizador();
  definirTitulo('Proteção Civil — Sala de Operações', 'EXERCÍCIO · simulação');
  contentor.innerHTML = html`
    <div class="pc-sala">
      <header class="faixa-sala-operacoes pc-faixa">
        <span class="pc-faixa-icone">${icone('sirene', 24)}</span>
        <div class="pc-faixa-textos">
          <p class="pc-faixa-titulo">Sala de Operações — Exercício</p>
          <p class="pc-faixa-cargo"><span class="pc-faixa-nome">${u.nome || ''}</span> · <strong>${u.perfil_rotulo || u.cargo || ''}</strong><span class="pc-faixa-base"></span></p>
        </div>
        <div class="pc-relogio" aria-live="off">
          <span class="pc-relogio-hora">--:--:--</span>
          <span class="pc-relogio-data">${formatarDataLonga(new Date())}</span>
        </div>
        ${tagExercicio()}
      </header>
      <div class="pc-aviso-servidor"></div>

      <div class="pc-estado-cabecalho">
        <h2 class="pc-seccao-titulo">${icone('painel', 16)}Estado do concelho</h2>
        <span class="texto-suave texto-pequeno pc-atualizado"></span>
      </div>
      <div class="pc-estado-grelha"></div>

      <div class="pc-topo">
        <section class="cartao pc-cartao-ativos">
          <div class="cartao-cabecalho">
            <div><h3 class="cartao-titulo">${icone('megafone', 18)}Avisos à população em vigor</h3>
              <p class="cartao-subtitulo">Avisos de proteção civil emitidos e ainda não terminados (DL n.º 2/2019).</p></div>
            ${tagExercicio()}
          </div>
          <div class="pc-ativos"></div>
        </section>
        <section class="cartao pc-cartao-mapa">
          <div class="cartao-cabecalho">
            <div><h3 class="cartao-titulo">${icone('mapa', 18)}Concelho do Montijo</h3>
              <p class="cartao-subtitulo">Concelho descontínuo: Oeste (≈ 90 % da população) e Este (≈ 83 % da área).</p></div>
            ${tagExercicio()}
          </div>
          <div class="pc-mapa-corpo">
            <div class="mapa pc-mapa"></div>
            <div class="pc-mapa-lado"></div>
            ${pode('ver_mapa') ? html`<a class="link-acao pc-mapa-ligacao" href="#/mapa">${icone('mapa', 14)}Ver as ocorrências no Mapa do concelho ${icone('seta-direita', 14)}</a>` : ''}
          </div>
        </section>
      </div>

      <div class="pc-separadores-barra">
        ${abas(SEPARADORES.map((s) => ({ ...s, contador: s.id === 'avisos' ? 0 : null })), separador, { classe: 'pc-separadores' })}
        <a class="btn btn-secundario btn-pequeno pc-nova-oc" href="#/ocorrencias/nova" title="Registar uma ocorrência de proteção civil (PC-…)">${icone('plus', 15)}<span>Nova ocorrência de proteção civil</span></a>
      </div>
      ${SEPARADORES.map((s) => html`<div class="pc-painel-separador${s.id === separador ? '' : ' oculto'}" data-separador="${s.id}" role="tabpanel"></div>`)}
    </div>`;

  // Relógio da sala (atualiza a cada segundo; parado automaticamente ao sair da página)
  const hora = contentor.querySelector('.pc-relogio-hora');
  const tic = () => { hora.textContent = new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); };
  tic();
  intervaloPagina(tic, 1000);

  // Separadores
  contentor.querySelector('.pc-separadores').addEventListener('click', (ev) => {
    const b = ev.target.closest('.aba');
    if (b) mudarSeparador(b.dataset.aba, true);
  });
  // Cartões de estado levam ao separador correspondente
  contentor.querySelector('.pc-estado-grelha').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ir]');
    if (!b) return;
    mudarSeparador(b.dataset.ir, true);
    contentor.querySelector('.pc-separadores-barra').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  await carregar();
  if (!raiz) return;

  // Partes desenhadas uma única vez (formulários): não perdem o que se está a escrever
  montarAvisos(painel('avisos'), ctx);
  montarExternos(painel('externos'), ctx);
  desenhar();

  // Mapa (Leaflet carrega em segundo plano)
  montarMapa(contentor.querySelector('.pc-mapa')).then((m) => {
    if (!raiz) return;
    mapa = m;
    mapa.atualizar(ctx.dados.estado?.alertas_ativos || []);
  });

  // Tempo real: decisões, avisos e entradas externas feitas noutros postos
  aoAtualizar(['pc', 'alerta'], () => carregar().then((ok) => { if (ok) desenhar(); }));
}

export function aoMudarParametros(params = {}) {
  if (raiz) mudarSeparador(separadorValido(params.query?.separador), false);
}

export function destruir() {
  raiz = null;
  ctx = null;
  mapa = null;
}

const painel = (id) => raiz.querySelector(`.pc-painel-separador[data-separador="${id}"]`);

function mudarSeparador(id, atualizarEndereco) {
  separador = separadorValido(id);
  raiz.querySelectorAll('.pc-painel-separador').forEach((p) => p.classList.toggle('oculto', p.dataset.separador !== separador));
  raiz.querySelectorAll('.pc-separadores .aba').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.aba === separador)));
  if (atualizarEndereco) {
    history.replaceState(null, '', separador === 'avisos' ? '#/protecao-civil' : `#/protecao-civil?separador=${separador}`);
  }
}

// Depois de uma ação: recarregar esta página e os contadores/faixa global
async function aposAcao() {
  const ok = await carregar();
  if (ok) desenhar();
  atualizarContadores();
}

// ---------------------------------------------------------------------------------
// Dados
// ---------------------------------------------------------------------------------
async function carregar() {
  const pedidos = {
    estado: api('/pc/estado'),
    alertas: api('/pc/alertas?estado=todos&limite=200'),
    meteo: api('/pc/avisos-meteo?todos=1'),
    eventos: api('/pc/eventos?limite=100'),
  };
  if (!ctx.estaticos) {
    pedidos.cargos = api('/pc/cargos');
    pedidos.contactos = api('/pc/contactos');
    pedidos.modelos = api('/pc/modelos');
  }
  const chaves = Object.keys(pedidos);
  const respostas = await Promise.allSettled(Object.values(pedidos));
  if (!raiz || !ctx) return false;

  const campo = { alertas: 'alertas', meteo: 'avisos', eventos: 'eventos', cargos: 'cargos', contactos: 'contactos', modelos: 'modelos' };
  let erro = null;
  chaves.forEach((k, i) => {
    const r = respostas[i];
    if (r.status === 'fulfilled') ctx.dados[k] = k === 'estado' ? r.value : r.value?.[campo[k]];
    else if (!erro || k === 'estado') erro = r.reason;
  });
  if (['cargos', 'contactos', 'modelos'].every((k) => ctx.dados[k])) ctx.estaticos = true;
  ctx.erro = respostas[0].status === 'rejected' ? respostas[0].reason : null;
  ctx.atualizadoEm = new Date();
  return true;
}

// ---------------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------------
function desenhar() {
  if (!raiz) return;
  desenharAvisoServidor();
  desenharFaixaCargo();
  desenharEstado();
  desenharAtivos(raiz.querySelector('.pc-ativos'), ctx);
  raiz.querySelector('.pc-mapa-lado').innerHTML = htmlLegendaMapa(ctx.dados.estado?.alertas_ativos || []);
  mapa?.atualizar(ctx.dados.estado?.alertas_ativos || []);
  desenharRascunhos(painel('avisos'), ctx);
  desenharDecisoes(painel('decisoes'), ctx);
  desenharExternos(painel('externos'), ctx);
  desenharRegisto(painel('registo'), ctx, ctx.filtroRegisto);
  desenharCargos(painel('cargos'), ctx);

  // contador de rascunhos no separador "Avisos à população"
  const contador = raiz.querySelector('.pc-separadores .aba[data-aba="avisos"] .aba-contador');
  const n = Number(ctx.dados.estado?.rascunhos) || 0;
  if (contador) { contador.textContent = String(n); contador.classList.toggle('oculto', !n); contador.title = `${n} a aguardar validação`; }
  raiz.querySelector('.pc-atualizado').textContent = `Atualizado às ${ctx.atualizadoEm.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', second: '2-digit' })} · em tempo real`;
}

function desenharAvisoServidor() {
  const caixa = raiz.querySelector('.pc-aviso-servidor');
  const e = ctx.erro;
  if (!e) { caixa.innerHTML = ''; return; }
  const texto = e.estado === 0 ? 'Sem ligação ao servidor — a mostrar os últimos dados disponíveis.'
    : e.estado === 404 ? 'O servidor ainda não disponibiliza a API da Proteção Civil (/api/pc).'
      : (e.mensagem || 'Não foi possível obter o estado da Proteção Civil.');
  caixa.innerHTML = html`<div class="banner banner-aviso">${icone('alerta-triangulo', 18)}<span>${texto}</span></div>`;
}

// Cargo + base legal de quem está ligado (da lista de cargos do servidor)
function desenharFaixaCargo() {
  const u = utilizador();
  const cargo = (ctx.dados.cargos || []).find((c) => c.perfil === u.perfil);
  const base = cargo?.base_legal || item('perfis', u.perfil)?.descricao || '';
  raiz.querySelector('.pc-faixa-base').innerHTML = base ? html`<span class="pc-faixa-sep"> · </span>${icone('balanca', 13)}${base}` : '';
}

function desenharEstado() {
  const grelha = raiz.querySelector('.pc-estado-grelha');
  if (!ctx.dados.estado) {                     // ainda sem dados do servidor: não mostrar "Normalidade" por engano
    grelha.innerHTML = html`${Array.from({ length: 8 }, () => html`<div class="pc-estado pc-estado-vazio"><span class="esqueleto-linha" style="width:70%"></span><span class="esqueleto-linha" style="width:45%"></span></div>`)}`;
    return;
  }
  const e = ctx.dados.estado;
  const sa = e.situacao_alerta || {};
  const epmN = Number(e.epm?.nivel) || 0;
  const epm = item('niveis_epm', String(epmN));
  const epe = item('niveis_epe', e.epe?.nivel || 'normal');
  const pir = item('classes_perigo_incendio', e.perigo_incendio?.classe || 'reduzido');
  const meteo = e.avisos_meteo || [];
  const ativos = e.alertas_ativos || [];
  const nMeteo = nivelMaisAlto(meteo);
  const nAvisos = nivelMaisAlto(ativos);
  const desde = (x) => (x?.desde ? `desde ${dataHoraCurta(x.desde)}${x.por_nome ? ` · ${x.por_nome}` : ''}` : '');

  const cartoes = [
    { icone: 'sirene', rotulo: 'Situação municipal', nome: 'Situação municipal (Lei n.º 27/2006, art. 13.º)', ir: 'decisoes', ativo: sa.ativa,
      valor: sa.ativa ? 'Situação de alerta' : 'Normalidade', cor: sa.ativa ? '#e8590c' : '#16a34a',
      detalhe: sa.ativa ? `declarada ${dataHoraCurta(sa.desde)}${sa.por_nome ? ` · ${sa.por_nome}` : ''}` : 'Sem declaração em vigor' },
    { icone: 'documento', rotulo: 'PMEPC', nome: 'Plano Municipal de Emergência de Proteção Civil', ir: 'decisoes', ativo: e.pmepc?.ativo,
      valor: e.pmepc?.ativo ? 'Ativado' : e.pmepc?.desde ? 'Desativado' : 'Não ativado', cor: e.pmepc?.ativo ? '#d32f2f' : '#64748b',
      detalhe: e.pmepc?.ativo ? desde(e.pmepc) : 'Plano municipal de emergência' },
    { icone: 'mira', rotulo: 'CCOM', nome: 'Centro de Coordenação Operacional Municipal', ir: 'decisoes', ativo: e.ccom?.ativo,
      valor: e.ccom?.ativo ? 'Ativo' : e.ccom?.desde ? 'Desativado' : 'Não ativado', cor: e.ccom?.ativo ? '#0e7490' : '#64748b',
      detalhe: e.ccom?.ativo ? desde(e.ccom) : 'Coordenação operacional municipal' },
    { icone: 'atividade', rotulo: 'Prontidão (EPM)', nome: 'Estado de Prontidão Municipal', ir: 'decisoes', ativo: epmN > 0,
      valor: `Nível ${epmN}`, sub: epm?.rotulo || e.epm?.rotulo, cor: epm?.cor || '#64748b',
      detalhe: e.epm?.desde ? `desde ${dataHoraCurta(e.epm.desde)}` : 'Estado de Prontidão Municipal' },
    { icone: 'escudo', rotulo: 'EPE · ANEPC', nome: 'Estado de Prontidão Especial do SIOPS (ANEPC) — entrada simulada', ir: 'externos', ativo: (e.epe?.nivel || 'normal') !== 'normal',
      valor: (e.epe?.nivel || 'normal') === 'normal' ? 'Normal' : `Nível ${e.epe.nivel}`, cor: epe?.cor || '#64748b',
      detalhe: epe?.prontidao ? `Prontidão ${epe.prontidao.toLowerCase()} · ${epe.mobilizacao}` : 'Prontidão normal · externo' },
    { icone: 'chama', rotulo: 'Perigo de incêndio', nome: 'Perigo de incêndio rural (IPMA) — entrada simulada', ir: 'externos', ativo: ['muito_elevado', 'maximo'].includes(e.perigo_incendio?.classe),
      valor: pir?.rotulo || '—', cor: pir?.cor || '#64748b', detalhe: 'IPMA · concelho do Montijo' },
    { icone: 'chuva', rotulo: 'Avisos IPMA', nome: 'Avisos meteorológicos do IPMA em vigor (distrito de Setúbal)', ir: 'externos', ativo: meteo.length > 0,
      valor: pluralizar(meteo.length, 'aviso', 'avisos'), sub: nMeteo ? `· nível máx. ${nMeteo}` : '', cor: nMeteo ? corNivel(nMeteo) : '#16a34a',
      detalhe: meteo.length ? meteo.map((m) => item('parametros_meteo', m.parametro)?.rotulo || m.parametro).join(', ') : 'Distrito de Setúbal · verde' },
    { icone: 'megafone', rotulo: 'Avisos à população', nome: 'Avisos de proteção civil à população em vigor', ir: 'avisos', ativo: ativos.length > 0,
      valor: String(ativos.length), sub: nAvisos ? nomeNivel(nAvisos) : 'em vigor', cor: nAvisos ? corNivel(nAvisos) : '#16a34a',
      detalhe: Number(e.rascunhos) ? `${e.rascunhos} a aguardar validação` : ativos.length ? textoFreguesias([...new Set(ativos.flatMap((a) => a.freguesias || []))]) : 'Nenhum aviso em vigor' },
  ];

  grelha.innerHTML = html`${cartoes.map((c) => html`
    <button type="button" class="pc-estado${c.ativo ? ' ativo' : ''}" style="--estado-cor:${c.cor}" data-ir="${c.ir}" title="${c.nome} — abrir «${SEPARADORES.find((s) => s.id === c.ir)?.rotulo}»">
      <span class="pc-estado-icone">${icone(c.icone, 18)}</span>
      <span class="pc-estado-textos">
        <span class="pc-estado-rotulo">${c.rotulo}</span>
        <span class="pc-estado-valor">${c.valor}${c.sub ? html` <span class="pc-estado-sub">${c.sub}</span>` : ''}</span>
        <span class="pc-estado-detalhe">${c.detalhe || ''}</span>
      </span>
      <span class="pc-estado-ex" aria-hidden="true">EXERCÍCIO</span>
    </button>`)}`;
}
