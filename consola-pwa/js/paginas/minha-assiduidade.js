// =====================================================================================
// paginas/minha-assiduidade.js — A minha assiduidade (#/assiduidade) — todos os perfis
// -------------------------------------------------------------------------------------
// • Cartão "Hoje": relógio, estado do dia, horas de entrada/saída, tempo de serviço e o
//   botão grande "Registar entrada" / "Registar saída";
// • Faltas injustificadas que ainda posso justificar (prazo legal de 5 dias úteis, LTFP) com
//   "Enviar justificação"; faltas com o prazo expirado aparecem como "Prazo expirado";
// • O mês em calendário (ou em lista) com o estado de cada dia e o ponto das justificações;
// • Totais do mês (barra segmentada + legenda) e as regras da justificação.
// Dados: GET /api/assiduidade/eu?mes=AAAA-MM · POST /entrada · POST /saida · POST /justificar
// =====================================================================================
import { api } from '../api.js';
import { obterUtilizador } from '../sessao.js';
import { lista, constantes } from '../constantes.js';
import {
  html, icone, chip, tabela, formularioModal, confirmar, toast, erroCarregamento, esqueleto,
  aoAtualizar, intervaloPagina, formatarData, formatarDataLonga, formatarHora, tempoRelativo, estadoVazio,
} from '../ui.js';
import { atualizarContadores } from '../layout.js';
import {
  garantirEstilos, somarMeses, mesAtual, hojeIso, nomeMes, dataComDia, dataCurtaDia, infoEstado, contaComo,
  chipAssiduidade, minutosEntre, duracao, rotuloCurtoEstado,
} from './equipa-comum.js';

let raiz = null;
let utilizador = {};
let dados = null;               // resposta de /assiduidade/eu
let pedido = 0;
const estado = { mes: '', vista: 'calendario' };
const CHAVE_VISTA = 'cmm.assiduidade.vista';

// Motivos mais comuns de falta justificada (LTFP, art. 134.º) — ajudam a escrever a justificação
const MOTIVOS = [
  { valor: 'doenca', rotulo: 'Doença (com declaração médica)' },
  { valor: 'consulta', rotulo: 'Consulta, exame ou tratamento médico' },
  { valor: 'familiar', rotulo: 'Assistência inadiável a familiar' },
  { valor: 'falecimento', rotulo: 'Falecimento de familiar' },
  { valor: 'forca_maior', rotulo: 'Motivo de força maior / imprevisto' },
  { valor: 'obrigacao_legal', rotulo: 'Cumprimento de obrigação legal (tribunal, etc.)' },
  { valor: 'outro', rotulo: 'Outro motivo' },
];

const prazoDias = () => constantes().prazo_justificacao_dias_uteis || dados?.prazo_justificacao_dias || 5;

// =====================================================================================
// Ciclo de vida
// =====================================================================================

export async function render(contentor, params) {
  raiz = contentor;
  utilizador = obterUtilizador() || {};
  dados = null;
  estado.mes = /^\d{4}-\d{2}$/.test(params?.query?.mes || '') ? params.query.mes : mesAtual();
  try { estado.vista = localStorage.getItem(CHAVE_VISTA) === 'lista' ? 'lista' : 'calendario'; } catch { /* sem storage */ }
  await garantirEstilos();
  if (raiz !== contentor) return;

  const u = utilizador;
  contentor.innerHTML = html`
    <div class="cabecalho-pagina">
      <div>
        <h2 class="titulo-pagina">A minha assiduidade</h2>
        <p class="texto-suave">${u.nome || ''} · N.º ${u.numero_mecanografico || '—'}${u.unidade ? html` · ${u.unidade.sigla}` : ''}</p>
      </div>
    </div>
    <section class="cartao ma-hoje">${esqueleto(3)}</section>
    <div class="ma-faltas"></div>
    <div class="grelha-principal">
      <div class="coluna-principal">
        <section class="cartao ma-mes">
          <div class="ma-mes-cabecalho">
            <div class="ma-mes-nav" role="group" aria-label="Escolher o mês">
              <button type="button" class="btn-icone" data-mes="-1" aria-label="Mês anterior" title="Mês anterior">${icone('chevron-esquerda', 18)}</button>
              <span class="ma-mes-titulo" aria-live="polite"></span>
              <button type="button" class="btn-icone" data-mes="1" aria-label="Mês seguinte" title="Mês seguinte">${icone('chevron-direita', 18)}</button>
              <button type="button" class="btn btn-secundario btn-pequeno ma-mes-atual" data-mes="atual">Este mês</button>
            </div>
            <div class="segmentado" role="group" aria-label="Vista do mês">
              <button type="button" data-vista="calendario" aria-pressed="${String(estado.vista === 'calendario')}">${icone('calendario', 15)}Calendário</button>
              <button type="button" data-vista="lista" aria-pressed="${String(estado.vista === 'lista')}">${icone('lista', 15)}Lista</button>
            </div>
          </div>
          <div class="ma-mes-conteudo">${esqueleto(6)}</div>
        </section>
      </div>
      <aside class="coluna-lateral">
        <section class="cartao ma-totais">${esqueleto(4)}</section>
        <section class="cartao">
          <div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('documento', 18)}Como justificar uma falta</h3></div>
          <ul class="ma-regras">
            <li>Tem <strong>${prazoDias()} dias úteis</strong> depois da falta para enviar a justificação (fins de semana e feriados não contam).</li>
            <li>Indique o motivo e o documento comprovativo (ex.: declaração médica entregue nos Recursos Humanos).</li>
            <li>A decisão é da sua chefia: <strong>aceite</strong> → falta justificada; <strong>recusada</strong> → mantém-se injustificada. Recebe uma notificação.</li>
            <li>Faltas injustificadas repetidas podem ter consequências disciplinares (Lei n.º 35/2014 — LTFP, art. 297.º).</li>
          </ul>
        </section>
      </aside>
    </div>`;

  contentor.addEventListener('click', aoClicar);
  contentor.addEventListener('keydown', (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches?.('.ma-dia[data-justificar]')) { ev.preventDefault(); ev.target.click(); }
  });

  await carregar();
  aoAtualizar('assiduidade', (d) => { if (!d?.id || Number(d.id) === Number(utilizador.id)) carregar({ silencioso: true }); });
  intervaloPagina(atualizarRelogio, 20000);
}

export function destruir() {
  raiz = null;
}

export function aoMudarParametros(params) {
  if (!raiz) return;
  estado.mes = /^\d{4}-\d{2}$/.test(params?.query?.mes || '') ? params.query.mes : mesAtual();
  carregar();
}

function aoClicar(ev) {
  const t = ev.target;
  const ponto = t.closest('[data-ponto]');
  if (ponto) { registarPonto(ponto.dataset.ponto, ponto); return; }
  const mes = t.closest('[data-mes]');
  if (mes) {
    estado.mes = mes.dataset.mes === 'atual' ? mesAtual() : somarMeses(estado.mes, Number(mes.dataset.mes));
    history.replaceState(null, '', estado.mes === mesAtual() ? '#/assiduidade' : `#/assiduidade?mes=${estado.mes}`);
    carregar();
    return;
  }
  const vista = t.closest('[data-vista]');
  if (vista) {
    estado.vista = vista.dataset.vista;
    try { localStorage.setItem(CHAVE_VISTA, estado.vista); } catch { /* ignorar */ }
    raiz.querySelectorAll('[data-vista]').forEach((b) => b.setAttribute('aria-pressed', String(b === vista)));
    desenharMes();
    return;
  }
  const just = t.closest('[data-justificar]');
  if (just) enviarJustificacao(just.dataset.justificar);
}

// =====================================================================================
// Dados
// =====================================================================================

async function carregar({ silencioso = false } = {}) {
  const n = ++pedido;
  const conteudoMes = raiz?.querySelector('.ma-mes-conteudo');
  if (!conteudoMes) return;
  raiz.querySelector('.ma-mes-titulo').textContent = nomeMes(estado.mes);
  raiz.querySelector('.ma-mes-atual').classList.toggle('oculto', estado.mes === mesAtual());
  if (dados && !silencioso) conteudoMes.classList.add('a-atualizar');
  try {
    const r = await api(`/assiduidade/eu?mes=${estado.mes}`);
    if (n !== pedido || !raiz) return;
    dados = r || { registos: [], totais: {} };
    desenharTudo();
  } catch (e) {
    if (n !== pedido || !raiz) return;
    if (silencioso && dados) return;
    dados = null;
    erroCarregamento(raiz.querySelector('.ma-hoje'), e, () => carregar());
    conteudoMes.innerHTML = '';
    raiz.querySelector('.ma-totais').innerHTML = '';
  } finally {
    if (n === pedido) raiz?.querySelector('.ma-mes-conteudo')?.classList.remove('a-atualizar');
  }
}

function desenharTudo() {
  desenharHoje();
  desenharFaltas();
  desenharMes();
  desenharTotais();
}

// =====================================================================================
// Hoje
// =====================================================================================

function agoraHHMM() {
  return formatarHora(new Date());
}

function minutosDesde(hora) {
  if (!hora) return null;
  return minutosEntre(hora, agoraHHMM());
}

function desenharHoje() {
  const caixa = raiz.querySelector('.ma-hoje');
  const r = dados?.hoje || null;
  const info = r ? infoEstado(r.estado) : null;
  const conta = r ? contaComo(r.estado) : null;
  let acao = '';
  let mensagem = '';
  let ajuda = '';

  const botaoEntrada = (secundario = false) => html`<button type="button" class="btn ${secundario ? 'btn-secundario' : 'btn-sucesso'} btn-grande" data-ponto="entrada">${icone('entrar', 18)}Registar entrada</button>`;
  const botaoSaida = html`<button type="button" class="btn btn-primario btn-grande" data-ponto="saida">${icone('sair', 18)}Registar saída</button>`;

  if (!r) {
    acao = botaoEntrada();
    mensagem = 'Ainda não registou a entrada hoje.';
    ajuda = 'Fica registada a hora atual.';
  } else if (conta === 'presenca') {
    if (!r.hora_entrada) {
      acao = botaoEntrada();
      mensagem = `Hoje está como «${info.rotulo}». Registe a hora de entrada quando começar.`;
      ajuda = 'Fica registada a hora atual.';
    } else if (!r.hora_saida) {
      acao = botaoSaida;
      mensagem = `Ao serviço desde as ${formatarHora(r.hora_entrada)}.`;
      ajuda = 'Registe a saída no fim do dia.';
    } else {
      acao = html`<span class="chip" style="--chip-cor:#16a34a">${icone('check', 13)}Dia registado</span>`;
      mensagem = `Dia de trabalho registado (${duracao(minutosEntre(r.hora_entrada, r.hora_saida))}).`;
    }
  } else if (conta === 'folga') {
    acao = botaoEntrada(true);
    mensagem = `Hoje é «${info.rotulo}». Se vier trabalhar, registe a entrada.`;
  } else if (r.estado === 'falta_injustificada') {
    mensagem = r.justificacao_estado === 'pendente'
      ? 'Falta injustificada registada pela chefia. A sua justificação está a aguardar decisão.'
      : 'A chefia registou falta injustificada hoje.';
    if (r.pode_justificar) acao = html`<button type="button" class="btn btn-perigo btn-grande" data-justificar="${r.data}">${icone('enviar', 18)}Enviar justificação</button>`;
  } else {
    mensagem = `Hoje está registado(a) como «${info.rotulo}». Se estiver a trabalhar, peça à sua chefia para corrigir o registo.`;
  }

  const tempo = r?.hora_entrada
    ? (r.hora_saida ? duracao(minutosEntre(r.hora_entrada, r.hora_saida)) : duracao(minutosDesde(r.hora_entrada)))
    : '—';
  const registadoPor = r?.registado_por && Number(r.registado_por) !== Number(utilizador.id) && r.registado_por_nome
    ? html`<span class="texto-pequeno texto-suave">alterado por ${r.registado_por_nome}</span>` : '';

  caixa.style.setProperty('--hoje-cor', info?.cor || '#94a3b8');
  caixa.innerHTML = html`
    <div class="ma-relogio">
      <span class="ma-relogio-hora">${agoraHHMM()}</span>
      <span class="ma-relogio-data">${formatarDataLonga(new Date())}</span>
    </div>
    <div class="ma-hoje-centro">
      <div class="ma-hoje-estado">
        ${r ? chipAssiduidade(r.estado, { pendente: r.justificacao_estado === 'pendente' }) : chip('Sem registo', '#ea580c')}
        ${registadoPor}
      </div>
      <div class="ma-horas">
        <div><span class="ma-horas-rotulo">Entrada</span><span class="ma-horas-valor">${r?.hora_entrada ? formatarHora(r.hora_entrada) : '—'}</span></div>
        <div><span class="ma-horas-rotulo">Saída</span><span class="ma-horas-valor">${r?.hora_saida ? formatarHora(r.hora_saida) : '—'}</span></div>
        <div><span class="ma-horas-rotulo">Tempo de serviço</span><span class="ma-horas-valor ma-tempo">${tempo}</span></div>
      </div>
      <p class="ma-hoje-mensagem mb-0">${mensagem}</p>
    </div>
    <div class="ma-hoje-acao">${acao}${ajuda ? html`<span class="texto-pequeno texto-suave">${ajuda}</span>` : ''}</div>`;
}

// Atualiza o relógio e o tempo de serviço sem redesenhar o cartão
function atualizarRelogio() {
  if (!raiz || !dados) return;
  const h = raiz.querySelector('.ma-relogio-hora');
  if (h) h.textContent = agoraHHMM();
  const r = dados.hoje;
  const t = raiz.querySelector('.ma-tempo');
  if (t && r?.hora_entrada && !r.hora_saida) t.textContent = duracao(minutosDesde(r.hora_entrada));
  // mudou o dia (consola aberta durante a noite) → recarregar
  if (r?.data && r.data !== hojeIso()) carregar({ silencioso: true });
}

async function registarPonto(tipo, botao) {
  if (tipo === 'saida') {
    const ok = await confirmar(`Registar a saída às ${agoraHHMM()}? Depois de registada, só a sua chefia a pode corrigir.`, {
      titulo: 'Registar saída', textoConfirmar: 'Registar saída', icone: 'sair',
    });
    if (!ok) return;
  }
  botao.disabled = true;
  botao.classList.add('a-carregar');
  try {
    const r = await api(`/assiduidade/${tipo}`, { metodo: 'POST' });
    // a hora que o servidor guardou (se a resposta não a trouxer, a hora atual)
    const registada = tipo === 'entrada' ? r?.registo?.hora_entrada : r?.registo?.hora_saida;
    const hora = registada ? formatarHora(registada) : agoraHHMM();
    const entrada = r?.registo?.hora_entrada;
    const minutos = tipo === 'saida' && entrada ? minutosEntre(formatarHora(entrada), hora) : null;
    toast({
      tipo: 'sucesso',
      mensagem: tipo === 'entrada' ? `Entrada registada às ${hora}.`
        : `Saída registada às ${hora}.${minutos != null ? ` Dia de trabalho registado (${duracao(minutos)}).` : ''}`,
    });
    await carregar({ silencioso: true });
    atualizarContadores();
  } catch (e) {
    toast({ tipo: 'erro', titulo: 'Não foi possível registar', mensagem: e.mensagem || e.message });
    if (botao.isConnected) { botao.disabled = false; botao.classList.remove('a-carregar'); }
  }
}

// =====================================================================================
// Faltas por justificar
// =====================================================================================

function textoPrazo(prazo) {
  if (!prazo) return '';
  const hoje = hojeIso();
  if (prazo === hoje) return 'hoje é o último dia';
  return tempoRelativo(prazo);           // 'amanhã', 'daqui a 4 dias'
}

function desenharFaltas() {
  const caixa = raiz.querySelector('.ma-faltas');
  const porJustificar = dados?.por_justificar || [];
  const pendentes = (dados?.registos || []).filter((r) => r.justificacao_estado === 'pendente');
  caixa.innerHTML = html`
    ${porJustificar.map((r) => html`<div class="ma-falta" role="alert">
      <span class="ma-falta-icone">${icone('alerta-triangulo', 18)}</span>
      <div class="ma-falta-texto">
        <div class="ma-falta-titulo">Falta injustificada — ${dataComDia(r.data)}</div>
        <div class="ma-falta-sub">Pode justificar até <strong>${formatarData(r.prazo_justificacao)}</strong> (${textoPrazo(r.prazo_justificacao)}). Depois deste prazo, a falta já não pode ser justificada.</div>
      </div>
      <button type="button" class="btn btn-perigo" data-justificar="${r.data}">${icone('enviar', 16)}Enviar justificação</button>
    </div>`)}
    ${pendentes.map((r) => html`<div class="banner banner-info mb-0">${icone('ampulheta', 18)}<span>Justificação da falta de <strong>${dataComDia(r.data)}</strong> enviada — a aguardar a decisão da sua chefia.</span></div>`)}`;
  caixa.classList.toggle('oculto', !porJustificar.length && !pendentes.length);
}

// =====================================================================================
// Mês: calendário e lista
// =====================================================================================

function registoPorData() {
  return new Map((dados?.registos || []).map((r) => [r.data, r]));
}

// Texto/estado da justificação de um registo (para o calendário e a lista)
function situacaoJustificacao(r) {
  if (!r) return null;
  if (r.justificacao_estado === 'pendente') return { tipo: 'pendente', texto: 'Justificação enviada' };
  if (r.estado === 'falta_injustificada') {
    if (r.pode_justificar) return { tipo: 'justificar', texto: `Justificar até ${formatarData(r.prazo_justificacao).slice(0, 5)}` };
    if (r.justificacao_estado === 'recusada') return { tipo: 'recusada', texto: 'Justificação recusada' };
    return { tipo: 'expirado', texto: 'Prazo expirado' };
  }
  if (r.estado === 'falta_justificada' && r.justificacao_estado === 'aceite') return { tipo: 'aceite', texto: 'Justificação aceite' };
  return null;
}

function desenharMes() {
  const caixa = raiz.querySelector('.ma-mes-conteudo');
  if (!dados) return;
  if (estado.vista === 'lista') desenharLista(caixa);
  else desenharCalendario(caixa);
}

function desenharCalendario(caixa) {
  const [a, m] = estado.mes.split('-').map(Number);
  const nDias = new Date(a, m, 0).getDate();
  const deslocamento = (new Date(a, m - 1, 1).getDay() + 6) % 7;     // segunda-feira = 0
  const porData = registoPorData();
  const hoje = hojeIso();
  const celulas = [];
  for (let i = 0; i < deslocamento; i++) celulas.push(html`<div class="ma-dia fora" aria-hidden="true"></div>`);
  for (let d = 1; d <= nDias; d++) {
    const iso = `${estado.mes}-${String(d).padStart(2, '0')}`;
    const r = porData.get(iso);
    const diaSemanaNum = new Date(a, m - 1, d).getDay();
    const classes = ['ma-dia'];
    if (diaSemanaNum === 0 || diaSemanaNum === 6) classes.push('fds');
    if (iso === hoje) classes.push('hoje');
    if (iso > hoje) classes.push('futuro');
    const just = situacaoJustificacao(r);
    let conteudo = '';
    let extra = '';
    if (r) {
      const info = infoEstado(r.estado);
      classes.push('com-estado');
      if (r.estado === 'falta_injustificada') classes.push('injustificada');
      if (just?.tipo === 'pendente') classes.push('pendente');
      const horas = r.hora_entrada ? `${formatarHora(r.hora_entrada)}${r.hora_saida ? `–${formatarHora(r.hora_saida)}` : ' –'}` : '';
      conteudo = html`
        <span class="ma-dia-estado" title="${info.rotulo}">${rotuloCurtoEstado(r.estado)}</span>
        ${horas ? html`<span class="ma-dia-horas">${horas}</span>` : ''}
        ${just ? html`<span class="ma-dia-acao ${just.tipo === 'pendente' ? 'pendente' : just.tipo === 'justificar' ? '' : 'expirado'}">${just.texto}</span>` : ''}`;
      extra = html` style="--cor:${info.cor}" title="${dataComDia(iso)}: ${info.rotulo}${r.observacoes ? ` — ${r.observacoes}` : ''}"`;
      if (just?.tipo === 'justificar') {
        classes.push('clicavel');
        extra = html`${extra} data-justificar="${iso}" role="button" tabindex="0" aria-label="Enviar justificação da falta de ${dataComDia(iso)}"`;
      }
    }
    const letra = r ? html`<span class="ma-dia-letra">${infoEstado(r.estado).letra}</span>` : '';
    celulas.push(html`<div class="${classes.join(' ')}"${extra}><span class="ma-dia-numero">${d}${letra}</span>${conteudo}</div>`);
  }
  caixa.innerHTML = html`<div class="ma-calendario" role="grid" aria-label="Calendário de ${nomeMes(estado.mes)}">
    ${['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => html`<div class="ma-cal-cabecalho" role="columnheader">${d}</div>`)}
    ${celulas}
  </div>`;
}

function desenharLista(caixa) {
  const registos = [...(dados.registos || [])].sort((x, y) => (x.data < y.data ? 1 : -1));
  caixa.innerHTML = '';
  const t = tabela({
    linhas: registos,
    compacta: true,
    colunas: [
      { titulo: 'Dia', largura: '120px', render: (r) => html`<span class="negrito">${dataCurtaDia(r.data)}</span>` },
      { titulo: 'Estado', render: (r) => chipAssiduidade(r.estado, { pendente: r.justificacao_estado === 'pendente' }) },
      { titulo: 'Entrada', largura: '72px', render: (r) => (r.hora_entrada ? html`<span class="hora-tabela">${formatarHora(r.hora_entrada)}</span>` : html`<span class="hora-tabela vazia">—</span>`) },
      { titulo: 'Saída', largura: '72px', render: (r) => (r.hora_saida ? html`<span class="hora-tabela">${formatarHora(r.hora_saida)}</span>` : html`<span class="hora-tabela vazia">—</span>`) },
      { titulo: 'Tempo', largura: '96px', classe: 'texto-suave', render: (r) => html`${r.hora_entrada && r.hora_saida ? duracao(minutosEntre(r.hora_entrada, r.hora_saida)) : '—'}` },
      {
        titulo: 'Justificação / observações',
        render: (r) => {
          const just = situacaoJustificacao(r);
          const texto = r.justificacao || r.observacoes;
          const corJust = { pendente: '#f97316', justificar: '#dc2626', recusada: '#dc2626', expirado: '#64748b', aceite: '#16a34a' };
          return html`<div class="ma-just-estado">
            ${just ? chip(just.texto, corJust[just.tipo], { pequeno: true, classe: just.tipo === 'pendente' ? 'tracejado' : '' }) : ''}
            ${texto ? html`<span class="texto-pequeno texto-suave">${texto}</span>` : (just ? '' : html`<span class="texto-fraco">—</span>`)}
          </div>`;
        },
      },
      {
        titulo: '', largura: '170px', alinhar: 'direita',
        render: (r) => (r.pode_justificar ? html`<button type="button" class="btn btn-perigo btn-pequeno" data-justificar="${r.data}">${icone('enviar', 15)}Enviar justificação</button>` : ''),
      },
    ],
    classeLinha: (r) => (r.estado === 'falta_injustificada' ? 'linha-destaque' : ''),
    vazio: { icone: 'calendario', titulo: 'Sem registos neste mês', texto: 'Os registos de assiduidade aparecem aqui dia a dia.' },
  });
  caixa.append(t);
}

// =====================================================================================
// Totais do mês
// =====================================================================================

function desenharTotais() {
  const caixa = raiz.querySelector('.ma-totais');
  const totais = dados?.totais || {};
  const itens = lista('estados_assiduidade').filter((e) => Number(totais[e.chave]) > 0).map((e) => ({ ...e, valor: Number(totais[e.chave]) }));
  const registos = dados?.registos || [];
  const diasPresenca = registos.filter((r) => contaComo(r.estado) === 'presenca').length;
  const minutos = registos.reduce((soma, r) => soma + (minutosEntre(r.hora_entrada, r.hora_saida) || 0), 0);
  const injustificadas = Number(totais.falta_injustificada) || 0;
  const cabecalho = html`<div class="cartao-cabecalho"><div><h3 class="cartao-titulo">${icone('grafico', 18)}Totais do mês</h3>
    <p class="cartao-subtitulo">${nomeMes(estado.mes).replace(/^./, (c) => c.toUpperCase())}</p></div></div>`;
  if (!itens.length) {
    caixa.innerHTML = html`${cabecalho}${estadoVazio({ icone: 'calendario', compacto: true, titulo: 'Sem registos', texto: 'Ainda não há registos neste mês.' })}`;
    return;
  }
  caixa.innerHTML = html`${cabecalho}
    <div class="barra-segmentada mb-4" role="img" aria-label="${itens.map((i) => `${i.rotulo}: ${i.valor}`).join(', ')}">
      ${itens.map((i) => html`<span style="flex:${i.valor};background:${i.cor}" title="${i.rotulo}: ${i.valor}"></span>`)}
    </div>
    <ul class="lista-legenda">
      ${itens.map((i) => html`<li><span class="legenda-ponto" style="background:${i.cor}"></span><span>${i.letra} · ${i.rotulo}</span><strong>${i.valor}</strong></li>`)}
    </ul>
    <div class="ma-totais-extra">
      <div><strong>${diasPresenca}</strong><span>${diasPresenca === 1 ? 'dia de presença' : 'dias de presença'}</span></div>
      <div><strong>${minutos ? duracao(minutos) : '0 h'}</strong><span>horas registadas</span></div>
    </div>
    ${injustificadas ? html`<p class="texto-pequeno texto-perigo mt-4 mb-0">${icone('alerta-triangulo', 14)} ${injustificadas === 1 ? '1 falta injustificada' : `${injustificadas} faltas injustificadas`} neste mês.</p>` : ''}`;
}

// =====================================================================================
// Enviar justificação
// =====================================================================================

async function enviarJustificacao(data) {
  const r = registoPorData().get(data) || (dados?.por_justificar || []).find((x) => x.data === data) || (dados?.hoje?.data === data ? dados.hoje : null);
  if (!r) return;
  if (!r.pode_justificar) {
    toast({ tipo: 'aviso', mensagem: r.justificacao_estado === 'pendente' ? 'Já enviou a justificação deste dia.' : 'O prazo para justificar esta falta já terminou.' });
    return;
  }
  const resultado = await formularioModal({
    titulo: 'Enviar justificação de falta',
    subtitulo: `Falta injustificada de ${formatarDataLonga(data)}`,
    icone: 'documento',
    descricao: `Prazo: até ${formatarData(r.prazo_justificacao)} (${prazoDias()} dias úteis depois da falta). A justificação é analisada pela sua chefia e recebe uma notificação com a decisão.`,
    campos: [
      { nome: 'motivo', rotulo: 'Motivo', tipo: 'select', obrigatorio: true, opcoes: MOTIVOS },
      {
        nome: 'texto', rotulo: 'Justificação', tipo: 'textarea', obrigatorio: true, linhas: 4, maxLength: 1800,
        placeholder: 'Descreva o motivo e indique o documento comprovativo (ex.: declaração médica entregue nos Recursos Humanos).',
        validar: (v) => (v && v.length < 10 ? 'Escreva pelo menos 10 caracteres.' : null),
      },
    ],
    textoSubmeter: 'Enviar justificação',
    iconeSubmeter: 'enviar',
    aoSubmeter: (v) => {
      const motivo = MOTIVOS.find((m) => m.valor === v.motivo)?.rotulo || '';
      return api('/assiduidade/justificar', { metodo: 'POST', corpo: { data, justificacao: `${motivo}: ${v.texto}` } });
    },
  });
  if (!resultado) return;
  toast({ tipo: 'sucesso', titulo: 'Justificação enviada', mensagem: 'A sua chefia foi notificada. Receberá uma notificação com a decisão.' });
  await carregar({ silencioso: true });
  atualizarContadores();
}
