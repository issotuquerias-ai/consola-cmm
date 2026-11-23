// =====================================================================================
// paginas/equipa.js — Equipa e assiduidade (#/equipa) — só chefias (permissão "chefiar")
// -------------------------------------------------------------------------------------
// Requisito do projeto: o chefe vê quem trabalha nas suas unidades e em que situação está
// (ao serviço, no terreno, de férias, de baixa, com falta injustificada, sem registo...).
// Dois separadores:
//  • "Equipa do dia": data (← Hoje →), unidade, resumo com barra segmentada (clicável para
//    filtrar), justificações por analisar, filtros por situação e tabela com ações
//    (alterar estado, analisar justificação, telefonar);
//  • "Mapa mensal": pessoas × dias com a letra/cor de cada estado, fins de semana e feriados
//    sombreados, hoje destacado, totais por pessoa e alertas de faltas injustificadas (LTFP).
// Dados:  GET /api/assiduidade/equipa?data=&unidade_id=   GET /api/assiduidade/mapa?mes=&unidade_id=
// Ações:  PUT /api/assiduidade/:funcionarioId/:data       POST /api/assiduidade/:funcionarioId/:data/decisao
// O estado da página fica no endereço (#/equipa?separador=mapa&data=…&mes=…&unidade=…) sem
// recarregar, para o botão Retroceder e o F5 voltarem ao mesmo sítio.
// "Hoje" é o dia do SERVIDOR (vem na resposta do 1.º pedido sem data): com o relógio do servidor
// noutra data (CMM_AGORA, para ensaiar ao fim de semana) a equipa do dia bate certo com o painel.
// =====================================================================================
import { api } from '../api.js';
import { obterUtilizador } from '../sessao.js';
import { item, lista, constantes } from '../constantes.js';
import {
  html, icone, el, avatar, chip, chipSituacao, etiqueta, tabela, modal, formularioModal, toast,
  erroCarregamento, esqueleto, abas, ligarAbas, aoAtualizar, intervaloPagina, formatarData,
  formatarDataLonga, formatarHora, tempoRelativo, tempoNaFrase, debounce, seletorUnidade, pluralizar, estadoVazio, telefone,
} from '../ui.js';
import { atualizarContadores } from '../layout.js';
import {
  garantirEstilos, somarDiasIso, somarMeses, hojeIso, nomeMes, letraDiaSemana, dataComDia,
  infoEstado, contaComo, estadosQueContam, opcoesEstados,
} from './equipa-comum.js';

// ---------- Estado da página ----------
let raiz = null;
let utilizador = {};
let unidadesGeridas = [];     // unidades que a pessoa chefia (para o filtro "Unidade")
let dadosDia = null;          // resposta de /assiduidade/equipa
let dadosMapa = null;         // resposta de /assiduidade/mapa
let pedido = 0;               // número do último pedido (ignora respostas que chegam fora de ordem)
let atualizadoEm = null;
let hojeServidor = null;      // dia de hoje segundo o servidor (até à 1.ª resposta, vale o do browser)
const diaDeHoje = () => hojeServidor || hojeIso();

// data '' = hoje (o servidor responde com o seu dia; ver carregarDia)
const estado = { separador: 'dia', data: '', mes: '', unidade: '', filtro: null, pesquisa: '' };

// Indicadores do resumo do dia. "filtra" decide quem aparece na tabela ao clicar no indicador.
const GRUPOS = [
  { id: 'total', rotulo: 'Total', cor: '#0e4f86', filtra: () => true },
  { id: 'presentes', rotulo: 'Ao serviço', cor: '#16a34a', filtra: (m) => m.registo && contaComo(m.registo.estado) === 'presenca' },
  { id: 'no_terreno', rotulo: 'No terreno', cor: '#0d9488', filtra: (m) => m.situacao?.codigo === 'no_terreno' },
  { id: 'ausentes', rotulo: 'Ausentes', cor: '#2563eb', filtra: (m) => m.registo && String(contaComo(m.registo.estado)).startsWith('ausencia') },
  { id: 'faltas', rotulo: 'Faltas injustificadas', cor: '#dc2626', alerta: true, filtra: (m) => m.registo?.estado === 'falta_injustificada' },
  { id: 'sem_registo', rotulo: 'Sem registo', cor: '#ea580c', alerta: true, filtra: (m) => !m.registo },
  { id: 'pendentes', rotulo: 'Justificações pendentes', cor: '#f97316', tracejado: true, filtra: (m) => idsComJustificacao().has(m.id) },
];

// Colunas de totais do mapa mensal (letras das constantes)
function colunasTotais() {
  return [
    { letra: 'P', titulo: 'Presenças (ao serviço, serviço externo, teletrabalho, piquete, formação)', estados: estadosQueContam('presenca') },
    { letra: 'V', titulo: 'Férias', estados: ['ferias'] },
    { letra: 'D', titulo: 'Doença', estados: ['baixa_medica'] },
    { letra: 'Out', titulo: 'Outras ausências justificadas (assistência a familiar, acidente em serviço, licença parental)', estados: ['assistencia_familia', 'acidente_servico', 'licenca_parental'] },
    { letra: 'J', titulo: 'Faltas justificadas', estados: ['falta_justificada'] },
    { letra: 'I', titulo: 'Faltas injustificadas', estados: ['falta_injustificada'], perigo: true },
  ];
}

// =====================================================================================
// Ciclo de vida
// =====================================================================================

export async function render(contentor, params) {
  raiz = contentor;
  utilizador = obterUtilizador() || {};
  dadosDia = null;
  dadosMapa = null;
  lerQuery(params?.query);
  await garantirEstilos();
  if (raiz !== contentor) return;              // entretanto mudou de página

  contentor.innerHTML = html`
    <div class="cabecalho-pagina">
      <div>
        <h2 class="titulo-pagina">Equipa e assiduidade</h2>
        <p class="texto-suave eq-subtitulo">Quem está ao serviço, no terreno ou ausente nas unidades que chefia.</p>
      </div>
    </div>
    ${abas([
      { id: 'dia', rotulo: 'Equipa do dia', icone: 'users' },
      { id: 'mapa', rotulo: 'Mapa mensal', icone: 'calendario' },
    ], estado.separador, { classe: 'eq-abas' })}
    <div class="eq-corpo"></div>`;

  ligarAbas(contentor, (id) => {
    estado.separador = id;
    estado.filtro = null;
    guardarQuery();
    montarSeparador();
  });
  // Um único conjunto de ouvintes (delegados) para os dois separadores
  const corpo = contentor.querySelector('.eq-corpo');
  corpo.addEventListener('click', aoClicar);
  corpo.addEventListener('change', aoAlterar);
  corpo.addEventListener('input', aoEscrever);

  await carregarUnidades();
  if (raiz !== contentor) return;
  desenharSubtitulo();
  montarSeparador();

  // Tempo real: a situação depende da assiduidade E das tarefas (no terreno)
  aoAtualizar(['assiduidade', 'ocorrencia'], () => recarregar({ silencioso: true }));
  // A simulação do dia faz aparecer entradas ao longo da manhã: atualizar "hoje" a cada minuto
  intervaloPagina(() => {
    if (!document.hidden && estado.separador === 'dia' && estado.data === diaDeHoje()) recarregar({ silencioso: true });
  }, 60000);
}

export function destruir() {
  raiz = null;
}

// Chamado pelo router quando só muda a query (ex.: link #/equipa?separador=mapa)
export function aoMudarParametros(params) {
  if (!raiz) return;
  lerQuery(params?.query);
  raiz.querySelectorAll('.eq-abas .aba').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.aba === estado.separador)));
  montarSeparador();
}

// ---------- Endereço (query) ----------
const FILTROS_VALIDOS = GRUPOS.map((g) => g.id);

function lerQuery(q = {}) {
  estado.separador = q.separador === 'mapa' ? 'mapa' : 'dia';
  estado.data = /^\d{4}-\d{2}-\d{2}$/.test(q.data || '') ? q.data : '';
  estado.mes = /^\d{4}-\d{2}$/.test(q.mes || '') ? q.mes : (estado.data || diaDeHoje()).slice(0, 7);
  estado.unidade = /^\d+$/.test(q.unidade || '') ? q.unidade : '';
  estado.filtro = FILTROS_VALIDOS.includes(q.filtro) && q.filtro !== 'total' ? { tipo: 'grupo', valor: q.filtro } : null;
  estado.pesquisa = '';
}

function guardarQuery() {
  const p = new URLSearchParams();
  if (estado.separador === 'mapa') {
    p.set('separador', 'mapa');
    if (estado.mes !== diaDeHoje().slice(0, 7)) p.set('mes', estado.mes);
  } else if (estado.data && estado.data !== diaDeHoje()) p.set('data', estado.data);
  if (estado.unidade) p.set('unidade', estado.unidade);
  const q = p.toString();
  // replaceState não dispara "hashchange": a página não é redesenhada
  history.replaceState(null, '', `#/equipa${q ? `?${q}` : ''}`);
}

// ---------- Unidades geridas ----------
async function carregarUnidades() {
  const ids = (utilizador.unidades_geridas || []).map(Number);
  try {
    const r = await api('/unidades');
    unidadesGeridas = (r?.unidades || []).filter((u) => ids.includes(Number(u.id)));
  } catch {
    unidadesGeridas = [];
  }
  if (estado.unidade && !ids.includes(Number(estado.unidade))) estado.unidade = '';
}

function desenharSubtitulo() {
  const p = raiz.querySelector('.eq-subtitulo');
  if (!p || !unidadesGeridas.length) return;
  const siglas = unidadesGeridas.map((u) => u.sigla).join(' · ');
  p.textContent = `Quem está ao serviço, no terreno ou ausente nas unidades que chefia — ${siglas}.`;
}

function htmlSeletorUnidade() {
  if (unidadesGeridas.length < 2) return '';
  return html`<label class="sr-only" for="eq-unidade">Unidade</label>${seletorUnidade({
    unidades: unidadesGeridas, valor: estado.unidade, id: 'eq-unidade', nome: 'unidade',
    incluirTodas: true, rotuloTodas: 'Todas as unidades que chefia', classe: 'eq-unidade',
  })}`;
}

function htmlPesquisa() {
  return html`<label class="pesquisa"><span class="sr-only">Pesquisar trabalhador(a) por nome ou n.º</span>${icone('pesquisa', 16)}
    <input type="search" class="controlo eq-pesquisa" placeholder="Nome ou n.º" value="${estado.pesquisa}" autocomplete="off"></label>`;
}

// =====================================================================================
// Eventos (delegados no corpo da página)
// =====================================================================================

function aoClicar(ev) {
  const alvo = ev.target;
  const dia = alvo.closest('[data-dia]');
  if (dia) { mudarDia(dia.dataset.dia); return; }
  const mes = alvo.closest('[data-mes]');
  if (mes) { mudarMes(mes.dataset.mes); return; }
  const grupo = alvo.closest('[data-grupo]');
  if (grupo) { alternarFiltro('grupo', grupo.dataset.grupo); return; }
  const situacao = alvo.closest('[data-situacao]');
  if (situacao) { alternarFiltro('situacao', situacao.dataset.situacao); return; }
  const just = alvo.closest('[data-justificacao]');
  if (just) { analisarJustificacao(dadosDia?.justificacoes?.[Number(just.dataset.justificacao)]); return; }
  const acao = alvo.closest('[data-acao]');
  if (acao) {
    const m = dadosDia?.membros?.find((x) => String(x.id) === acao.dataset.id);
    if (!m) return;
    if (acao.dataset.acao === 'estado') alterarEstado(m, estado.data);
    else analisarJustificacao(justificacaoDoMembro(m, estado.data));
    return;
  }
  if (alvo.closest('.eq-limpar')) {
    estado.filtro = null;
    estado.pesquisa = '';
    const p = raiz.querySelector('.eq-pesquisa');
    if (p) p.value = '';
    redesenhar();
    return;
  }
  if (alvo.closest('[data-recarregar]')) { recarregar(); return; }
  if (alvo.closest('[data-imprimir]')) { window.print(); return; }
  const celula = alvo.closest('td[data-f]');
  if (celula) editarCelula(celula);
}

function aoAlterar(ev) {
  const alvo = ev.target;
  if (alvo.classList.contains('eq-data') && /^\d{4}-\d{2}-\d{2}$/.test(alvo.value)) {
    estado.data = alvo.value;
    guardarQuery();
    carregarDia();
  } else if (alvo.classList.contains('eq-mes') && /^\d{4}-\d{2}$/.test(alvo.value)) {
    estado.mes = alvo.value;
    guardarQuery();
    carregarMapa();
  } else if (alvo.name === 'unidade') {
    estado.unidade = alvo.value;
    estado.filtro = null;
    guardarQuery();
    recarregar();
  }
}

const pesquisarAdiado = debounce(() => redesenhar(), 150);
function aoEscrever(ev) {
  if (!ev.target.classList.contains('eq-pesquisa')) return;
  estado.pesquisa = ev.target.value;
  pesquisarAdiado();
}

function mudarDia(valor) {
  estado.data = valor === 'hoje' ? diaDeHoje() : somarDiasIso(estado.data || diaDeHoje(), Number(valor));
  const input = raiz.querySelector('.eq-data');
  if (input) input.value = estado.data;
  guardarQuery();
  carregarDia();
}

function mudarMes(valor) {
  estado.mes = valor === 'atual' ? diaDeHoje().slice(0, 7) : somarMeses(estado.mes, Number(valor));
  const input = raiz.querySelector('.eq-mes');
  if (input) input.value = estado.mes;
  guardarQuery();
  carregarMapa();
}

function alternarFiltro(tipo, valor) {
  const igual = estado.filtro?.tipo === tipo && estado.filtro.valor === valor;
  if ((tipo === 'grupo' && valor === 'total') || (tipo === 'situacao' && !valor) || igual) estado.filtro = null;
  else estado.filtro = { tipo, valor };
  redesenhar();
}

function redesenhar() {
  if (estado.separador === 'mapa') { if (dadosMapa) desenharMapa(); return; }
  if (!dadosDia) return;
  desenharResumo();
  desenharTabela();
}

function recarregar(opcoes) {
  return estado.separador === 'mapa' ? carregarMapa(opcoes) : carregarDia(opcoes);
}

function montarSeparador() {
  const corpo = raiz.querySelector('.eq-corpo');
  if (estado.separador === 'mapa') montarMapa(corpo);
  else montarDia(corpo);
}

// ---------- Pesquisa e filtros ----------
const semAcentos = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function correspondePesquisa(m) {
  const q = semAcentos(estado.pesquisa).trim();
  if (!q) return true;
  return semAcentos(m.nome).includes(q) || String(m.numero_mecanografico || '').includes(q);
}

function idsComJustificacao() {
  return new Set((dadosDia?.justificacoes || []).map((j) => j.funcionario_id));
}

// Chave da "situação" de um membro (para os chips de filtro)
function chaveSituacao(m) {
  if (m.situacao?.justificacao_pendente) return 'justificacao_pendente';
  return m.situacao?.codigo || 'sem_registo';
}
function rotuloSituacao(chave) {
  return item('estados_assiduidade', chave)?.rotulo || item('situacoes_assiduidade', chave)?.rotulo || chave;
}
function corSituacao(chave) {
  return item('estados_assiduidade', chave)?.cor || item('situacoes_assiduidade', chave)?.cor || '#64748b';
}

function correspondeFiltro(m) {
  const f = estado.filtro;
  if (!f) return true;
  if (f.tipo === 'grupo') return (GRUPOS.find((g) => g.id === f.valor)?.filtra || (() => true))(m);
  return chaveSituacao(m) === f.valor;
}

const ehChefia = (m) => (item('perfis', m.perfil)?.nivel ?? 3) <= 2;
const ehProprio = (m) => Number(m.id) === Number(utilizador.id);

// =====================================================================================
// Separador "Equipa do dia"
// =====================================================================================

function estruturaDia() {
  return html`
    <section class="cartao eq-resumo">${esqueleto(3)}</section>
    <section class="cartao eq-justificacoes oculto"></section>
    <section class="cartao eq-tabela-cartao">
      <div class="cartao-cabecalho">
        <div>
          <h3 class="cartao-titulo">${icone('users', 18)}<span class="eq-tabela-titulo">Trabalhadores</span></h3>
          <p class="cartao-subtitulo eq-tabela-sub"></p>
        </div>
        <div class="linha">
          <button type="button" class="link-botao eq-limpar oculto">${icone('x', 14)} Limpar filtros</button>
          <button type="button" class="btn btn-fantasma btn-pequeno atualizado-em" data-recarregar title="Atualizar agora">${icone('atualizar', 14)}<span></span></button>
        </div>
      </div>
      <div class="filtros-chips eq-chips"></div>
      <div class="cartao-tabela eq-tabela">${esqueleto(6)}</div>
    </section>`;
}

function montarDia(corpo) {
  corpo.innerHTML = html`
    <div class="barra-filtros eq-barra">
      <div class="navegador-data" role="group" aria-label="Escolher o dia">
        <button type="button" class="btn-icone" data-dia="-1" aria-label="Dia anterior" title="Dia anterior">${icone('chevron-esquerda', 18)}</button>
        <input type="date" class="controlo eq-data" value="${estado.data}" aria-label="Data">
        <button type="button" class="btn-icone" data-dia="1" aria-label="Dia seguinte" title="Dia seguinte">${icone('chevron-direita', 18)}</button>
        <button type="button" class="btn btn-secundario btn-pequeno" data-dia="hoje">Hoje</button>
      </div>
      <span class="data-legivel eq-data-legivel"></span>
      <span class="espacador"></span>
      ${htmlSeletorUnidade()}
      ${htmlPesquisa()}
    </div>
    <div class="eq-dia-conteudo">${estruturaDia()}</div>`;
  carregarDia();
}

async function carregarDia({ silencioso = false } = {}) {
  const n = ++pedido;
  const conteudo = raiz?.querySelector('.eq-dia-conteudo');
  if (!conteudo) return;
  if (dadosDia && !silencioso) conteudo.classList.add('a-atualizar');
  try {
    const q = new URLSearchParams();
    if (estado.data) q.set('data', estado.data);       // sem data → o dia de hoje do servidor
    if (estado.unidade) q.set('unidade_id', estado.unidade);
    const r = await api(`/assiduidade/equipa?${q}`);
    if (n !== pedido || !raiz || estado.separador !== 'dia') return;
    if (!estado.data && r?.data) {
      hojeServidor = r.data;
      estado.data = r.data;
      const input = raiz.querySelector('.eq-data');
      if (input) input.value = estado.data;
    }
    dadosDia = r || { membros: [], justificacoes: [] };
    atualizadoEm = new Date();
    desenharDia();
  } catch (e) {
    if (n !== pedido || !raiz) return;
    if (silencioso && dadosDia) return;        // atualização automática falhou: manter o que está
    dadosDia = null;
    erroCarregamento(conteudo, e, () => { conteudo.innerHTML = estruturaDia(); carregarDia(); });
  } finally {
    if (n === pedido) raiz?.querySelector('.eq-dia-conteudo')?.classList.remove('a-atualizar');
  }
}

function rotuloDia(iso) {
  const hoje = diaDeHoje();
  const prefixo = iso === hoje ? 'Hoje · ' : iso === somarDiasIso(hoje, -1) ? 'Ontem · ' : iso === somarDiasIso(hoje, 1) ? 'Amanhã · ' : '';
  return `${prefixo}${formatarDataLonga(iso)}`;
}

function desenharDia() {
  const conteudo = raiz.querySelector('.eq-dia-conteudo');
  if (!conteudo.querySelector('.eq-tabela')) conteudo.innerHTML = estruturaDia();
  raiz.querySelector('.eq-data-legivel').textContent = rotuloDia(estado.data);
  const at = raiz.querySelector('.atualizado-em span');
  if (at && atualizadoEm) at.textContent = `Atualizado às ${formatarHora(atualizadoEm)}`;
  desenharResumo();
  desenharJustificacoes();
  desenharTabela();
}

// Contagens do dia (mutuamente exclusivas na barra; os indicadores seguem a mesma regra)
function contagens(membros) {
  const c = { total: membros.length, presentes: 0, no_terreno: 0, ausentes: 0, faltas: 0, sem_registo: 0, folga: 0, atrasados: 0 };
  const ausenciasPorEstado = {};
  for (const m of membros) {
    if (!m.registo) {
      c.sem_registo++;
      if (m.situacao?.atrasado) c.atrasados++;
      continue;
    }
    const conta = contaComo(m.registo.estado);
    if (conta === 'presenca') c.presentes++;
    else if (conta === 'folga') c.folga++;
    else {
      c.ausentes++;
      ausenciasPorEstado[m.registo.estado] = (ausenciasPorEstado[m.registo.estado] || 0) + 1;
    }
    if (m.situacao?.codigo === 'no_terreno') c.no_terreno++;
    if (m.registo.estado === 'falta_injustificada') c.faltas++;
  }
  c.pendentes = (dadosDia?.justificacoes || []).length;
  c.ausenciasPorEstado = ausenciasPorEstado;
  return c;
}

function subtituloIndicador(id, c) {
  const pct = (v) => (c.total ? `${Math.round((v / c.total) * 100)}\u00a0% da equipa` : '—');
  switch (id) {
    case 'total': return c.folga ? `${c.folga} de folga / descanso` : 'trabalhadores';
    case 'presentes': return pct(c.presentes);
    case 'no_terreno': return c.no_terreno ? 'em tarefas no local' : 'ninguém no terreno';
    case 'ausentes': {
      const partes = Object.entries(c.ausenciasPorEstado)
        .filter(([e]) => e !== 'falta_injustificada')
        .sort((a, b) => b[1] - a[1]).slice(0, 2)
        .map(([e, n]) => `${n} ${infoEstado(e).rotulo.toLowerCase()}`);
      return partes.length ? partes.join(' · ') : (c.faltas ? 'só faltas injustificadas' : 'sem ausências');
    }
    case 'faltas': return c.faltas ? 'a acompanhar' : 'nenhuma';
    case 'sem_registo': return c.atrasados ? `${c.atrasados} em atraso` : (estado.data === diaDeHoje() ? 'ainda sem entrada' : 'sem registo no dia');
    case 'pendentes': return c.pendentes ? 'à espera da sua decisão' : 'nada por decidir';
    default: return '';
  }
}

function desenharResumo() {
  const membros = (dadosDia.membros || []).filter(correspondePesquisa);
  const c = contagens(membros);
  const filtroGrupo = estado.filtro?.tipo === 'grupo' ? estado.filtro.valor : null;
  const segmentos = [
    { rotulo: 'Ao serviço', valor: Math.max(0, c.presentes - c.no_terreno), cor: '#16a34a' },
    { rotulo: 'No terreno', valor: c.no_terreno, cor: '#0d9488' },
    { rotulo: 'Ausência justificada', valor: Math.max(0, c.ausentes - c.faltas), cor: '#2563eb' },
    { rotulo: 'Falta injustificada', valor: c.faltas, cor: '#dc2626' },
    { rotulo: 'Folga / descanso', valor: c.folga, cor: '#cbd5e1' },
    { rotulo: 'Sem registo', valor: c.sem_registo, cor: '#ea580c' },
  ];
  const descricao = segmentos.map((s) => `${s.rotulo}: ${s.valor}`).join(', ');

  raiz.querySelector('.eq-resumo').innerHTML = html`
    <div class="eq-stats" role="group" aria-label="Resumo da equipa (clique num indicador para filtrar a tabela)">
      ${GRUPOS.map((g) => {
        const valor = c[g.id] ?? 0;
        const ativo = g.id === 'total' ? !estado.filtro : filtroGrupo === g.id;
        return html`<button type="button" class="eq-stat${g.alerta && valor ? ' alerta' : ''}" data-grupo="${g.id}" aria-pressed="${String(ativo)}" style="--stat-cor:${g.cor}" title="${g.id === 'total' ? 'Mostrar todos' : `Mostrar só: ${g.rotulo}`}">
          <span class="eq-stat-rotulo"><span class="eq-stat-ponto${g.tracejado ? ' tracejado' : ''}"></span>${g.rotulo}</span>
          <span class="eq-stat-valor">${valor}</span>
          <span class="eq-stat-sub">${subtituloIndicador(g.id, c)}</span>
        </button>`;
      })}
    </div>
    <div class="eq-barra-zona">
      <div class="barra-segmentada" role="img" aria-label="Distribuição da equipa — ${descricao}">
        ${segmentos.filter((s) => s.valor > 0).map((s) => html`<span style="flex:${s.valor};background:${s.cor}" title="${s.rotulo}: ${s.valor}"></span>`)}
      </div>
      <ul class="eq-legenda-linha">
        ${segmentos.map((s) => html`<li><span class="legenda-ponto" style="background:${s.cor}"></span>${s.rotulo} <strong>${s.valor}</strong></li>`)}
      </ul>
    </div>`;
}

function desenharJustificacoes() {
  const lista_ = dadosDia.justificacoes || [];
  const caixa = raiz.querySelector('.eq-justificacoes');
  caixa.classList.toggle('oculto', !lista_.length);
  if (!lista_.length) { caixa.innerHTML = ''; return; }
  caixa.innerHTML = html`
    <div class="cartao-cabecalho">
      <div>
        <h3 class="cartao-titulo">${icone('prancheta-check', 18)}Justificações por analisar <span class="badge" style="background:#c2410c">${lista_.length}</span></h3>
        <p class="cartao-subtitulo">Faltas justificadas pelos trabalhadores à espera da sua decisão — aceitar passa o dia a «Falta justificada»; recusar mantém a falta injustificada.</p>
      </div>
    </div>
    <ul class="eq-just-lista">${lista_.map((j, i) => html`
      <li class="eq-just-item">
        ${avatar(j.nome, { tamanho: 36 })}
        <div class="eq-just-texto">
          <div><span class="eq-just-nome">${j.nome}</span> <span class="texto-suave texto-pequeno">N.º ${j.numero_mecanografico} · ${j.unidade_sigla}</span></div>
          <div class="eq-just-meta">Falta de ${dataComDia(j.data)}${j.atualizado_em ? html` · enviada ${tempoNaFrase(j.atualizado_em)}` : ''}</div>
          <div class="eq-just-citacao">«${j.justificacao}»</div>
        </div>
        <button type="button" class="btn btn-pequeno btn-justificacao" data-justificacao="${i}">${icone('prancheta-check', 16)}Analisar</button>
      </li>`)}</ul>`;
}

function desenharChips(base) {
  const contagem = new Map();
  for (const m of base) {
    const k = chaveSituacao(m);
    contagem.set(k, (contagem.get(k) || 0) + 1);
  }
  const ordem = ['no_terreno', ...lista('estados_assiduidade').map((e) => e.chave), 'sem_registo', 'justificacao_pendente'];
  const chaves = [...ordem.filter((k) => contagem.has(k)), ...[...contagem.keys()].filter((k) => !ordem.includes(k))];
  const filtroSit = estado.filtro?.tipo === 'situacao' ? estado.filtro.valor : null;
  raiz.querySelector('.eq-chips').innerHTML = html`
    <button type="button" class="chip-filtro" data-situacao="" aria-pressed="${String(!estado.filtro)}">Todas as situações <span class="contagem">${base.length}</span></button>
    ${chaves.map((k) => html`<button type="button" class="chip-filtro" data-situacao="${k}" aria-pressed="${String(filtroSit === k)}" style="--chip-cor:${corSituacao(k)}">
      <span class="chip-ponto" style="background:${corSituacao(k)}"></span>${rotuloSituacao(k)} <span class="contagem">${contagem.get(k)}</span></button>`)}`;
}

function htmlHora(valor) {
  return valor ? html`<span class="hora-tabela">${formatarHora(valor)}</span>` : html`<span class="hora-tabela vazia">—</span>`;
}

function htmlSituacao(m) {
  const s = m.situacao || { codigo: 'sem_registo', rotulo: 'Sem registo', cor: '#ea580c' };
  const pendente = Boolean(s.justificacao_pendente);
  let detalhe = '';
  if (s.codigo === 'no_terreno' && s.detalhe) {
    // com a tarefa indicada pelo servidor, o detalhe abre a ocorrência
    detalhe = s.ocorrencia_id
      ? html`<a class="eq-situacao-detalhe terreno" href="#/ocorrencias/${s.ocorrencia_id}" title="Abrir ${s.numero || 'a ocorrência'}">${icone('navegacao', 13)}${s.detalhe}</a>`
      : html`<span class="eq-situacao-detalhe terreno" title="${s.detalhe}">${icone('navegacao', 13)}${s.detalhe}</span>`;
  } else if (pendente) {
    detalhe = html`<span class="eq-situacao-detalhe">${infoEstado(m.registo?.estado).rotulo} · por analisar</span>`;
  } else if (s.codigo === 'sem_registo' && s.atrasado) {
    detalhe = html`<span class="eq-situacao-detalhe atraso">${icone('clock', 13)}Ainda não registou a entrada</span>`;
  } else if (m.registo?.observacoes) {
    detalhe = html`<span class="eq-situacao-detalhe" title="${m.registo.observacoes}">${m.registo.observacoes}</span>`;
  } else if (m.tarefas_ativas > 0) {
    detalhe = html`<span class="eq-situacao-detalhe">${icone('prancheta', 13)}${pluralizar(m.tarefas_ativas, 'tarefa ativa', 'tarefas ativas')}</span>`;
  }
  // O servidor já envia o rótulo "Sem registo (atraso)": não deixar o chip acrescentar outro "(atraso)"
  return html`<div class="eq-situacao">${chipSituacao({ ...s, atrasado: false }, { classe: pendente ? 'tracejado' : '' })}${detalhe}</div>`;
}

function htmlAcoes(m) {
  if (ehProprio(m)) return html`<span class="eq-proprio" title="Gerida pela chefia" aria-label="A sua assiduidade é gerida pela chefia">—</span>`;
  const contacto = m.telefone ? telefone(m.telefone, { nome: m.nome, soIcone: true, tamanho: 16 }) : '';
  const pendente = m.registo?.justificacao_estado === 'pendente';
  return html`<div class="eq-acoes">
    ${pendente ? html`<button type="button" class="btn btn-pequeno btn-justificacao" data-acao="justificacao" data-id="${m.id}" title="Analisar justificação">${icone('prancheta-check', 15)}Analisar</button>` : ''}
    ${contacto}
    <button type="button" class="btn-icone" data-acao="estado" data-id="${m.id}" title="Alterar estado" aria-label="Alterar estado de ${m.nome}">${icone('lapis', 16)}</button>
  </div>`;
}

// Ordem para ordenar pela coluna "Situação" (problemas primeiro)
function pesoSituacao(m) {
  if (m.situacao?.justificacao_pendente) return 1;
  if (m.registo?.estado === 'falta_injustificada') return 0;
  if (!m.registo) return 2;
  if (m.situacao?.codigo === 'no_terreno') return 4;
  const conta = contaComo(m.registo.estado);
  return conta === 'presenca' ? 5 : conta === 'folga' ? 6 : 3;
}

function desenharTabela() {
  const todos = dadosDia.membros || [];
  const pesquisados = todos.filter(correspondePesquisa);
  const visiveis = pesquisados.filter(correspondeFiltro);

  raiz.querySelector('.eq-tabela-titulo').textContent = estado.data === diaDeHoje() ? 'Trabalhadores hoje' : `Trabalhadores em ${formatarData(estado.data)}`;
  const f = estado.filtro;
  const nomeFiltro = f ? (f.tipo === 'grupo' ? GRUPOS.find((g) => g.id === f.valor)?.rotulo : rotuloSituacao(f.valor)) : '';
  raiz.querySelector('.eq-tabela-sub').textContent = visiveis.length === todos.length
    ? `${pluralizar(todos.length, 'trabalhador', 'trabalhadores')} · chefias primeiro · clique numa linha para alterar o estado`
    : `${visiveis.length} de ${todos.length} trabalhadores${nomeFiltro ? ` · filtro: ${nomeFiltro}` : ''}${estado.pesquisa ? ` · pesquisa: «${estado.pesquisa}»` : ''}`;
  raiz.querySelector('.eq-limpar').classList.toggle('oculto', !f && !estado.pesquisa);
  desenharChips(pesquisados);

  const vazioTexto = todos.length ? 'Nenhum trabalhador corresponde aos filtros escolhidos.' : 'Não há trabalhadores nesta unidade.';
  raiz.querySelector('.eq-tabela').replaceChildren(tabela({
    linhas: visiveis,
    colunas: [
      {
        titulo: 'Trabalhador(a)', ordenar: (m) => m.nome,
        render: (m) => html`<div class="eq-pessoa">${avatar(m.nome, { tamanho: 34 })}<div class="celula-principal">
          <span class="celula-titulo" title="${m.nome}">${m.nome}</span>
          <span class="celula-sub">N.º ${m.numero_mecanografico}${ehChefia(m) ? html` · <strong class="eq-chefia">Chefia</strong>` : ''}${ehProprio(m) ? ' · (eu)' : ''}<span class="eq-cargo-md"> · ${m.cargo || ''}</span></span>
        </div></div>`,
      },
      { titulo: 'Cargo', classe: 'ocultar-md', largura: '24%', ordenar: (m) => m.cargo, render: (m) => html`<span class="eq-cargo" title="${m.cargo || ''}">${m.cargo || '—'}</span>` },
      { titulo: 'Unidade', largura: '96px', ordenar: (m) => m.unidade_sigla, render: (m) => html`<span class="sigla-texto">${m.unidade_sigla || '—'}</span>` },
      { titulo: 'Situação', largura: '230px', ordenar: pesoSituacao, render: htmlSituacao },
      { titulo: 'Entrada', largura: '78px', ordenar: (m) => m.registo?.hora_entrada || '99:99', render: (m) => htmlHora(m.registo?.hora_entrada) },
      { titulo: 'Saída', largura: '70px', ordenar: (m) => m.registo?.hora_saida || '99:99', render: (m) => htmlHora(m.registo?.hora_saida) },
      { titulo: 'Ações', largura: '150px', alinhar: 'direita', render: htmlAcoes },
    ],
    aoClicar: (m) => { if (!ehProprio(m)) alterarEstado(m, estado.data); },
    classeLinha: (m) => (m.registo?.estado === 'falta_injustificada' || (m.situacao?.codigo === 'sem_registo' && m.situacao.atrasado) ? 'linha-destaque' : ''),
    vazio: { icone: 'users', titulo: 'Sem trabalhadores', texto: vazioTexto },
  }));
}

// =====================================================================================
// Ações: alterar estado e analisar justificação
// =====================================================================================

async function alterarEstado(m, data) {
  if (!m || ehProprio(m)) return;
  const r = m.registo || null;
  const horaInicial = { entrada: r?.hora_entrada || null, saida: r?.hora_saida || null };
  const presenca = (v) => contaComo(v.estado) === 'presenca';
  const diasPrazo = constantes().prazo_justificacao_dias_uteis || 5;

  const resultado = await formularioModal({
    titulo: 'Alterar estado de assiduidade',
    subtitulo: `${m.nome} · ${formatarDataLonga(data)}`,
    icone: 'calendario-check',
    largura: 'normal',
    campos: [
      { nome: 'estado', rotulo: 'Estado', tipo: 'select', obrigatorio: true, valor: r?.estado || 'presente', opcoes: opcoesEstados() },
      { nome: 'hora_entrada', rotulo: 'Hora de entrada', tipo: 'hora', largura: 'metade', valor: horaInicial.entrada || '', visivelSe: presenca },
      {
        nome: 'hora_saida', rotulo: 'Hora de saída', tipo: 'hora', largura: 'metade', valor: horaInicial.saida || '', visivelSe: presenca,
        validar: (v, valores) => (v && !valores.hora_entrada ? 'Indique primeiro a hora de entrada.'
          : v && valores.hora_entrada && v < valores.hora_entrada ? 'A saída não pode ser antes da entrada.' : null),
      },
      {
        nome: 'aviso_falta', tipo: 'html',
        conteudo: html`<div class="banner banner-aviso mb-0">${icone('alerta-triangulo', 16)}<span>O(a) trabalhador(a) é notificado(a) e pode enviar uma justificação no prazo de ${diasPrazo} dias úteis.</span></div>`,
        visivelSe: (v) => v.estado === 'falta_injustificada' && r?.estado !== 'falta_injustificada',
      },
      {
        nome: 'aviso_pendente', tipo: 'html',
        conteudo: html`<div class="banner banner-info mb-0">${icone('info', 16)}<span>Há uma justificação por analisar para este dia. Alterar para «Falta justificada» aceita-a.</span></div>`,
        visivelSe: () => r?.justificacao_estado === 'pendente',
      },
      { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', linhas: 3, maxLength: 1000, valor: r?.observacoes || '', placeholder: 'Ex.: Consulta médica de manhã (declaração entregue).' },
    ],
    textoSubmeter: 'Guardar estado',
    iconeSubmeter: 'check',
    aoSubmeter: (v) => {
      const corpo = { estado: v.estado, observacoes: v.observacoes };
      // Só enviamos as horas se mudaram (assim não apagamos horas que já estavam registadas)
      if (presenca(v)) {
        if ((v.hora_entrada || null) !== horaInicial.entrada) corpo.hora_entrada = v.hora_entrada;
        if ((v.hora_saida || null) !== horaInicial.saida) corpo.hora_saida = v.hora_saida;
      }
      return api(`/assiduidade/${m.id}/${data}`, { metodo: 'PUT', corpo });
    },
  });
  if (!resultado?.registo) return;
  const novo = resultado.registo;
  const notificado = novo.estado === 'falta_injustificada' && r?.estado !== 'falta_injustificada';
  toast({
    tipo: 'sucesso',
    titulo: 'Estado atualizado',
    mensagem: `${m.nome} — ${infoEstado(novo.estado).rotulo} (${formatarData(data)}).${notificado ? ' O(a) trabalhador(a) foi notificado(a).' : ''}`,
  });
  recarregar({ silencioso: true });
  atualizarContadores();
}

function justificacaoDoMembro(m, data) {
  return {
    funcionario_id: m.id, nome: m.nome, numero_mecanografico: m.numero_mecanografico, unidade_sigla: m.unidade_sigla,
    data, justificacao: m.registo?.justificacao || '', atualizado_em: null,
  };
}

async function analisarJustificacao(j) {
  if (!j) return;
  const conteudo = el('div', { class: 'eq-analise' });
  conteudo.innerHTML = html`
    <div class="eq-analise-pessoa">${avatar(j.nome, { tamanho: 40 })}
      <div><strong>${j.nome}</strong><span class="texto-suave">N.º ${j.numero_mecanografico} · ${j.unidade_sigla}</span></div>
    </div>
    <dl class="info-grelha">
      <div class="info-item"><dt>Dia da falta</dt><dd>${dataComDia(j.data)}</dd></div>
      <div class="info-item"><dt>Justificação enviada</dt><dd>${j.atualizado_em ? tempoRelativo(j.atualizado_em) : '—'}</dd></div>
    </dl>
    <div>
      <p class="campo-rotulo mb-2">Justificação apresentada</p>
      <blockquote class="eq-citacao">${j.justificacao || '(sem texto)'}</blockquote>
    </div>
    <div class="campo">
      <label class="campo-rotulo" for="eq-obs-decisao">Observações para o(a) trabalhador(a) <span class="texto-fraco">(opcional)</span></label>
      <textarea id="eq-obs-decisao" class="controlo" rows="3" maxlength="1000" placeholder="Ex.: Declaração médica recebida nos Recursos Humanos."></textarea>
    </div>
    <p class="campo-ajuda">Aceitar → o dia passa a «Falta justificada». Recusar → mantém-se «Falta injustificada». A decisão é comunicada ao trabalhador por notificação.</p>`;

  const decidir = (decisao) => async () => {
    const observacoes = conteudo.querySelector('#eq-obs-decisao').value.trim() || null;
    await api(`/assiduidade/${j.funcionario_id}/${j.data}/decisao`, { metodo: 'POST', corpo: { decisao, observacoes } });
    return decisao;
  };
  const decisao = await modal({
    titulo: 'Analisar justificação de falta',
    icone: 'prancheta-check',
    conteudo,
    botoes: [
      { texto: 'Cancelar', tipo: 'fantasma', valor: null, alinharEsquerda: true },
      { texto: 'Recusar justificação', tipo: 'perigo', icone: 'x', valor: 'recusada', aoClicar: decidir('recusada') },
      { texto: 'Aceitar justificação', tipo: 'sucesso', icone: 'check', valor: 'aceite', aoClicar: decidir('aceite') },
    ],
  });
  if (!decisao) return;
  toast({
    tipo: decisao === 'aceite' ? 'sucesso' : 'aviso',
    titulo: decisao === 'aceite' ? 'Justificação aceite' : 'Justificação recusada',
    mensagem: `${j.nome} — falta de ${formatarData(j.data)} ${decisao === 'aceite' ? 'passou a justificada' : 'mantém-se injustificada'}. O(a) trabalhador(a) foi notificado(a).`,
  });
  recarregar({ silencioso: true });
  atualizarContadores();
}

// =====================================================================================
// Separador "Mapa mensal"
// =====================================================================================

function montarMapa(corpo) {
  corpo.innerHTML = html`
    <div class="barra-filtros eq-barra">
      <div class="navegador-data" role="group" aria-label="Escolher o mês">
        <button type="button" class="btn-icone" data-mes="-1" aria-label="Mês anterior" title="Mês anterior">${icone('chevron-esquerda', 18)}</button>
        <input type="month" class="controlo eq-mes" value="${estado.mes}" aria-label="Mês">
        <button type="button" class="btn-icone" data-mes="1" aria-label="Mês seguinte" title="Mês seguinte">${icone('chevron-direita', 18)}</button>
        <button type="button" class="btn btn-secundario btn-pequeno" data-mes="atual">Este mês</button>
      </div>
      <span class="data-legivel eq-mes-legivel">${nomeMes(estado.mes)}</span>
      <span class="espacador"></span>
      ${htmlSeletorUnidade()}
      ${htmlPesquisa()}
      <button type="button" class="btn btn-secundario btn-pequeno" data-imprimir title="Imprimir o mapa">${icone('documento', 16)}Imprimir</button>
    </div>
    <div class="eq-mapa-conteudo"><section class="cartao">${esqueleto(8)}</section></div>`;
  carregarMapa();
}

async function carregarMapa({ silencioso = false } = {}) {
  const n = ++pedido;
  const conteudo = raiz?.querySelector('.eq-mapa-conteudo');
  if (!conteudo) return;
  const legivel = raiz.querySelector('.eq-mes-legivel');
  if (legivel) legivel.textContent = nomeMes(estado.mes);
  if (dadosMapa && !silencioso) conteudo.classList.add('a-atualizar');
  try {
    const q = new URLSearchParams({ mes: estado.mes });
    if (estado.unidade) q.set('unidade_id', estado.unidade);
    const r = await api(`/assiduidade/mapa?${q}`);
    if (n !== pedido || !raiz || estado.separador !== 'mapa') return;
    dadosMapa = r || { dias: [], membros: [] };
    desenharMapa();
  } catch (e) {
    if (n !== pedido || !raiz) return;
    if (silencioso && dadosMapa) return;
    dadosMapa = null;
    erroCarregamento(conteudo, e, () => carregarMapa());
  } finally {
    if (n === pedido) raiz?.querySelector('.eq-mapa-conteudo')?.classList.remove('a-atualizar');
  }
}

// As colunas de totais ficam "coladas" à direita (position: sticky) para estarem sempre visíveis
// mesmo quando os dias do mês não cabem no ecrã. Cada coluna ocupa 26 px + 2 px de espaçamento.
const LARGURA_TOTAL = 28;
const N_TOTAIS = 6;
const direitaTotal = (i) => (N_TOTAIS - 1 - i) * LARGURA_TOTAL;

function chipLtfp(alerta) {
  if (!alerta?.nivel) return '';
  return alerta.nivel === 'critico'
    ? chip('Crítico', '#dc2626', { solido: true, pequeno: true, icone: 'alerta-triangulo', titulo: alerta.texto, classe: 'eq-ltfp' })
    : chip('Alerta', '#ea580c', { pequeno: true, icone: 'alerta-circulo', titulo: alerta.texto, classe: 'eq-ltfp' });
}

function desenharMapa() {
  const d = dadosMapa;
  const conteudo = raiz.querySelector('.eq-mapa-conteudo');
  const dias = d.dias || [];
  const naoUteis = new Set(d.dias_nao_uteis || []);
  const hoje = diaDeHoje();
  const todos = d.membros || [];
  const membros = todos.filter(correspondePesquisa);
  const totais = colunasTotais();
  const limites = d.limites || constantes().limites_faltas_injustificadas
    || { alerta: { consecutivas: 3, interpoladas: 5 }, critico: { consecutivas: 5, interpoladas: 10 } };
  const diasUteis = dias.filter((x) => !naoUteis.has(x)).length;
  const comAlerta = todos.filter((m) => m.alerta_ltfp?.nivel);

  const celula = (m, dia) => {
    const est = m.dias?.[dia];
    const editavel = !ehProprio(m);
    const classes = [];
    if (dia === hoje) classes.push('hoje');
    if (editavel) classes.push('editavel');
    const extra = editavel ? html` data-f="${m.id}" data-d="${dia}"` : '';
    if (!est) {
      classes.push('celula-vazia');
      if (naoUteis.has(dia)) classes.push('fim-de-semana');
      if (dia > hoje) classes.push('futuro');
      return html`<td class="${classes.join(' ')}"${extra} title="${m.nome} · ${dataComDia(dia)}: sem registo"></td>`;
    }
    const info = infoEstado(est);
    const pendente = (m.pendentes || []).includes(dia);
    classes.push('celula-estado');
    if (pendente) classes.push('pendente');
    if (est === 'falta_injustificada') classes.push('injustificada');
    const titulo = `${m.nome} · ${dataComDia(dia)}: ${info.rotulo}${pendente ? ' (justificação pendente)' : ''}`;
    return html`<td class="${classes.join(' ')}" style="--cor:${info.cor}"${extra} title="${titulo}">${info.letra}</td>`;
  };

  const linhas = membros.map((m) => html`<tr>
    <td class="nome"><div class="eq-mapa-pessoa">
      <div class="eq-mapa-pessoa-texto">
        <span class="eq-mapa-nome" title="${m.nome}">${m.nome}</span>
        <span class="eq-mapa-sub" title="${m.cargo || ''}">N.º ${m.numero_mecanografico} · ${m.unidade_sigla}${m.cargo ? ` · ${m.cargo}` : ''}</span>
      </div>${chipLtfp(m.alerta_ltfp)}
    </div></td>
    ${dias.map((dia) => celula(m, dia))}
    ${totais.map((t, i) => {
      const n = t.estados.reduce((soma, e) => soma + (Number(m.totais?.[e]) || 0), 0);
      const classes = ['eq-total', i === 0 ? 'primeiro-total' : '', n === 0 ? 'zero' : '', t.perigo && n > 0 ? 'perigo' : ''].filter(Boolean).join(' ');
      return html`<td class="${classes}" style="right:${direitaTotal(i)}px" title="${t.titulo}: ${n}">${n}</td>`;
    })}
  </tr>`);

  const avisos = comAlerta.length ? html`<div class="eq-avisos-ltfp">
    <div class="banner ${comAlerta.some((m) => m.alerta_ltfp.nivel === 'critico') ? 'banner-perigo' : 'banner-aviso'}">${icone('alerta-triangulo', 18)}
      <div><strong>${pluralizar(comAlerta.length, 'trabalhador', 'trabalhadores')} com faltas injustificadas a acompanhar em ${d.ano || estado.mes.slice(0, 4)} (LTFP)</strong>
        <ul>${comAlerta.map((m) => html`<li><strong>${m.nome}</strong> — ${m.alerta_ltfp.texto}</li>`)}</ul></div>
    </div></div>` : '';

  conteudo.innerHTML = html`${avisos}
    <section class="cartao eq-mapa-cartao">
      <div class="cartao-cabecalho">
        <div>
          <h3 class="cartao-titulo">${icone('calendario', 18)}Mapa de assiduidade — ${nomeMes(estado.mes)}</h3>
          <p class="cartao-subtitulo">${pluralizar(membros.length, 'trabalhador', 'trabalhadores')} · ${diasUteis} dias úteis · clique num dia para alterar o estado</p>
        </div>
      </div>
      ${membros.length ? html`<div class="eq-mapa-contentor">
        <table class="grelha-mensal eq-grelha">
          <thead>
            <tr>
              <th class="nome" rowspan="2" scope="col">Trabalhador(a)</th>
              ${dias.map((dia) => html`<th class="dia-semana${naoUteis.has(dia) ? ' fim-de-semana' : ''}" scope="col">${letraDiaSemana(dia)}</th>`)}
              <th class="eq-totais-titulo primeiro-total" colspan="${totais.length}" scope="colgroup" style="right:0">Totais</th>
            </tr>
            <tr>
              ${dias.map((dia) => html`<th class="dia-numero${naoUteis.has(dia) ? ' fim-de-semana' : ''}${dia === hoje ? ' hoje' : ''}" scope="col" title="${dataComDia(dia)}${naoUteis.has(dia) ? ' (fim de semana / feriado)' : ''}"><span>${Number(dia.slice(8))}</span></th>`)}
              ${totais.map((t, i) => html`<th class="eq-total${i === 0 ? ' primeiro-total' : ''}" scope="col" style="right:${direitaTotal(i)}px" title="${t.titulo}">${t.letra}</th>`)}
            </tr>
          </thead>
          <tbody>${linhas}</tbody>
        </table>
      </div>` : html`<div class="cartao-corpo-vazio">${estadoVazio({
        icone: 'calendario', titulo: todos.length ? 'Nenhum trabalhador encontrado' : 'Sem trabalhadores',
        texto: todos.length ? 'Ajuste a pesquisa para ver o mapa.' : 'Não há trabalhadores nesta unidade.', compacto: true,
      })}</div>`}
      <div class="eq-mapa-rodape">
        <div>
          <p class="eq-legenda-titulo">Legenda</p>
          <ul class="eq-legenda-estados">
            ${lista('estados_assiduidade').map((e) => html`<li><span class="celula-estado${e.chave === 'falta_injustificada' ? ' injustificada' : ''}" style="--cor:${e.cor}">${e.letra}</span>${e.rotulo}</li>`)}
            <li><span class="celula-estado amostra-pendente" style="--cor:#dc2626">I</span>Justificação pendente</li>
            <li><span class="amostra-vazia"></span>Sem registo</li>
            <li><span class="amostra-fds"></span>Fim de semana / feriado</li>
            <li><span class="amostra-hoje"></span>Hoje</li>
          </ul>
        </div>
        <div class="eq-ltfp-nota">
          <p class="eq-legenda-titulo">Faltas injustificadas (LTFP)</p>
          <p>${chipLtfp({ nivel: 'alerta', texto: 'Alerta' })} a partir de ${limites.alerta.consecutivas} faltas seguidas ou ${limites.alerta.interpoladas} interpoladas no ano civil.</p>
          <p>${chipLtfp({ nivel: 'critico', texto: 'Crítico' })} ${limites.critico.consecutivas} seguidas ou ${limites.critico.interpoladas} interpoladas — podem fundamentar procedimento disciplinar, nos termos da alínea g) do n.º 3 do art. 297.º da Lei n.º 35/2014 (LTFP).</p>
          <p>Totais: P presenças · V férias · D doença · Out outras ausências justificadas · J faltas justificadas · I faltas injustificadas.</p>
        </div>
      </div>
    </section>`;
}

// Clique numa célula do mapa → abre "Alterar estado" desse dia (com os dados completos do dia)
async function editarCelula(td) {
  const id = Number(td.dataset.f);
  const data = td.dataset.d;
  const pessoa = dadosMapa?.membros?.find((x) => x.id === id);
  if (!pessoa) return;
  td.classList.add('a-atualizar');
  let membro = { ...pessoa, registo: pessoa.dias?.[data] ? { estado: pessoa.dias[data] } : null };
  let dia = null;
  try {
    const q = new URLSearchParams({ data });
    if (estado.unidade) q.set('unidade_id', estado.unidade);
    dia = await api(`/assiduidade/equipa?${q}`);
    membro = dia?.membros?.find((x) => x.id === id) || membro;
  } catch { /* usa o que o mapa já sabe */ }
  td.classList.remove('a-atualizar');
  // Dia com justificação por decidir → abre logo a análise
  if (membro.registo?.justificacao_estado === 'pendente') {
    const j = dia?.justificacoes?.find((x) => x.funcionario_id === id && x.data === data);
    analisarJustificacao(j || justificacaoDoMembro(membro, data));
    return;
  }
  alterarEstado(membro, data);
}
