// =====================================================================================
// paginas/obra-detalhe.js — ficha de uma obra (#/obras/:id)
// -------------------------------------------------------------------------------------
// Mostra (GET /api/obras/:id):
//  • cabeçalho: código, designação, estado, tipo, unidade responsável, atraso;
//  • execução: % executada, prazo decorrido e dados da obra (entidade, valor, datas, técnico...);
//  • percurso típico do tipo de obra com o passo atual destacado (spec 05 "OBRAS");
//  • vistorias (ocorrências VT-…) com estado e resultado — cada uma abre a ocorrência;
//  • histórico (obra_historico), localização no mapa e técnico responsável.
// Ações (só as que vêm em acoes_permitidas):
//  • "Atualizar obra"   → PUT  /api/obras/:id            (estado, %, fim previsto, técnico, dados da obra
//                                                          — designação, descrição, morada, freguesia,
//                                                          entidade, valor, início — e a mensagem)
//  • "Agendar vistoria" → POST /api/obras/:id/vistorias  (tipo, data/hora, técnicos, instruções):
//    cria uma ocorrência do tipo vistoria já com a equipa — os técnicos recebem-na no telemóvel.
//    Sem a extensão da assiduidade, a lista de técnicos não tem «Só disponíveis hoje».
// Atualiza-se sozinha quando a obra ou uma das suas vistorias muda (WebSocket "atualizacao").
// =====================================================================================
import { api } from '../api.js';
import { obterUtilizador } from '../sessao.js';
import { rotulo, cor, item, lista, moduloAtivo } from '../constantes.js';
import {
  html, icone, sigla, avatar, chipEstado, barraProgresso, linhaTempo, tabela, estadoVazio, carregando,
  erroCarregamento, formatarData, formatarDataHora, formatarMoeda, tempoRelativo, tempoNaFrase, toast, formularioModal,
  aoAtualizar, criarMapa, marcadorMapa, dataIso, paraData, pluralizar, formatarPercentagem, telefone,
} from '../ui.js';
import { definirTitulo, atualizarContadores } from '../layout.js';
import {
  garantirEstilosObras, chipObra, etiquetaTipo, estaAtrasada, diasDeAtraso, corProgresso, freguesiaCurta,
  nomeCurto, normalizar, significadoEstado, exemploMensagem, proximoPasso, desenharPercurso, ehObraPublica,
  tipoVistoriaSugerido, ordenarTecnicos, opcoesTecnico, rotuloTecnico, opcoesFreguesias,
} from './obras-comum.js';

let raiz = null;
let obraId = null;
let obra = null;
let mapa = null;
let coordenadasMapa = '';      // só recria o mapa se a localização mudar

const ROTULO_ENTIDADE = { empreitada: 'Empreiteiro', rede_smas: 'Empreiteiro', particular: 'Requerente / titular', loteamento: 'Promotor' };

// =====================================================================================
// Ciclo de vida
// =====================================================================================
export async function render(contentor, params = {}) {
  raiz = contentor;
  obraId = params.id;
  obra = null;
  mapa = null;
  coordenadasMapa = '';
  await garantirEstilosObras();
  if (raiz !== contentor) return;
  carregando(contentor, 'A carregar a obra…');
  await carregar();

  // Tempo real: a própria obra mudou, ou mudou uma das suas vistorias
  aoAtualizar(['obra', 'ocorrencia'], (d) => {
    if (!obra || !d) return;
    if (d.recurso === 'obra' && d.id != null && String(d.id) !== String(obraId)) return;
    if (d.recurso === 'ocorrencia' && d.id != null && !(obra.vistorias || []).some((v) => String(v.id) === String(d.id))) return;
    carregar({ silencioso: true });
  });
}

export function destruir() {
  raiz = null;
  obra = null;
  mapa = null;
}

async function carregar({ silencioso = false } = {}) {
  const contentor = raiz;
  let dados;
  try {
    dados = await api(`/obras/${encodeURIComponent(obraId)}`);
  } catch (erro) {
    if (raiz !== contentor || silencioso) return;
    mostrarErro(erro);
    return;
  }
  if (raiz !== contentor) return;
  obra = dados?.obra || dados;
  definirTitulo(`Obra ${obra.codigo || ''}`.trim(), obra.designacao || '');
  desenhar();
}

function mostrarErro(erro) {
  const voltar = { texto: 'Voltar às obras', href: hashLista(), icone: 'seta-esquerda' };
  if (erro?.estado === 404) {
    raiz.innerHTML = estadoVazio({ icone: 'capacete', titulo: 'Obra não encontrada', texto: 'A obra pedida não existe ou foi removida.', acao: voltar });
  } else if (erro?.estado === 403) {
    raiz.innerHTML = estadoVazio({ icone: 'cadeado', titulo: 'Sem acesso a esta obra', texto: 'O seu perfil não tem acesso às obras do concelho (só as unidades de obras, urbanismo/loteamentos e engenharia).', acao: voltar });
  } else {
    erroCarregamento(raiz, erro, () => { if (raiz) { carregando(raiz); carregar(); } });
  }
}

function hashLista() {
  try { return sessionStorage.getItem('cmm.obras.lista') || '#/obras'; } catch { return '#/obras'; }
}

const pode = (acao) => (obra?.acoes_permitidas || []).includes(acao);
const vistoriasPendentes = () => (obra?.vistorias || []).filter((v) => !['resolvida', 'encerrada', 'arquivada'].includes(v.estado));
const unidadeDaObra = () => obra.unidade || { id: obra.unidade_id, sigla: obra.unidade_sigla, nome: obra.unidade_nome };

// =====================================================================================
// Desenho (a primeira vez cria a estrutura; nas atualizações só preenche as caixas)
// =====================================================================================
function desenhar() {
  if (!raiz.querySelector('.pagina-obra')) {
    raiz.innerHTML = html`
      <div class="pagina-obra">
        <a class="link-acao voltar-obras" href="${hashLista()}">${icone('seta-esquerda', 14)}Obras do concelho</a>
        <header class="cabecalho-detalhe obra-cabecalho"></header>
        <div class="obra-avisos"></div>
        <div class="detalhe">
          <div class="detalhe-principal">
            <section class="cartao obra-execucao"></section>
            <section class="cartao obra-percurso"></section>
            <section class="cartao obra-vistorias"></section>
            <section class="cartao obra-historico"></section>
          </div>
          <aside class="detalhe-lateral">
            <section class="cartao obra-acoes"></section>
            <section class="cartao obra-local">
              <div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('mapa-pin', 18)}Localização</h3><span class="obra-local-link"></span></div>
              <div class="obra-local-mapa"></div>
              <p class="obra-local-morada texto-pequeno texto-suave"></p>
            </section>
            <section class="cartao obra-tecnico"></section>
          </aside>
        </div>
      </div>`;
    raiz.addEventListener('click', aoClicar);
  }
  desenharCabecalho();
  desenharAvisos();
  desenharExecucao();
  desenharPercursoObra();
  desenharVistorias();
  desenharHistorico();
  desenharAcoes();
  desenharLocal();
  desenharTecnico();
}

function aoClicar(ev) {
  const botao = ev.target.closest('[data-acao]');
  if (!botao || !raiz?.contains(botao)) return;
  if (botao.dataset.acao === 'atualizar') abrirAtualizar(botao);
  else if (botao.dataset.acao === 'vistoria') abrirAgendarVistoria(botao);
}

// ---------- Cabeçalho ----------
function desenharCabecalho() {
  const un = unidadeDaObra();
  const atrasada = estaAtrasada(obra);
  raiz.querySelector('.obra-cabecalho').innerHTML = html`
    <div class="cabecalho-detalhe-topo">
      <span class="numero-oc obra-codigo">${obra.codigo}</span>
      ${chipObra(obra.estado)}
      ${etiquetaTipo(obra.tipo, { completo: true })}
      ${un?.sigla ? html`<span title="${un.nome || ''}">${sigla(un.sigla, un.cor || '#0e4f86')}</span>` : ''}
      ${atrasada ? html`<span class="badge-atrasada grande">${icone('alerta-triangulo', 13)}Atrasada ${diasDeAtraso(obra)} dias</span>` : ''}
    </div>
    <h2 class="cabecalho-detalhe-titulo">${obra.designacao}</h2>
    <div class="cabecalho-detalhe-meta">
      ${obra.morada || obra.freguesia ? html`<span>${icone('mapa-pin', 14)}${[obra.morada, freguesiaCurta(obra.freguesia)].filter(Boolean).join(' · ')}</span>` : ''}
      ${obra.entidade ? html`<span>${icone('predio', 14)}${obra.entidade}</span>` : ''}
      ${un?.nome ? html`<span>${icone('edificio', 14)}${un.nome}</span>` : ''}
      ${obra.atualizada_em ? html`<span title="${formatarDataHora(obra.atualizada_em)}">${icone('clock', 14)}Atualizada ${tempoNaFrase(obra.atualizada_em)}</span>` : ''}
    </div>`;
}

// ---------- Avisos (atraso; aguarda vistoria sem vistoria agendada) ----------
function desenharAvisos() {
  const avisos = [];
  if (estaAtrasada(obra)) {
    avisos.push(html`<div class="banner banner-perigo">${icone('alerta-triangulo', 18)}<span><strong>Prazo ultrapassado</strong> — o fim previsto era ${formatarData(obra.data_fim_prevista)} (há ${pluralizar(diasDeAtraso(obra), 'dia', 'dias')}).
      ${pode('editar') ? 'Reveja o prazo ou registe o motivo em «Atualizar obra».' : ''}</span></div>`);
  }
  if (obra.estado === 'aguarda_vistoria' && !vistoriasPendentes().length) {
    avisos.push(html`<div class="banner banner-aviso">${icone('prancheta-check', 18)}<span>A obra aguarda vistoria, mas ainda não há nenhuma agendada.</span>
      ${pode('agendar_vistoria') ? html`<button type="button" class="btn btn-secundario btn-pequeno faixa-link" data-acao="vistoria">${icone('calendario', 14)}Agendar vistoria</button>` : ''}</div>`);
  }
  raiz.querySelector('.obra-avisos').innerHTML = html`${avisos}`;
}

// ---------- Execução e dados da obra ----------
function prazoDecorrido() {
  const ini = paraData(obra.data_inicio);
  const fim = paraData(obra.data_fim_prevista);
  if (!ini || !fim || fim <= ini) return null;
  const hoje = paraData(dataIso());
  return Math.round(((hoje - ini) / (fim - ini)) * 100);
}

// 'faltam 12 dias' · 'faltam 10 meses' · 'hoje' · 'há 3 dias'
function distanciaPrazo(data) {
  const d = paraData(data);
  if (!d) return '';
  const dias = Math.round((d - paraData(dataIso())) / 86400000);
  if (dias === 0) return 'hoje';
  if (dias < 0) return `há ${pluralizar(-dias, 'dia', 'dias')}`;
  if (dias <= 60) return `falta${dias === 1 ? '' : 'm'} ${pluralizar(dias, 'dia', 'dias')}`;
  return `faltam ${Math.round(dias / 30.4)} meses`;
}

function desenharExecucao() {
  const pct = Math.max(0, Math.min(100, Math.round(Number(obra.percentagem) || 0)));
  const prazo = prazoDecorrido();
  const terminada = ['concluida', 'arquivada'].includes(item('estados_obra', obra.estado)?.grupo);
  const publica = ehObraPublica(obra.tipo);
  const fimTexto = obra.data_fim_prevista
    ? html`${formatarData(obra.data_fim_prevista)}${!terminada ? html` <span class="texto-suave">(${distanciaPrazo(obra.data_fim_prevista)})</span>` : ''}`
    : '—';
  const tecnico = obra.tecnico?.nome || obra.tecnico_nome;
  const un = unidadeDaObra();
  // O prazo decorrido só faz sentido depois do início dos trabalhos e antes do fim da obra
  const comecou = ['em_curso', 'vistoria', 'parada'].includes(item('estados_obra', obra.estado)?.grupo);
  const mostrarPrazo = prazo != null && prazo >= 0 && comecou && !terminada;
  const corPrazo = prazo > 100 ? '#dc2626' : prazo > pct + 15 ? '#ca8a04' : '#94a3b8';

  raiz.querySelector('.obra-execucao').innerHTML = html`
    <div class="cartao-cabecalho">
      <div><h3 class="cartao-titulo">${icone('grafico', 18)}Execução</h3>
        <p class="cartao-subtitulo">${publica ? 'Percentagem dos autos de medição sobre o preço contratual.' : 'Estimativa registada pela fiscalização / técnico responsável.'}</p></div>
    </div>
    <div class="execucao">
      <div class="execucao-numero" style="--execucao-cor:${corProgresso(obra) || 'var(--cor-primaria)'};--pct:${pct}" role="img" aria-label="${formatarPercentagem(pct)} executado">
        <strong>${formatarPercentagem(pct)}</strong><span>executado</span>
      </div>
      <div class="execucao-barras">
        <div class="execucao-linha"><span class="execucao-rotulo">Execução</span>${barraProgresso(pct, { cor: corProgresso(obra) })}</div>
        ${mostrarPrazo ? html`<div class="execucao-linha"><span class="execucao-rotulo">Prazo decorrido</span>
          <div class="progresso"><div class="progresso-pista" role="progressbar" aria-valuenow="${prazo}" aria-valuemin="0" aria-valuemax="100">
            <div class="progresso-barra" style="width:${Math.min(prazo, 100)}%;background:${corPrazo}"></div></div>
            <span class="progresso-texto${prazo > 100 ? ' texto-perigo' : ''}">${formatarPercentagem(prazo)}</span></div></div>` : ''}
        <p class="execucao-nota texto-pequeno texto-suave">${obra.data_inicio ? `Início ${formatarData(obra.data_inicio)}` : 'Sem data de início'} · Fim previsto ${obra.data_fim_prevista ? formatarData(obra.data_fim_prevista) : '—'}${
          mostrarPrazo && prazo > pct + 15 && prazo <= 100 ? html` · <span class="texto-aviso">execução abaixo do prazo decorrido</span>` : ''}${
          mostrarPrazo && prazo > 100 ? html` · <span class="texto-perigo">prazo ultrapassado</span>` : ''}</p>
      </div>
    </div>
    ${obra.descricao ? html`<p class="obra-descricao">${obra.descricao}</p>` : ''}
    <dl class="info-grelha obra-info">
      <div class="info-item"><dt>${ROTULO_ENTIDADE[obra.tipo] || 'Entidade'}</dt><dd>${obra.entidade || '—'}</dd></div>
      <div class="info-item"><dt>Valor (sem IVA)</dt><dd>${obra.valor != null ? formatarMoeda(obra.valor) : '—'}</dd></div>
      <div class="info-item"><dt>Início</dt><dd>${formatarData(obra.data_inicio)}</dd></div>
      <div class="info-item"><dt>Fim previsto</dt><dd>${fimTexto}${estaAtrasada(obra) ? html`<span class="badge-atrasada">${icone('alerta-triangulo', 12)}Atrasada</span>` : ''}</dd></div>
      <div class="info-item"><dt>Conclusão</dt><dd>${obra.data_conclusao ? formatarData(obra.data_conclusao) : html`<span class="texto-suave">—</span>`}</dd></div>
      <div class="info-item"><dt>Técnico responsável</dt><dd>${tecnico || html`<span class="texto-suave">Por atribuir</span>`}</dd></div>
      <div class="info-item"><dt>Unidade responsável</dt><dd>${un?.sigla ? html`<span title="${un.nome || ''}">${un.sigla}</span>` : '—'}${un?.nome ? html`<span class="info-sub">${un.nome}</span>` : ''}</dd></div>
      <div class="info-item"><dt>Freguesia</dt><dd>${freguesiaCurta(obra.freguesia) || '—'}</dd></div>
      <div class="info-item"><dt>Morada</dt><dd>${obra.morada || '—'}</dd></div>
    </dl>`;
}

// ---------- Percurso típico ----------
function desenharPercursoObra() {
  const proximo = proximoPasso(obra);
  raiz.querySelector('.obra-percurso').innerHTML = html`
    <div class="cartao-cabecalho">
      <div><h3 class="cartao-titulo">${icone('percurso', 18)}Percurso da obra</h3>
        <p class="cartao-subtitulo">Percurso típico de: ${rotulo('tipos_obra', obra.tipo)}${['suspensa', 'embargada'].includes(obra.estado) ? ' — a execução está interrompida' : ''}.</p></div>
    </div>
    ${desenharPercurso(obra)}
    <div class="percurso-nota" style="--passo-cor:${cor('estados_obra', obra.estado)}">
      <div class="percurso-nota-estado">${chipObra(obra.estado)}<span>${significadoEstado(obra.estado)}</span></div>
      ${proximo ? html`<div class="percurso-nota-proximo">${icone('seta-direita', 14)}<span><strong>Próximo passo:</strong> ${proximo}</span></div>` : ''}
    </div>`;
}

// ---------- Vistorias ----------
// 'Vistoria de receção provisória' → 'Receção provisória' (o rótulo completo fica no tooltip)
function tipoVistoriaCurto(chave) {
  const completo = rotulo('tipos_vistoria', chave);
  const curto = completo.replace(/^Vistoria (de |para |da )?/i, '');
  return curto.charAt(0).toUpperCase() + curto.slice(1);
}

// Equipa da vistoria: cada técnico com o seu estado (por iniciar, a caminho, no local, concluído)
function equipaVistoria(v) {
  const equipa = Array.isArray(v.equipa) ? v.equipa : [];
  if (equipa.length) {
    return html`<div class="equipa-vistoria">${equipa.map((e) => html`<span class="equipa-vistoria-membro" title="${e.nome} — ${rotulo('estados_equipa', e.estado)}">
      <span class="ponto" style="background:${cor('estados_equipa', e.estado)}"></span>${nomeCurto(e.nome)}</span>`)}</div>`;
  }
  const total = Number(v.equipa_total) || 0;
  if (!total) return html`<span class="texto-fraco">—</span>`;
  return html`<div class="celula-principal"><span>${pluralizar(total, 'técnico', 'técnicos')}</span><span class="celula-sub">${Number(v.equipa_concluidos) || 0}/${total} concluíram</span></div>`;
}

function desenharVistorias() {
  const caixa = raiz.querySelector('.obra-vistorias');
  const vistorias = [...(obra.vistorias || [])].sort((a, b) => String(b.data_agendada || b.criada_em || '').localeCompare(String(a.data_agendada || a.criada_em || '')));
  const pendentes = vistoriasPendentes().length;
  caixa.innerHTML = html`
    <div class="cartao-cabecalho">
      <div><h3 class="cartao-titulo">${icone('prancheta-check', 18)}Vistorias</h3>
        <p class="cartao-subtitulo">${vistorias.length ? `${pluralizar(vistorias.length, 'vistoria', 'vistorias')} · ${pluralizar(pendentes, 'por realizar', 'por realizar')}` : 'Inspeções, receções e vistorias de utilização desta obra.'}</p></div>
      ${pode('agendar_vistoria') ? html`<button type="button" class="link-acao link-botao" data-acao="vistoria">${icone('plus', 14)}Agendar vistoria</button>` : ''}
    </div>
    <div class="cartao-tabela"></div>`;
  caixa.querySelector('.cartao-tabela').replaceChildren(tabela({
    linhas: vistorias,
    compacta: true,
    colunas: [
      { titulo: 'N.º', largura: '118px', render: (v) => html`<a class="numero-oc" href="#/ocorrencias/${v.id}">${v.numero}</a>` },
      { titulo: 'Tipo', render: (v) => (v.tipo_vistoria
        ? html`<span class="vistoria-tipo" title="${rotulo('tipos_vistoria', v.tipo_vistoria)}">${tipoVistoriaCurto(v.tipo_vistoria)}</span>`
        : html`<span class="vistoria-tipo">${v.assunto || 'Vistoria'}</span>`) },
      { titulo: 'Agendada para', largura: '132px',
        render: (v) => (v.data_agendada ? html`<div class="celula-principal"><span>${formatarDataHora(v.data_agendada)}</span><span class="celula-sub">${tempoRelativo(v.data_agendada)}</span></div>` : html`<span class="texto-fraco">—</span>`) },
      { titulo: 'Equipa', largura: '140px', render: equipaVistoria },
      { titulo: 'Estado', largura: '128px', render: (v) => chipEstado('estados_ocorrencia', v.estado) },
      { titulo: 'Resultado', largura: '140px', render: (v) => (v.resultado_vistoria ? chipEstado('resultados_vistoria', v.resultado_vistoria) : html`<span class="texto-fraco">Por realizar</span>`) },
    ],
    aoClicar: (v) => { location.hash = `#/ocorrencias/${v.id}`; },
    vazio: { icone: 'prancheta-check', titulo: 'Sem vistorias', texto: pode('agendar_vistoria') ? 'Use «Agendar vistoria» para enviar técnicos ao local.' : 'Ainda não foi agendada nenhuma vistoria a esta obra.' },
  }));
}

// ---------- Histórico ----------
function itensHistorico() {
  const h = [...(obra.historico || [])].sort((a, b) => String(a.criado_em || '').localeCompare(String(b.criado_em || '')) || (a.id || 0) - (b.id || 0));
  let estadoAnterior = null;
  let pctAnterior = null;
  const itens = h.map((r) => {
    const msg = String(r.mensagem || '');
    const mudouEstado = r.estado && r.estado !== estadoAnterior;
    const mudouPct = r.percentagem != null && pctAnterior != null && Number(r.percentagem) !== Number(pctAnterior);
    let titulo = 'Atualização';
    let ic = 'lapis';
    let corItem = '#0e4f86';
    if (/^Vistoria (aprovada|reprovada)/i.test(msg)) {
      titulo = 'Resultado de vistoria'; ic = 'prancheta-check';
      corItem = /aprovada com reservas/i.test(msg) ? '#ca8a04' : /reprovada/i.test(msg) ? '#dc2626' : '#16a34a';
    } else if (/^Vistoria agendada/i.test(msg)) {
      titulo = 'Vistoria agendada'; ic = 'calendario'; corItem = '#7c3aed';
    }
    if (mudouEstado) {
      titulo = estadoAnterior ? `${titulo === 'Atualização' ? 'Estado' : titulo}: ${rotulo('estados_obra', r.estado)}` : `Registo: ${rotulo('estados_obra', r.estado)}`;
      corItem = cor('estados_obra', r.estado);
      if (ic === 'lapis') ic = r.estado === 'concluida' ? 'check-circle' : ['suspensa', 'embargada'].includes(r.estado) ? 'pausa' : 'capacete';
    } else if (mudouPct && titulo === 'Atualização') {
      titulo = `Execução: ${formatarPercentagem(r.percentagem)}`; ic = 'grafico';
    }
    if (r.estado) estadoAnterior = r.estado;
    if (r.percentagem != null) pctAnterior = r.percentagem;
    const meta = [r.funcionario_nome || r.por_nome || 'Sistema', r.funcionario_cargo, r.percentagem != null ? `${formatarPercentagem(r.percentagem)} executado` : null].filter(Boolean).join(' · ');
    return { icone: ic, cor: corItem, titulo, meta, texto: msg, quando: r.criado_em };
  });
  return itens.reverse();   // mais recente primeiro
}

function desenharHistorico() {
  const n = (obra.historico || []).length;
  raiz.querySelector('.obra-historico').innerHTML = html`
    <div class="cartao-cabecalho">
      <div><h3 class="cartao-titulo">${icone('historico', 18)}Histórico</h3>
        <p class="cartao-subtitulo">${n ? `${pluralizar(n, 'registo', 'registos')} · mais recente primeiro` : 'Ainda sem registos.'}</p></div>
    </div>
    ${linhaTempo(itensHistorico())}`;
}

// ---------- Ações ----------
function desenharAcoes() {
  const caixa = raiz.querySelector('.obra-acoes');
  const podeEditar = pode('editar');
  const podeVistoria = pode('agendar_vistoria');
  const pendentes = vistoriasPendentes();
  const vistoriaPrimeiro = podeVistoria && (obra.estado === 'aguarda_vistoria' && !pendentes.length);
  const botaoVistoria = podeVistoria ? html`
    <div class="acao-obra">
      <button type="button" class="btn ${vistoriaPrimeiro || !podeEditar ? 'btn-primario' : 'btn-secundario'} largura-total" data-acao="vistoria">${icone('calendario-check', 16)}Agendar vistoria</button>
      <p class="campo-ajuda">Os técnicos escolhidos recebem a vistoria como tarefa na app do telemóvel.</p>
    </div>` : '';
  const botaoAtualizar = podeEditar ? html`
    <div class="acao-obra">
      <button type="button" class="btn ${vistoriaPrimeiro ? 'btn-secundario' : 'btn-primario'} largura-total" data-acao="atualizar">${icone('lapis', 16)}Atualizar obra</button>
      <p class="campo-ajuda">Estado, execução, prazos, técnico responsável e dados da obra (designação, local, entidade, valor).</p>
    </div>` : '';
  caixa.innerHTML = html`
    <div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('prancheta', 18)}Ações</h3></div>
    ${podeEditar || podeVistoria
      ? html`<div class="pilha acoes-obra">${vistoriaPrimeiro ? [botaoVistoria, botaoAtualizar] : [botaoAtualizar, botaoVistoria]}</div>`
      : html`<p class="texto-suave texto-pequeno mb-0">${icone('olho', 14)} Só consulta — as alterações a esta obra são feitas pela unidade responsável${unidadeDaObra()?.sigla ? ` (${unidadeDaObra().sigla})` : ''}.</p>`}
    ${pendentes.length ? html`<div class="vistorias-pendentes">${pendentes.map((v) => html`
      <a class="vistoria-pendente" href="#/ocorrencias/${v.id}">${icone('prancheta-check', 15)}
        <span><strong>${v.numero}</strong> · ${v.data_agendada ? tempoRelativo(v.data_agendada) : 'sem data'}<span class="texto-suave"> — ${rotulo('estados_ocorrencia', v.estado)}</span></span></a>`)}</div>` : ''}`;
}

// ---------- Localização ----------
async function desenharLocal() {
  const caixa = raiz.querySelector('.obra-local');
  const lat = obra.latitude, lng = obra.longitude;
  caixa.querySelector('.obra-local-morada').textContent = [obra.morada, freguesiaCurta(obra.freguesia)].filter(Boolean).join(' · ') || 'Sem morada registada.';
  const temLocal = lat != null && lng != null && !isNaN(Number(lat)) && !isNaN(Number(lng));
  caixa.querySelector('.obra-local-link').innerHTML = temLocal
    ? html`<a class="link-acao" href="https://www.openstreetmap.org/?mlat=${Number(lat)}&mlon=${Number(lng)}#map=17/${Number(lat)}/${Number(lng)}" target="_blank" rel="noopener">OpenStreetMap ${icone('link-externo', 13)}</a>`
    : '';
  const chave = temLocal ? `${lat},${lng},${obra.estado}` : 'sem';
  if (chave === coordenadasMapa) return;
  coordenadasMapa = chave;
  try { mapa?.remove(); } catch { /* já removido */ }
  mapa = null;
  const contentorMapa = caixa.querySelector('.obra-local-mapa');
  contentorMapa.className = 'obra-local-mapa';
  contentorMapa.innerHTML = '';
  if (!temLocal) {
    contentorMapa.innerHTML = estadoVazio({ icone: 'mapa-pin', titulo: 'Sem coordenadas', texto: 'A localização exata desta obra não foi registada.', compacto: true });
    return;
  }
  contentorMapa.classList.add('mapa', 'pequeno');
  const pagina = raiz;
  try {
    const m = await criarMapa(contentorMapa, { centro: [Number(lat), Number(lng)], zoom: 15 });
    if (raiz !== pagina || !contentorMapa.isConnected) { m.remove(); return; }
    mapa = m;
    marcadorMapa(m, lat, lng, { cor: cor('estados_obra', obra.estado), raio: 10, titulo: `${obra.codigo} — ${obra.designacao}` });
  } catch {
    contentorMapa.className = 'obra-local-mapa';
    contentorMapa.innerHTML = estadoVazio({ icone: 'wifi-off', titulo: 'Mapa indisponível', compacto: true });
  }
}

// ---------- Técnico responsável ----------
function desenharTecnico() {
  const t = obra.tecnico || (obra.tecnico_id ? { id: obra.tecnico_id, nome: obra.tecnico_nome } : null);
  raiz.querySelector('.obra-tecnico').innerHTML = html`
    <div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('capacete', 18)}Técnico responsável</h3></div>
    ${t?.nome ? html`<div class="membro tecnico-responsavel">
        ${avatar(t.nome, { tamanho: 40 })}
        <div class="membro-info">
          <span class="membro-nome">${t.nome}</span>
          <span class="membro-meta">${t.cargo || 'Técnico'}${t.unidade_sigla ? ` · ${t.unidade_sigla}` : ''}</span>
          ${t.telefone ? telefone(t.telefone, { nome: t.nome, classe: 'membro-meta tecnico-telefone' }) : ''}
        </div>
      </div>`
      : html`<p class="texto-suave texto-pequeno mb-0">Ainda não foi atribuído um técnico a esta obra.${pode('editar') ? ' Pode fazê-lo em «Atualizar obra».' : ''}</p>`}`;
}

// =====================================================================================
// Membros (técnicos) — GET /api/unidades/:id/membros (só as unidades que o chefe gere)
// =====================================================================================
async function membrosDe(unidadeId) {
  const u = obterUtilizador() || {};
  const tentativas = [...new Set([unidadeId, u.unidade?.id].filter((x) => x != null))];
  for (const id of tentativas) {
    try {
      const r = await api(`/unidades/${id}/membros`);
      if (Array.isArray(r?.membros)) return r.membros;
    } catch { /* tentar a unidade seguinte */ }
  }
  return [];
}

async function comBotaoOcupado(botao, fn) {
  botao?.classList.add('a-carregar');
  if (botao) botao.disabled = true;
  try { return await fn(); } finally {
    botao?.classList.remove('a-carregar');
    if (botao) botao.disabled = false;
  }
}

// =====================================================================================
// Atualizar obra — PUT /api/obras/:id
// =====================================================================================
async function abrirAtualizar(botao) {
  const membros = await comBotaoOcupado(botao, () => membrosDe(obra.unidade_id ?? obra.unidade?.id));
  if (!raiz || !obra) return;
  const atual = obra;
  const tecnicoAtual = atual.tecnico || (atual.tecnico_id ? { id: atual.tecnico_id, nome: atual.tecnico_nome } : null);
  const ESTADOS_COM_100 = ['rececao_provisoria', 'concluida'];
  let estadoAnterior = atual.estado;

  // Valor atual de um campo de texto/data (vazio → null), para só enviar o que mudou
  const igual = (novo, antigo) => (novo ?? null) === ((antigo === '' ? null : antigo) ?? null);

  const resultado = await formularioModal({
    titulo: 'Atualizar obra',
    subtitulo: `${atual.codigo} — ${atual.designacao}`,
    icone: 'lapis',
    largura: 'largo',
    textoSubmeter: 'Guardar atualização',
    iconeSubmeter: 'check',
    campos: [
      { nome: 'estado', rotulo: 'Estado da obra', tipo: 'select', obrigatorio: true, vazio: false, valor: atual.estado,
        opcoes: lista('estados_obra').map((e) => ({ valor: e.chave, rotulo: e.rotulo, grupo: rotulo('grupos_obra', e.grupo) })),
        ajuda: significadoEstado(atual.estado) },
      { nome: 'percentagem', rotulo: 'Execução (%)', tipo: 'numero', largura: 'metade', min: 0, max: 100, passo: 1,
        valor: Number(atual.percentagem) || 0, ajuda: ehObraPublica(atual.tipo) ? 'Autos de medição ÷ preço contratual.' : 'Estimativa da fiscalização.',
        validar: (v) => (v != null && !Number.isInteger(v) ? 'Indique um número inteiro.' : null) },
      { nome: 'data_fim_prevista', rotulo: 'Fim previsto', tipo: 'data', largura: 'metade', valor: atual.data_fim_prevista || '',
        validar: (v, vs) => (v && vs.data_inicio && v < vs.data_inicio ? 'Não pode ser anterior ao início da obra.' : null) },
      { nome: 'data_conclusao', rotulo: 'Data de conclusão', tipo: 'data', largura: 'metade', valor: atual.data_conclusao || dataIso(),
        visivelSe: (v) => v.estado === 'concluida', ajuda: 'Receção definitiva ou autorização de utilização.' },
      { nome: 'tecnico_id', rotulo: 'Técnico responsável', tipo: 'select', valor: tecnicoAtual?.id ?? '',
        textoVazio: 'Sem técnico atribuído', opcoes: opcoesTecnico(ordenarTecnicos(membros), tecnicoAtual),
        ajuda: membros.length ? 'Se mudar, o novo técnico é notificado.' : 'Não foi possível carregar a lista de técnicos da unidade.' },
      // ---- Dados da obra (o servidor regista no histórico quais foram alterados) ----
      { nome: 'titulo_dados', tipo: 'html', conteudo: html`<p class="obra-form-secao">Dados da obra</p>` },
      { nome: 'designacao', rotulo: 'Designação', tipo: 'texto', obrigatorio: true, maxLength: 200, valor: atual.designacao || '' },
      { nome: 'descricao', rotulo: 'Descrição', tipo: 'textarea', linhas: 2, maxLength: 4000, valor: atual.descricao || '',
        placeholder: 'Âmbito dos trabalhos, prazo contratual, condicionantes…' },
      { nome: 'morada', rotulo: 'Morada / local', tipo: 'texto', largura: 'metade', maxLength: 300, valor: atual.morada || '' },
      { nome: 'freguesia', rotulo: 'Freguesia', tipo: 'select', largura: 'metade', textoVazio: '—', valor: atual.freguesia || '', opcoes: opcoesFreguesias() },
      { nome: 'entidade', rotulo: ROTULO_ENTIDADE[atual.tipo] || 'Entidade', tipo: 'texto', largura: 'metade', maxLength: 200, valor: atual.entidade || '' },
      { nome: 'valor', rotulo: 'Valor (€, sem IVA)', tipo: 'numero', largura: 'metade', min: 0, passo: 0.01, valor: atual.valor ?? '' },
      { nome: 'data_inicio', rotulo: 'Data de início', tipo: 'data', largura: 'metade', valor: atual.data_inicio || '',
        ajuda: 'Prevista ou real (consignação / início dos trabalhos).' },
      { nome: 'mensagem', rotulo: 'Mensagem para o histórico', tipo: 'textarea', obrigatorio: true, linhas: 3, maxLength: 1000,
        placeholder: exemploMensagem(atual.estado), ajuda: 'Obrigatória — fica no histórico da obra (auto de medição, motivo da suspensão, despacho…).' },
    ],
    aoAlterar(valores, controlo) {
      if (valores.estado === estadoAnterior) return;
      estadoAnterior = valores.estado;
      const caixa = controlo.campo('estado');
      const ajuda = caixa?.querySelector('.campo-ajuda');
      if (ajuda) ajuda.textContent = significadoEstado(valores.estado);
      const area = controlo.elemento.querySelector('textarea[name="mensagem"]');
      if (area) area.placeholder = exemploMensagem(valores.estado);
      if (ESTADOS_COM_100.includes(valores.estado) && (valores.percentagem ?? 0) < 100) controlo.definirValor('percentagem', 100);
    },
    async aoSubmeter(v) {
      const corpo = { mensagem: v.mensagem };
      if (v.estado !== atual.estado) corpo.estado = v.estado;
      if (v.percentagem != null && v.percentagem !== Number(atual.percentagem)) corpo.percentagem = v.percentagem;
      if ((v.data_fim_prevista || null) !== (atual.data_fim_prevista || null)) corpo.data_fim_prevista = v.data_fim_prevista;
      if (v.estado === 'concluida' && v.data_conclusao && v.data_conclusao !== atual.data_conclusao) corpo.data_conclusao = v.data_conclusao;
      if ((v.tecnico_id ?? null) !== (tecnicoAtual?.id ?? null)) corpo.tecnico_id = v.tecnico_id;
      // Dados da obra: só os que mudaram (vazio → null, para apagar o valor)
      for (const campo of ['designacao', 'descricao', 'morada', 'freguesia', 'entidade', 'data_inicio']) {
        if (!igual(v[campo], atual[campo])) corpo[campo] = v[campo];
      }
      if ((v.valor ?? null) !== (atual.valor == null || atual.valor === '' ? null : Number(atual.valor))) corpo.valor = v.valor;
      await api(`/obras/${atual.id}`, { metodo: 'PUT', corpo });
      return corpo;
    },
  });
  if (!resultado || !raiz) return;
  const dadosAlterados = ['designacao', 'descricao', 'morada', 'freguesia', 'entidade', 'valor', 'data_inicio'].some((c) => c in resultado);
  toast({
    tipo: 'sucesso', titulo: 'Obra atualizada',
    mensagem: resultado.estado ? `Estado: ${rotulo('estados_obra', resultado.estado)}`
      : dadosAlterados ? 'Dados da obra atualizados e registados no histórico.' : 'Atualização registada no histórico.',
  });
  await carregar({ silencioso: true });
}

// =====================================================================================
// Agendar vistoria — POST /api/obras/:id/vistorias
// =====================================================================================
// Por omissão: amanhã às 10:00 (se amanhã for sábado/domingo, segunda-feira às 10:00)
function dataVistoriaPadrao() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return `${dataIso(d)} 10:00`;
}

function efeitoDoTipo(tipo) {
  const partes = [];
  if (obra.estado === 'em_curso') partes.push('Ao agendar, a obra passa a «A aguardar vistoria».');
  if (tipo === 'rececao_provisoria') partes.push('Se for aprovada, a obra passa a «Em garantia (receção provisória)» com 100%.');
  else if (tipo === 'rececao_definitiva' || tipo === 'vistoria_utilizacao') partes.push('Se for aprovada, a obra fica «Concluída».');
  else partes.push('O resultado fica registado no histórico da obra.');
  return partes.join(' ');
}

async function abrirAgendarVistoria(botao) {
  const u = obterUtilizador() || {};
  const membros = await comBotaoOcupado(botao, () => membrosDe(u.unidade?.id));
  if (!raiz || !obra) return;
  const atual = obra;
  const tecnicoId = atual.tecnico?.id ?? atual.tecnico_id ?? null;
  const ordenados = ordenarTecnicos(membros, { tecnicoId, unidadeObraId: atual.unidade_id ?? atual.unidade?.id });
  const tipoInicial = tipoVistoriaSugerido(atual);
  const idBarra = `tecnicos-barra-${Date.now()}`;
  const comAssiduidade = moduloAtivo('assiduidade');
  let tipoAnterior = tipoInicial;

  const filtrarLista = (corpo) => {
    const termo = normalizar(corpo.querySelector('.tecnicos-pesquisa')?.value.trim());
    const soDisponiveis = corpo.querySelector('.tecnicos-so-disponiveis')?.checked;
    let visiveis = 0;
    corpo.querySelectorAll('.tecnico-opcao').forEach((op) => {
      const rotuloEl = op.closest('label');
      const marcado = rotuloEl?.querySelector('input')?.checked;
      const ok = marcado || ((!termo || op.dataset.pesquisa.includes(termo)) && (!soDisponiveis || op.dataset.disponivel === '1'));
      rotuloEl?.classList.toggle('oculto', !ok);
      if (ok) visiveis++;
    });
    corpo.querySelector('.tecnicos-nenhum')?.classList.toggle('oculto', visiveis > 0);
  };
  const contar = (corpo, n) => {
    const el = corpo.querySelector('.tecnicos-contagem');
    if (el) el.textContent = n ? pluralizar(n, 'técnico selecionado', 'técnicos selecionados') : 'Nenhum técnico selecionado';
    el?.classList.toggle('com-selecao', n > 0);
  };

  const promessa = formularioModal({
    titulo: 'Agendar vistoria',
    subtitulo: `${atual.codigo} — ${atual.designacao}`,
    icone: 'calendario-check',
    largura: 'largo',
    textoSubmeter: 'Agendar e notificar',
    iconeSubmeter: 'enviar',
    descricao: 'É criada uma ocorrência de vistoria (VT-…) já com a equipa: os técnicos recebem-na como tarefa na app do telemóvel e registam lá a chegada e o resultado.',
    campos: [
      { nome: 'tipo_vistoria', rotulo: 'Tipo de vistoria', tipo: 'select', obrigatorio: true, vazio: false, valor: tipoInicial,
        opcoes: lista('tipos_vistoria').map((t) => ({ valor: t.chave, rotulo: t.rotulo })), ajuda: efeitoDoTipo(tipoInicial) },
      { nome: 'data_agendada', rotulo: 'Data e hora', tipo: 'datahora', obrigatorio: true, largura: 'metade', valor: dataVistoriaPadrao(),
        validar: (v) => { const d = paraData(v); return d && d < new Date(Date.now() - 5 * 60000) ? 'A data da vistoria não pode estar no passado.' : null; } },
      { nome: 'local', rotulo: 'Local', tipo: 'html', largura: 'metade',
        conteudo: html`<p class="vistoria-local">${icone('mapa-pin', 14)}<span>${[atual.morada, freguesiaCurta(atual.freguesia)].filter(Boolean).join(' · ') || 'Local da obra'}</span></p>` },
      { nome: 'barra_tecnicos', rotulo: 'Técnicos que fazem a vistoria', tipo: 'html',
        conteudo: html`<div class="tecnicos-barra" id="${idBarra}">
          <label class="pesquisa">${icone('pesquisa', 16)}<input class="controlo tecnicos-pesquisa" type="search" placeholder="Procurar por nome, cargo ou unidade…" aria-label="Procurar técnicos"></label>
          ${comAssiduidade ? html`<label class="caixa-verificacao"><input type="checkbox" class="tecnicos-so-disponiveis"><span>Só disponíveis hoje</span></label>` : ''}
          <span class="tecnicos-contagem">Nenhum técnico selecionado</span>
        </div>` },
      { nome: 'funcionario_ids', rotulo: 'Técnicos', tipo: 'checkboxes', obrigatorio: true,
        opcoes: ordenados.map((m) => ({ valor: m.id, rotulo: rotuloTecnico(m, { responsavel: m.id === tecnicoId }) })),
        ajuda: membros.length ? `Primeiro o técnico responsável e os engenheiros/técnicos de terreno${comAssiduidade ? '; quem está ausente hoje aparece esbatido' : ''}.` : 'Não foi possível carregar a lista de pessoas da sua unidade.' },
      { nome: 'instrucoes', rotulo: 'Instruções para a equipa', tipo: 'textarea', linhas: 3, maxLength: 2000,
        placeholder: 'Ex.: Verificar a conformidade com o projeto aprovado e o estado da cobertura; levar o livro de obra e o auto de receção.' },
    ],
    aoAlterar(valores, controlo) {
      const corpo = controlo.corpo;
      if (valores.tipo_vistoria !== tipoAnterior) {
        tipoAnterior = valores.tipo_vistoria;
        const ajuda = controlo.campo('tipo_vistoria')?.querySelector('.campo-ajuda');
        if (ajuda) ajuda.textContent = efeitoDoTipo(valores.tipo_vistoria);
      }
      contar(corpo, (valores.funcionario_ids || []).length);
      filtrarLista(corpo);
    },
    async aoSubmeter(v) {
      return api(`/obras/${atual.id}/vistorias`, {
        metodo: 'POST',
        corpo: { tipo_vistoria: v.tipo_vistoria, data_agendada: v.data_agendada, funcionario_ids: v.funcionario_ids, instrucoes: v.instrucoes },
      });
    },
  });

  // O modal já existe no DOM: ligar a pesquisa (Enter não submete) e marcar quem está indisponível
  const barra = document.getElementById(idBarra);
  const corpoModal = barra?.closest('.modal-corpo');
  if (corpoModal) {
    corpoModal.querySelectorAll('.tecnico-opcao[data-disponivel="0"]').forEach((op) => op.closest('label')?.classList.add('indisponivel'));
    corpoModal.querySelector('[data-campo="funcionario_ids"] .grupo-checkboxes')?.insertAdjacentHTML('beforeend',
      html`<p class="tecnicos-nenhum texto-suave texto-pequeno oculto">Ninguém corresponde à pesquisa.</p>`);
    barra.querySelector('.tecnicos-pesquisa').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); } });
  }

  const r = await promessa;
  if (!r || !raiz) return;
  const vistoria = r.vistoria || {};
  const nomes = (vistoria.equipa || []).map((e) => nomeCurto(e.nome)).join(', ');
  toast({
    tipo: 'sucesso',
    titulo: 'Vistoria agendada — os técnicos foram notificados no telemóvel',
    mensagem: [vistoria.numero, vistoria.data_agendada ? formatarDataHora(vistoria.data_agendada) : null, nomes].filter(Boolean).join(' · '),
    acao: vistoria.id ? { texto: 'Abrir vistoria', href: `#/ocorrencias/${vistoria.id}` } : undefined,
    duracao: 9000,
  });
  atualizarContadores();
  await carregar({ silencioso: true });
}

