// =====================================================================================
// paginas/ocorrencia-detalhe.js — detalhe de uma ocorrência (#/ocorrencias/:id)
// -------------------------------------------------------------------------------------
// É aqui que acontece o fluxo pedido no enunciado:
//   atendimento regista → "Encaminhar" → chefe da unidade "Enviar equipa" (escolhe pessoas)
//   → equipa: "Estou a caminho" / "Cheguei ao local" / "Concluir trabalho"
//   → chefe "Informar estado" (trabalho demorado, com previsão) ou "Encaminhar" para outra unidade
//   → "Encerrar" com a resposta ao munícipe.
// Regra importante: os botões mostrados são SÓ os de "acoes_permitidas", calculadas pelo
// servidor para esta pessoa e este estado (o servidor volta a verificar tudo em cada pedido).
// Cada ação devolve o detalhe atualizado, que é desenhado de novo. Quando outra pessoa muda a
// ocorrência, o servidor avisa (WebSocket ou plano B do tempo-real.js) e a página atualiza-se sozinha.
// «Percurso da ocorrência» (logo abaixo do cabeçalho): Registada → Encaminhada → Equipa enviada →
// Em curso → Resolvida → Encerrada, com as datas tiradas do histórico (ver calcularEtapas).
// Cartão "Localização": mapa pequeno e, com coordenadas, «Como chegar» (percurso no Google
// Maps — só com o Mapa do concelho ligado neste servidor) e «Abrir no OpenStreetMap».
// Extensões desligadas (CMM_MODULOS): sem o cartão "Fotografias" (E2), sem «Como chegar» (E3),
// sem ligação à obra nas vistorias (E4) e, no «Enviar equipa», sem a situação de assiduidade (E5).
// =====================================================================================
import { api } from '../api.js';
import { obterUtilizador } from '../sessao.js';
import { rotulo, cor, item, lista, nomeCurtoFreguesia, moduloAtivo } from '../constantes.js';
import {
  html, el, icone, chip, chipEstado, chipPrioridade, chipSituacao, etiqueta, avatar, barraProgresso, estadoVazio,
  linhaTempo, toast, modal, confirmar, formularioModal, abrirImagem, opcoesUnidades, criarMapa, marcadorMapa,
  lerImagem, debounce, aoSairDaPagina, formatarData, formatarDataHora, formatarHora, tempoRelativo, tempoNaFrase, dataIso,
  carregando, erroCarregamento, pluralizar, telefone, urlComoChegar,
} from '../ui.js';
import { atualizarContadores, definirTitulo } from '../layout.js';
import {
  carregarEstilos, obterUnidades, obterCategorias, etiquetaTipo, siglaUnidade, percursoUnidades,
  mensagemErro, normalizar, limparErrosPreenchidos, ESTADOS_ABERTOS,
} from './ocorrencias-comum.js';

let raiz = null;
let idAtual = null;
let oc = null;               // detalhe atual (GET /api/ocorrencias/:id)
let utilizador = null;
let unidades = [];
let categorias = [];
let mapaInfo = null;         // { mapa, marcador, chave } — o mapa não é recriado a cada atualização

// Cor de cada ação no histórico (as que mudam o estado usam a cor do novo estado)
const COR_ACAO = {
  criada: '#64748b', encaminhada: '#2563eb', devolvida: '#b45309', equipa_enviada: '#7c3aed', membro_removido: '#94a3b8',
  a_caminho: '#2563eb', no_local: '#ea580c', trabalho_concluido: '#16a34a', nota: '#0e4f86', anexo: '#0f8b8d',
  resolvida: '#16a34a', encerrada: '#166534', arquivada: '#475569', reaberta: '#2563eb',
};
// Passos do elemento da equipa (ocorrencia_equipa.estado)
const PASSOS = ['notificado', 'a_caminho', 'no_local', 'concluido'];
const PROXIMO_PASSO = {
  notificado: { estado: 'a_caminho', texto: 'Estou a caminho', icone: 'navegacao', dica: 'Carregue quando sair para o local. A chefia é avisada.' },
  a_caminho: { estado: 'no_local', texto: 'Cheguei ao local', icone: 'mapa-pin', dica: 'Carregue quando chegar ao local da ocorrência.' },
  no_local: { estado: 'concluido', texto: 'Concluir trabalho', icone: 'check-circle', dica: 'Carregue quando a sua parte do trabalho estiver terminada.' },
};

// ---------------------------------------------------------------------------------
// Ciclo de vida
// ---------------------------------------------------------------------------------
export async function render(contentor, params) {
  raiz = contentor;
  idAtual = String(params.id);
  oc = null;
  mapaInfo = null;
  utilizador = obterUtilizador() || {};
  await carregarEstilos();

  if (!/^\d+$/.test(idAtual)) { mostrarErro({ estado: 404 }); return; }
  carregando(contentor, 'A abrir a ocorrência…');

  // Unidades e categorias ajudam (cores, sugestões) mas não são essenciais
  const [rDetalhe, rUnidades, rCategorias] = await Promise.allSettled([
    api(`/ocorrencias/${idAtual}`), obterUnidades(), obterCategorias(),
  ]);
  if (!raiz) return;
  unidades = rUnidades.status === 'fulfilled' ? rUnidades.value : [];
  categorias = rCategorias.status === 'fulfilled' ? rCategorias.value : [];
  if (rDetalhe.status === 'rejected') { mostrarErro(rDetalhe.reason); return; }

  oc = rDetalhe.value;
  montarEstrutura();
  desenhar();

  // Tempo real: outra pessoa mudou ESTA ocorrência → voltar a pedir o detalhe
  let mudou = false;
  const recarregarDepois = debounce(() => { if (mudou) { mudou = false; recarregar(); } }, 400);
  const ouvinte = (ev) => {
    const d = ev.detail || {};
    if (d.recurso === 'ocorrencia' && (!d.id || String(d.id) === idAtual)) { mudou = true; recarregarDepois(); }
  };
  window.addEventListener('cmm:atualizacao', ouvinte);
  aoSairDaPagina(() => { window.removeEventListener('cmm:atualizacao', ouvinte); recarregarDepois.cancelar(); });
}

export function destruir() {
  raiz = null;
  mapaInfo = null;
}

// Cada pedido/resposta tem um número: uma resposta antiga (pedida antes de uma ação nossa)
// nunca substitui dados mais recentes.
let versao = 0;

async function recarregar() {
  if (!raiz || !oc) return;
  const minha = ++versao;
  try {
    const novo = await api(`/ocorrencias/${idAtual}`);
    if (!raiz || minha !== versao || String(novo?.id) !== idAtual) return;
    oc = novo;
    desenhar();
  } catch (erro) {
    if (raiz && minha === versao && (erro.estado === 403 || erro.estado === 404)) mostrarErro(erro);
    // sem ligação: fica o que está (a faixa "Sem ligação" já avisa)
  }
}

// Depois de uma ação: usa o detalhe devolvido pelo servidor, avisa e atualiza os contadores do menu
function aplicarDetalhe(detalhe, mensagem, titulo) {
  versao++;                                  // invalida pedidos de atualização ainda a caminho
  if (detalhe?.id && raiz) { oc = detalhe; desenhar(); }
  if (mensagem) toast({ tipo: 'sucesso', titulo, mensagem });
  atualizarContadores();
}

function mostrarErro(erro) {
  if (!raiz) return;
  const estado = erro?.estado;
  if (estado === 403 || estado === 404) {
    raiz.innerHTML = html`<section class="cartao oc-sem-acesso">${estadoVazio(estado === 403
      ? { icone: 'cadeado', titulo: 'Sem acesso a esta ocorrência', texto: 'Só a podem consultar as unidades envolvidas, quem a registou e a equipa enviada ao local.', acao: { texto: 'Voltar às ocorrências', href: '#/ocorrencias', icone: 'seta-esquerda' } }
      : { icone: 'pesquisa', titulo: 'Ocorrência não encontrada', texto: 'O número indicado não existe ou foi removido.', acao: { texto: 'Voltar às ocorrências', href: '#/ocorrencias', icone: 'seta-esquerda' } })}</section>`;
    definirTitulo(estado === 403 ? 'Sem acesso' : 'Ocorrência não encontrada');
    return;
  }
  erroCarregamento(raiz, erro, () => render(raiz, { id: idAtual }));
}

// ---------------------------------------------------------------------------------
// Papéis do utilizador nesta ocorrência (só para textos; as permissões vêm do servidor)
// ---------------------------------------------------------------------------------
const pode = (acao) => (oc?.acoes_permitidas || []).includes(acao);
const minhaLinhaEquipa = () => (oc.equipa || []).find((e) => e.funcionario_id === utilizador.id && e.ativo);
const equipaAtiva = () => (oc.equipa || []).filter((e) => e.ativo);
const categoriaAtual = () => categorias.find((c) => c.id === oc.categoria_id) || null;

function papelTexto() {
  const geridas = utilizador.unidades_geridas || [];
  if (minhaLinhaEquipa()) return 'Faz parte da equipa enviada ao local.';
  if (utilizador.nivel <= 2 && geridas.includes(oc.unidade_atual_id)) return `Chefia da unidade responsável (${oc.unidade_atual_sigla}).`;
  if (utilizador.permissoes?.receber_queixas && oc.unidade_origem_id === utilizador.unidade?.id) return `Atendimento que registou a queixa (${oc.unidade_origem_sigla}).`;
  return 'Pode acompanhar e deixar notas.';
}

// ---------------------------------------------------------------------------------
// Estrutura da página (montada uma vez) + desenho das secções (a cada atualização)
// ---------------------------------------------------------------------------------
function montarEstrutura() {
  raiz.innerHTML = html`
    <div class="oc-detalhe">
      <header class="cabecalho-detalhe oc-cabecalho"></header>
      <section class="cartao oc-etapas" aria-labelledby="oc-etapas-titulo"></section>
      <div class="oc-avisos"></div>
      <div class="detalhe">
        <div class="detalhe-principal">
          <section class="cartao oc-descricao"></section>
          <section class="cartao oc-resposta oculto"></section>
          <section class="cartao oc-vistoria oculto"></section>
          <section class="cartao oc-localizacao">
            <div class="oc-local-texto"></div>
            <div class="oc-local-mapa"></div>
          </section>
          <section class="cartao oc-historico"></section>
        </div>
        <aside class="detalhe-lateral">
          <section class="cartao oc-acoes"></section>
          <section class="cartao oc-equipa"></section>
          ${moduloAtivo('fotografias') ? html`<section class="cartao oc-fotos"></section>` : ''}
        </aside>
      </div>
    </div>`;

  // Cliques nos botões de ação (delegação: os botões são redesenhados a cada atualização)
  raiz.querySelector('.oc-detalhe').addEventListener('click', (ev) => {
    const botao = ev.target.closest('[data-acao]');
    if (!botao || botao.disabled) return;
    ev.preventDefault();
    executar(botao.dataset.acao, botao.dataset);
  });
}

function desenhar() {
  if (!raiz || !oc || !raiz.querySelector('.oc-detalhe')) return;
  definirTitulo(`Ocorrência ${oc.numero}`, oc.assunto);
  desenharCabecalho();
  desenharEtapas();
  desenharAvisos();
  desenharDescricao();
  desenharResposta();
  desenharVistoria();
  desenharLocalizacao();
  desenharHistorico();
  desenharAcoes();
  desenharEquipa();
  desenharFotos();
}

// Percurso de unidades a partir do histórico: GM → DTRAS → UMOM
function percurso() {
  const siglas = [oc.unidade_origem_sigla];
  for (const h of oc.historico || []) {
    if (['criada', 'encaminhada', 'devolvida'].includes(h.acao) && h.unidade_para_sigla && h.unidade_para_sigla !== siglas[siglas.length - 1]) {
      siglas.push(h.unidade_para_sigla);
    }
  }
  if (siglas[siglas.length - 1] !== oc.unidade_atual_sigla) siglas.push(oc.unidade_atual_sigla);
  return siglas.filter(Boolean);
}

function desenharCabecalho() {
  const caixa = raiz.querySelector('.oc-cabecalho');
  const pct = oc.equipa_total ? Math.round((oc.equipa_concluidos / oc.equipa_total) * 100) : null;
  caixa.innerHTML = html`
    <div class="cabecalho-detalhe-topo">
      <a class="btn-icone oc-voltar" href="#/ocorrencias" aria-label="Voltar à lista de ocorrências" title="Voltar à lista">${icone('seta-esquerda', 18)}</a>
      <span class="numero-oc oc-numero">${oc.numero}</span>
      ${etiquetaTipo(oc.tipo)}
      ${chipEstado('estados_ocorrencia', oc.estado)}
      ${chipPrioridade(oc.prioridade)}
      ${oc.resultado_vistoria ? chip(`Vistoria: ${rotulo('resultados_vistoria', oc.resultado_vistoria)}`, cor('resultados_vistoria', oc.resultado_vistoria), { solido: true }) : ''}
      <span class="oc-cabecalho-espaco"></span>
      <span class="oc-atualizada texto-suave texto-pequeno" title="${formatarDataHora(oc.atualizada_em)}">${icone('atualizar', 13)} Atualizada ${tempoNaFrase(oc.atualizada_em)}</span>
    </div>
    <h2 class="cabecalho-detalhe-titulo">${oc.assunto}</h2>
    <div class="cabecalho-detalhe-meta">
      <span>${icone('user', 14)}Registada por <strong>${oc.criada_por_nome || '—'}</strong>${oc.unidade_origem_sigla ? ` (${oc.unidade_origem_sigla})` : ''}</span>
      <span title="${formatarDataHora(oc.criada_em)}">${icone('calendario', 14)}${formatarDataHora(oc.criada_em)} · ${tempoRelativo(oc.criada_em)}</span>
      ${oc.categoria_nome ? html`<span>${icone('pasta', 14)}${oc.categoria_nome}</span>` : ''}
      ${oc.freguesia ? html`<span>${icone('mapa-pin', 14)}${nomeCurtoFreguesia(oc.freguesia)}</span>` : ''}
    </div>
    <div class="oc-cabecalho-rodape">
      <div class="oc-percurso-caixa"><span class="oc-rotulo-mini">Unidades</span>${percursoUnidades(percurso(), unidades)}
        <span class="texto-suave texto-pequeno oc-unidade-atual-nome">${oc.unidade_atual?.nome || ''}</span></div>
      ${oc.previsao_conclusao && ESTADOS_ABERTOS.includes(oc.estado) ? html`<div class="oc-previsao-mini${oc.estado === 'em_espera' ? ' destaque' : ''}">
        ${icone('ampulheta', 15)}<span>Previsão de conclusão <strong>${formatarData(oc.previsao_conclusao)}</strong> <span class="texto-suave">(${tempoRelativo(oc.previsao_conclusao)})</span></span></div>` : ''}
      ${pct != null ? html`<div class="oc-equipa-resumo" title="Elementos da equipa que concluíram">${icone('users', 15)}<span>${oc.equipa_concluidos}/${oc.equipa_total} concluíram</span>${barraProgresso(pct, { mostrarTexto: false, fina: true })}</div>` : ''}
    </div>`;
}

// ---------------------------------------------------------------------------------
// «Percurso da ocorrência»: Registada → Encaminhada → Equipa enviada → Em curso → Resolvida → Encerrada
// Cada etapa é feita / atual / por fazer / saltada (não aconteceu: ex.: uma vistoria nasce já com a
// equipa; uma queixa arquivada na triagem nunca foi encaminhada). As datas vêm do histórico: a
// última vez que a ocorrência entrou nesse estado — depois de uma reabertura, só conta o que
// aconteceu desde então (o percurso recomeça e mostra onde está agora). "Em espera" fica na
// etapa «Em curso» (com pausa e previsão); "Arquivada" é o fim alternativo, no lugar de «Encerrada».
// ---------------------------------------------------------------------------------
const ETAPAS = [
  { rotulo: 'Registada', estados: ['registada'] },
  { rotulo: 'Encaminhada', estados: ['encaminhada'] },
  { rotulo: 'Equipa enviada', estados: ['atribuida'] },
  { rotulo: 'Em curso', estados: ['em_curso', 'em_espera'] },
  { rotulo: 'Resolvida', estados: ['resolvida'] },
  { rotulo: 'Encerrada', estados: ['encerrada', 'arquivada'] },
];
// Texto para os leitores de ecrã (a cor e o ícone não chegam)
const SITUACAO_ETAPA = { feita: 'concluída', atual: 'etapa atual', 'por-fazer': 'por fazer', saltada: 'não aconteceu' };

function calcularEtapas() {
  const historico = oc.historico || [];
  let inicio = 0;                                      // depois da última reabertura, o percurso recomeça
  historico.forEach((h, i) => { if (h.acao === 'reaberta') inicio = i; });
  const ciclo = historico.slice(inicio);
  // última vez (no ciclo atual) que a ocorrência entrou num destes estados
  const entrouEm = (estados) => [...ciclo].reverse().find((h) => estados.includes(h.estado_novo))?.criado_em ?? null;
  const atual = ETAPAS.findIndex((e) => e.estados.includes(oc.estado));
  const fechada = ['encerrada', 'arquivada'].includes(oc.estado);

  return ETAPAS.map((etapa, i) => {
    const e = { rotulo: etapa.rotulo, situacao: 'por-fazer', quando: null, desde: false, atual: i === atual };
    if (i < atual) {
      e.quando = i === 0 ? oc.criada_em : entrouEm(etapa.estados);
      e.situacao = e.quando ? 'feita' : 'saltada';
    } else if (i === atual) {
      // fechada: a última etapa fica feita (Encerrada ou Arquivada); aberta: "desde" quando entrou
      e.situacao = fechada ? 'feita' : 'atual';
      e.quando = i === 0 ? oc.criada_em : entrouEm([oc.estado]);
      e.desde = !fechada && i > 0;
      if (oc.estado === 'arquivada') { e.rotulo = 'Arquivada'; e.arquivada = true; }
      if (oc.estado === 'em_espera') e.emEspera = true;
      e.fim = fechada;
    }
    return e;
  });
}

function desenharEtapas() {
  const caixa = raiz.querySelector('.oc-etapas');
  const etapas = calcularEtapas();
  const recente = (acao) => [...(oc.historico || [])].reverse().find((h) => h.acao === acao);
  // Recomeços do percurso: reaberta (sempre) ou devolvida à triagem (enquanto está na triagem)
  const reaberta = recente('reaberta');
  const devolvida = oc.estado === 'registada' ? recente('devolvida') : null;
  const nota = reaberta ? etiqueta(`Reaberta a ${formatarDataHora(reaberta.criado_em)}`, { icone: 'rodar', cor: '#2563eb' })
    : devolvida ? etiqueta(`Devolvida à triagem a ${formatarDataHora(devolvida.criado_em)}`, { icone: 'desfazer', cor: '#b45309' }) : '';
  caixa.innerHTML = html`
    <div class="cartao-cabecalho">
      <h3 class="cartao-titulo" id="oc-etapas-titulo">${icone('percurso', 18)}Percurso da ocorrência</h3>${nota}
    </div>
    <ol class="oc-etapas-lista" style="--estado-cor:${cor('estados_ocorrencia', oc.estado)}">${etapas.map((e, i) => {
      const classes = ['oc-etapa', e.situacao, e.emEspera ? 'em-espera' : '', e.fim ? 'fim' : '', e.arquivada ? 'arquivada' : ''].filter(Boolean).join(' ');
      const bola = e.arquivada ? icone('arquivo', 14) : e.situacao === 'feita' ? icone('check', 14) : e.emEspera ? icone('pausa', 14) : String(i + 1);
      return html`<li class="${classes}" aria-current="${e.atual ? 'step' : 'false'}">
        <span class="oc-etapa-bola" aria-hidden="true">${bola}</span>
        <span class="oc-etapa-texto">
          <span class="oc-etapa-rotulo">${e.rotulo}<span class="sr-only"> — ${SITUACAO_ETAPA[e.situacao]}</span></span>
          ${e.quando ? html`<time class="oc-etapa-data" datetime="${String(e.quando).replace(' ', 'T')}">${e.desde ? 'desde ' : ''}${formatarDataHora(e.quando)}</time>` : ''}
          ${e.emEspera ? html`<span class="oc-etapa-pausa">${icone('pausa', 12)}Em espera</span>${oc.previsao_conclusao
            ? html`<span class="oc-etapa-previsao">previsão ${formatarData(oc.previsao_conclusao)}</span>` : ''}` : ''}
        </span>
      </li>`;
    })}</ol>`;
}

function desenharAvisos() {
  const caixa = raiz.querySelector('.oc-avisos');
  const avisos = [];
  const ultimoEstado = [...(oc.historico || [])].reverse().find((h) => h.acao === 'estado_atualizado');
  if (oc.estado === 'em_espera') {
    // o servidor junta "(Previsão de conclusão: dd/mm/aaaa.)" à mensagem — aqui a data já está no título
    const explicacao = String(ultimoEstado?.mensagem || '').replace(/\s*\(Previsão de conclusão:[^)]*\)\s*$/, '');
    avisos.push(html`<div class="banner banner-aviso oc-banner-espera">${icone('ampulheta', 20)}
      <div><strong>Em espera${oc.previsao_conclusao ? html` — previsão de conclusão a ${formatarData(oc.previsao_conclusao)} (${tempoRelativo(oc.previsao_conclusao)})` : ''}</strong>
      ${explicacao ? html`<p class="oc-banner-texto">${explicacao}</p>` : ''}</div></div>`);
  }
  if (oc.estado === 'resolvida') {
    avisos.push(html`<div class="banner banner-sucesso">${icone('check-circle', 20)}<div><strong>Trabalho concluído.</strong>
      ${pode('encerrar') ? ' Confirme e encerre o processo com a resposta ao munícipe.' : ' Aguarda o encerramento pela chefia da unidade responsável.'}</div></div>`);
  }
  if (oc.estado === 'arquivada') {
    const arq = [...(oc.historico || [])].reverse().find((h) => h.acao === 'arquivada');
    avisos.push(html`<div class="banner banner-info">${icone('arquivo', 20)}<div><strong>Arquivada${arq?.criado_em ? ` a ${formatarData(arq.criado_em)}` : ''}.</strong>${arq?.mensagem ? html` Motivo: ${arq.mensagem}` : ''}</div></div>`);
  }
  const c = categoriaAtual();
  if (c?.entidade_externa && ['registada', 'encaminhada'].includes(oc.estado)) {
    avisos.push(html`<div class="banner banner-aviso">${icone('alerta-triangulo', 20)}<div><strong>Competência de entidade externa: ${c.entidade_externa}.</strong>
      Se não houver intervenção municipal, informe o munícipe do contacto adequado e arquive com esse motivo.</div></div>`);
  }
  caixa.innerHTML = html`${avisos}`;
}

function desenharDescricao() {
  const caixa = raiz.querySelector('.oc-descricao');
  const temMunicipe = oc.municipe_nome || oc.municipe_contacto;
  caixa.innerHTML = html`
    <div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('documento', 18)}Descrição</h3></div>
    <p class="oc-texto-longo">${oc.descricao || '—'}</p>
    <dl class="info-grelha oc-info">
      <div class="info-item"><dt>Categoria</dt><dd>${oc.categoria_nome || (oc.tipo_vistoria ? rotulo('tipos_vistoria', oc.tipo_vistoria) : 'Sem categoria')}${oc.categoria_grupo ? html`<span class="oc-info-sub">${oc.categoria_grupo}</span>` : ''}</dd></div>
      <div class="info-item"><dt>Canal de entrada</dt><dd>${oc.canal ? rotulo('canais', oc.canal) : '—'}</dd></div>
      <div class="info-item"><dt>Unidade responsável</dt><dd>${oc.unidade_atual_sigla || '—'}<span class="oc-info-sub">${oc.unidade_atual?.nome || ''}</span></dd></div>
      <div class="info-item"><dt>Registada em</dt><dd>${formatarDataHora(oc.criada_em)}<span class="oc-info-sub">${oc.unidade_origem?.nome || ''}</span></dd></div>
      ${oc.encerrada_em ? html`<div class="info-item"><dt>${oc.estado === 'arquivada' ? 'Arquivada em' : 'Encerrada em'}</dt><dd>${formatarDataHora(oc.encerrada_em)}</dd></div>` : ''}
    </dl>
    ${temMunicipe ? html`<div class="oc-municipe">
      ${avatar(String(oc.municipe_nome || '?').replace(/\s*\(.*?\)\s*/g, ' ').trim() || '?', { tamanho: 36, cor: '#64748b' })}
      <div class="oc-municipe-dados">
        <span class="oc-rotulo-mini">Munícipe</span>
        <strong>${oc.municipe_nome || 'Nome não indicado'}</strong>
        <span class="texto-suave">${oc.municipe_contacto ? html`${icone(/@/.test(oc.municipe_contacto) ? 'email' : 'telefone', 13)} ${oc.municipe_contacto}` : 'Sem contacto'}</span>
      </div>
      <span class="oc-rgpd texto-fraco texto-pequeno" title="Regulamento Geral sobre a Proteção de Dados">${icone('cadeado', 12)} RGPD: usados apenas para resposta</span>
    </div>` : ''}`;
}

function desenharResposta() {
  const caixa = raiz.querySelector('.oc-resposta');
  if (!oc.resposta_municipe) { caixa.classList.add('oculto'); caixa.innerHTML = ''; return; }
  caixa.classList.remove('oculto');
  caixa.innerHTML = html`
    <div class="cartao-cabecalho"><div>
      <h3 class="cartao-titulo">${icone('email', 18)}Resposta ao munícipe</h3>
      <p class="cartao-subtitulo">${oc.encerrada_em ? `Enviada no encerramento, a ${formatarDataHora(oc.encerrada_em)}` : 'Resposta registada'}${oc.municipe_contacto ? ` · para ${oc.municipe_contacto}` : ''}</p>
    </div>${chipEstado('estados_ocorrencia', oc.estado, { pequeno: true })}</div>
    <div class="oc-carta">${oc.resposta_municipe}</div>`;
}

function desenharVistoria() {
  const caixa = raiz.querySelector('.oc-vistoria');
  if (oc.tipo !== 'vistoria') { caixa.classList.add('oculto'); return; }
  caixa.classList.remove('oculto');
  caixa.innerHTML = html`
    <div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('prancheta-check', 18)}Vistoria</h3></div>
    <dl class="info-grelha">
      <div class="info-item"><dt>Tipo de vistoria</dt><dd>${oc.tipo_vistoria ? rotulo('tipos_vistoria', oc.tipo_vistoria) : '—'}</dd></div>
      <div class="info-item"><dt>Data agendada</dt><dd>${oc.data_agendada ? html`${formatarDataHora(oc.data_agendada)}<span class="oc-info-sub">${tempoRelativo(oc.data_agendada)}</span>` : '—'}</dd></div>
      <div class="info-item"><dt>Obra</dt><dd>${oc.obra ? html`${moduloAtivo('obras') ? html`<a href="#/obras/${oc.obra.id}">${oc.obra.codigo}</a>` : oc.obra.codigo}<span class="oc-info-sub">${oc.obra.designacao}</span>` : '—'}</dd></div>
      <div class="info-item"><dt>Resultado</dt><dd>${oc.resultado_vistoria ? chipEstado('resultados_vistoria', oc.resultado_vistoria) : html`<span class="texto-suave">Por realizar</span>`}</dd></div>
    </dl>`;
}

function desenharLocalizacao() {
  const caixa = raiz.querySelector('.oc-localizacao');
  const temCoordenadas = oc.latitude != null && oc.longitude != null;
  const osm = temCoordenadas ? `https://www.openstreetmap.org/?mlat=${oc.latitude}&mlon=${oc.longitude}#map=18/${oc.latitude}/${oc.longitude}` : null;
  caixa.querySelector('.oc-local-texto').innerHTML = html`
    <div class="cartao-cabecalho">
      <h3 class="cartao-titulo">${icone('mapa-pin', 18)}Localização</h3>
      ${osm ? html`<div class="linha oc-local-links">
        ${moduloAtivo('mapa') ? html`<a class="link-acao oc-como-chegar" href="${urlComoChegar(oc.latitude, oc.longitude)}" target="_blank" rel="noopener noreferrer" title="Percurso até ao local no Google Maps (abre num separador novo)">${icone('navegacao', 14)}Como chegar</a>` : ''}
        <a class="link-acao" href="${osm}" target="_blank" rel="noopener">Abrir no OpenStreetMap ${icone('link-externo', 13)}</a>
      </div>` : ''}
    </div>
    <p class="oc-morada"><strong>${oc.morada || 'Morada não indicada'}</strong>
      <span class="texto-suave">${oc.freguesia ? `${nomeCurtoFreguesia(oc.freguesia)} · ` : ''}Concelho do Montijo</span></p>
    ${temCoordenadas ? '' : html`<p class="texto-fraco texto-pequeno mb-0">Sem coordenadas registadas.</p>`}`;

  // O mapa só é (re)criado quando as coordenadas mudam; o marcador acompanha a cor do estado
  const caixaMapa = caixa.querySelector('.oc-local-mapa');
  const chave = temCoordenadas ? `${oc.latitude},${oc.longitude}` : '';
  if (!temCoordenadas) { caixaMapa.innerHTML = ''; mapaInfo = null; return; }
  if (mapaInfo?.chave === chave) {
    mapaInfo.marcador?.setStyle?.({ fillColor: cor('estados_ocorrencia', oc.estado) });
    return;
  }
  caixaMapa.innerHTML = '<div class="mapa pequeno"></div>';
  const info = { chave, mapa: null, marcador: null };
  mapaInfo = info;
  criarMapa(caixaMapa.firstElementChild, { centro: [oc.latitude, oc.longitude], zoom: 16 })
    .then((m) => {
      if (mapaInfo !== info) return;
      info.mapa = m;
      info.marcador = marcadorMapa(m, oc.latitude, oc.longitude, { cor: cor('estados_ocorrencia', oc.estado), raio: 10, titulo: oc.morada || oc.numero });
    })
    .catch(() => { caixaMapa.innerHTML = html`<div class="mapa pequeno"><div class="mapa-indisponivel">${icone('wifi-off', 18)}Mapa indisponível</div></div>`; });
}

// ---------------------------------------------------------------------------------
// Linha do tempo
// ---------------------------------------------------------------------------------
function itemHistorico(h) {
  const info = item('acoes_historico', h.acao) || {};
  let titulo = info.rotulo || h.acao;
  let meta = h.funcionario_nome || '';
  const corItem = COR_ACAO[h.acao] || (h.estado_novo ? cor('estados_ocorrencia', h.estado_novo) : '#0e4f86');

  switch (h.acao) {
    case 'criada':
      titulo = oc.tipo === 'queixa' ? 'Queixa registada' : info.rotulo || 'Ocorrência registada';
      meta = [h.funcionario_nome, h.unidade_de_sigla ? `${h.unidade_de_sigla} → ${h.unidade_para_sigla}` : h.unidade_para_sigla].filter(Boolean).join(' · ');
      break;
    case 'encaminhada':
    case 'devolvida':
      meta = [`${h.unidade_de_sigla || '?'} → ${h.unidade_para_sigla || '?'}`, h.funcionario_nome].filter(Boolean).join(' · ');
      break;
    case 'estado_atualizado':
      titulo = `Estado atualizado: ${rotulo('estados_ocorrencia', h.estado_novo)}`;
      break;
    case 'reaberta':
      meta = [h.funcionario_nome, h.unidade_para_sigla ? `volta para ${h.unidade_para_sigla}` : ''].filter(Boolean).join(' · ');
      break;
    default:
  }
  // No encerramento o servidor guarda a resposta como mensagem: já aparece no cartão próprio
  let texto = h.mensagem || '';
  if (h.acao === 'encerrada' && texto && texto === oc.resposta_municipe) texto = 'Resposta ao munícipe registada (ver «Resposta ao munícipe»).';
  return {
    icone: info.icone || 'ponto',
    cor: h.acao === 'estado_atualizado' ? cor('estados_ocorrencia', h.estado_novo) : corItem,
    titulo, meta, texto, quando: h.criado_em,
  };
}

function desenharHistorico() {
  const caixa = raiz.querySelector('.oc-historico');
  const historico = oc.historico || [];
  caixa.innerHTML = html`
    <div class="cartao-cabecalho">
      <div><h3 class="cartao-titulo">${icone('historico', 18)}Linha do tempo</h3>
        <p class="cartao-subtitulo">${pluralizar(historico.length, 'registo', 'registos')} · do mais antigo para o mais recente</p></div>
      ${pode('nota') ? html`<button type="button" class="btn btn-secundario btn-pequeno" data-acao="nota">${icone('mensagem', 14)}Adicionar nota</button>` : ''}
    </div>
    ${linhaTempo(historico.map(itemHistorico))}`;
}

// ---------------------------------------------------------------------------------
// Cartão "Ações": só os botões de acoes_permitidas, o mais relevante em destaque
// ---------------------------------------------------------------------------------
function acaoPrincipal() {
  const e = oc.estado;
  if (pode('progresso') && minhaLinhaEquipa()) return 'progresso';
  if (e === 'registada' && pode('encaminhar')) return 'encaminhar';
  if (e === 'encaminhada' && pode('enviar_equipa')) return 'enviar_equipa';
  if (e === 'resolvida' && pode('encerrar')) return 'encerrar';
  if (['atribuida', 'em_curso', 'em_espera'].includes(e) && pode('informar_estado')) return 'informar_estado';
  return null;
}

function definicaoAcao(acao) {
  const chefeAqui = (utilizador.unidades_geridas || []).includes(oc.unidade_atual_id) && utilizador.nivel <= 2;
  const temEquipa = equipaAtiva().length > 0;
  switch (acao) {
    case 'progresso': {
      const passo = PROXIMO_PASSO[minhaLinhaEquipa()?.estado];
      return passo ? { texto: passo.texto, icone: passo.icone, dica: passo.dica } : null;
    }
    case 'encaminhar': return {
      texto: chefeAqui && oc.estado !== 'registada' ? 'Encaminhar para outra unidade' : 'Encaminhar', icone: 'enviar',
      dica: oc.estado === 'registada' ? 'Envie a queixa para a unidade responsável. A sugestão vem da categoria.' : 'Se for preciso outra unidade (engenharia, urbanismo…), encaminhe com uma mensagem.',
    };
    case 'enviar_equipa': return {
      texto: temEquipa ? 'Reforçar equipa' : 'Enviar equipa', icone: temEquipa ? 'user-plus' : 'users',
      dica: `Escolha as pessoas ${moduloAtivo('assiduidade') ? 'disponíveis ' : ''}da sua unidade. Recebem a tarefa de imediato (consola e telemóvel).`,
    };
    case 'informar_estado': return { texto: 'Informar estado', icone: 'clock', dica: 'Trabalho demorado? Indique se está em curso ou em espera e a previsão de conclusão.' };
    case 'marcar_resolvida': return { texto: 'Marcar como resolvida', icone: 'check-circle', dica: 'Quando o trabalho ficou concluído sem registo da equipa.' };
    case 'encerrar': return { texto: 'Encerrar', icone: 'cadeado', dica: 'Escreva a resposta ao munícipe e feche o processo.' };
    case 'reabrir': return { texto: 'Reabrir', icone: 'rodar', dica: 'O problema voltou? A ocorrência regressa à caixa de entrada da unidade.' };
    case 'nota': return { texto: 'Adicionar nota', icone: 'mensagem' };
    case 'devolver': return { texto: 'Devolver à triagem', icone: 'desfazer', discreta: true };
    case 'arquivar': return { texto: 'Arquivar', icone: 'arquivo', discreta: true };
    default: return null;
  }
}

function desenharAcoes() {
  const caixa = raiz.querySelector('.oc-acoes');
  const principal = acaoPrincipal();
  const ordem = ['progresso', 'encaminhar', 'enviar_equipa', 'informar_estado', 'marcar_resolvida', 'encerrar', 'reabrir', 'nota'];
  const secundarias = ordem.filter((a) => a !== principal && pode(a) && definicaoAcao(a));
  const discretas = ['devolver', 'arquivar'].filter((a) => pode(a));
  const defPrincipal = principal ? definicaoAcao(principal) : null;
  const minha = minhaLinhaEquipa();
  const soLeitura = !principal && !secundarias.some((a) => a !== 'nota') && !discretas.length;

  caixa.innerHTML = html`
    <div class="cartao-cabecalho"><div>
      <h3 class="cartao-titulo">${icone('mira', 18)}Ações</h3>
      <p class="cartao-subtitulo">${papelTexto()}</p>
    </div></div>
    ${minha ? passosEquipa(minha) : ''}
    ${defPrincipal ? html`
      <button type="button" class="btn btn-primario btn-grande largura-total oc-acao-principal" data-acao="${principal}">${icone(defPrincipal.icone, 18)}${defPrincipal.texto}</button>
      ${defPrincipal.dica ? html`<p class="oc-dica">${defPrincipal.dica}</p>` : ''}` : ''}
    ${secundarias.length ? html`<div class="oc-acoes-lista">${secundarias.map((a) => {
      const d = definicaoAcao(a);
      return html`<button type="button" class="btn btn-secundario largura-total" data-acao="${a}">${icone(d.icone, 16)}${d.texto}</button>`;
    })}</div>` : ''}
    ${discretas.length ? html`<div class="oc-acoes-discretas">${discretas.map((a) => {
      const d = definicaoAcao(a);
      return html`<button type="button" class="btn btn-fantasma btn-pequeno" data-acao="${a}">${icone(d.icone, 14)}${d.texto}</button>`;
    })}</div>` : ''}
    ${soLeitura ? html`<p class="texto-suave texto-pequeno oc-so-leitura">${['encerrada', 'arquivada'].includes(oc.estado)
      ? `Processo fechado${oc.encerrada_em ? ` a ${formatarData(oc.encerrada_em)}` : ''}.`
      : `As decisões cabem à unidade responsável (${oc.unidade_atual_sigla}). Recebe uma notificação quando houver novidades.`}</p>` : ''}`;
}

// Passos do elemento da equipa: A caminho → No local → Concluído
function passosEquipa(minha) {
  const atual = PASSOS.indexOf(minha.estado);
  const passos = [['a_caminho', 'A caminho'], ['no_local', 'No local'], ['concluido', 'Concluído']];
  return html`<ol class="oc-passos" aria-label="A minha parte">${passos.map(([chave, texto], i) => {
    const indice = i + 1;
    const classe = indice <= atual ? 'feito' : indice === atual + 1 ? 'seguinte' : '';
    return html`<li class="oc-passo-item ${classe}"><span class="oc-passo-bola">${indice <= atual ? icone('check', 12) : indice}</span><span>${texto}</span></li>`;
  })}</ol>`;
}

// ---------------------------------------------------------------------------------
// Cartão "Equipa"
// ---------------------------------------------------------------------------------
function textoVisto(m) {
  if (!m.visto_em) return null;
  const hoje = dataIso() === String(m.visto_em).slice(0, 10);
  return hoje ? `visto às ${formatarHora(m.visto_em)}` : `visto a ${formatarData(m.visto_em).slice(0, 5)} às ${formatarHora(m.visto_em)}`;
}

function desenharEquipa() {
  const caixa = raiz.querySelector('.oc-equipa');
  const ativos = equipaAtiva();
  const anteriores = (oc.equipa || []).filter((e) => !e.ativo);
  const podeRemover = pode('enviar_equipa');          // retirar exige o mesmo papel que enviar
  const concluidos = ativos.filter((m) => m.estado === 'concluido').length;
  const instrucoes = [...new Set(ativos.map((m) => m.instrucoes).filter(Boolean))];

  const aberta = ESTADOS_ABERTOS.includes(oc.estado);
  const linhaMembro = (m, ativo = true) => {
    const visto = textoVisto(m);
    // "ainda não viu" só interessa enquanto a ocorrência está aberta
    const infoVisto = !ativo ? '' : visto ? html`<span class="oc-visto">${icone('olho', 12)} ${visto}</span>`
      : aberta ? html`<span class="oc-nao-visto">${icone('olho-fechado', 12)} ainda não viu</span>` : '';
    return html`<div class="membro oc-membro${ativo ? '' : ' anterior'}">
      ${avatar(m.nome, { tamanho: 34 })}
      <div class="membro-info">
        <span class="membro-nome" title="${m.nome}">${m.nome}${m.funcionario_id === utilizador.id ? html` <span class="texto-fraco">(eu)</span>` : ''}</span>
        <span class="membro-meta" title="${m.cargo || ''}">${m.cargo || '—'} · ${m.unidade_sigla || ''}</span>
        <span class="membro-meta oc-membro-contacto">${m.telefone ? telefone(m.telefone, { nome: m.nome, tamanho: 12 }) : ''}${infoVisto}</span>
      </div>
      <div class="membro-acoes">
        ${chipEstado('estados_equipa', m.estado, { pequeno: true, titulo: m.atualizado_em ? `Atualizado ${tempoNaFrase(m.atualizado_em)}` : undefined })}
        ${ativo && podeRemover ? html`<button type="button" class="btn-icone oc-remover" data-acao="remover_membro" data-funcionario="${m.funcionario_id}" data-nome="${m.nome}" aria-label="Retirar ${m.nome} da equipa" title="Retirar da equipa">${icone('user-minus', 16)}</button>` : ''}
      </div>
    </div>`;
  };

  caixa.innerHTML = html`
    <div class="cartao-cabecalho">
      <div><h3 class="cartao-titulo">${icone('users', 18)}Equipa</h3>
        <p class="cartao-subtitulo">${ativos.length ? `${pluralizar(ativos.length, 'elemento', 'elementos')} · ${concluidos} ${concluidos === 1 ? 'concluiu' : 'concluíram'}` : 'Ainda sem equipa no terreno'}</p></div>
      ${pode('enviar_equipa') && ativos.length ? html`<button type="button" class="btn btn-fantasma btn-pequeno" data-acao="enviar_equipa">${icone('user-plus', 14)}Reforçar</button>` : ''}
    </div>
    ${ativos.length ? html`
      ${barraProgresso(Math.round((concluidos / ativos.length) * 100), { fina: true, mostrarTexto: false })}
      ${instrucoes.length ? html`<div class="oc-instrucoes">${icone('info', 14)}<div><span class="oc-rotulo-mini">Instruções</span>${instrucoes.map((t) => html`<p>${t}</p>`)}</div></div>` : ''}
      <div class="lista-membros">${ativos.map((m) => linhaMembro(m, true))}</div>`
    : estadoVazio({
      icone: 'users', compacto: true, titulo: 'Sem equipa',
      texto: pode('enviar_equipa') ? 'Escolha quem vai ao local com «Enviar equipa».' : 'A unidade responsável ainda não enviou uma equipa.',
    })}
    ${anteriores.length ? html`<details class="oc-anteriores"><summary>${icone('chevron-direita', 14)}Elementos anteriores (${anteriores.length})</summary>
      <div class="lista-membros">${anteriores.map((m) => linhaMembro(m, false))}</div></details>` : ''}`;
}

// ---------------------------------------------------------------------------------
// Cartão "Fotografias"
// ---------------------------------------------------------------------------------
function desenharFotos() {
  const caixa = raiz.querySelector('.oc-fotos');
  if (!caixa) return;                                  // fotografias desligadas neste servidor
  const anexos = oc.anexos || [];
  caixa.innerHTML = html`
    <div class="cartao-cabecalho">
      <div><h3 class="cartao-titulo">${icone('camara', 18)}Fotografias</h3>
        <p class="cartao-subtitulo">${anexos.length ? pluralizar(anexos.length, 'fotografia', 'fotografias') : 'Registo fotográfico do local'}</p></div>
      ${pode('anexo') ? html`<button type="button" class="btn btn-secundario btn-pequeno" data-acao="anexo">${icone('upload', 14)}Adicionar</button>` : ''}
    </div>
    ${anexos.length ? html`<div class="oc-galeria">${anexos.map((a, i) => html`
      <button type="button" class="oc-miniatura" data-acao="ver_foto" data-indice="${i}" title="${a.legenda || 'Fotografia'} — ${a.funcionario_nome || ''}">
        <img src="${a.url}" alt="${a.legenda || `Fotografia ${i + 1}`}" loading="lazy">
        <span class="oc-miniatura-legenda">${a.funcionario_nome ? a.funcionario_nome.split(' ')[0] : ''} · ${tempoRelativo(a.criado_em)}</span>
      </button>`)}</div>`
    : estadoVazio({ icone: 'imagem', compacto: true, titulo: 'Sem fotografias', texto: pode('anexo') ? 'Junte fotografias do local (antes e depois da intervenção).' : 'As fotografias tiradas no local aparecem aqui.' })}
    <input type="file" accept="image/*" class="oculto oc-ficheiro" aria-label="Escolher fotografia">`;

  const input = caixa.querySelector('.oc-ficheiro');
  input.addEventListener('change', () => {
    const ficheiro = input.files?.[0];
    input.value = '';
    if (ficheiro) prepararFotografia(ficheiro);
  });
}

// ---------------------------------------------------------------------------------
// Execução das ações (cada uma abre o seu modal)
// ---------------------------------------------------------------------------------
async function executar(acao, dados = {}) {
  try {
    switch (acao) {
      case 'encaminhar': return await modalEncaminhar();
      case 'enviar_equipa': return await modalEnviarEquipa();
      case 'informar_estado': return await modalInformarEstado();
      case 'encerrar': return await modalEncerrar();
      case 'progresso': return await modalProgresso();
      case 'marcar_resolvida': return await modalResolvida();
      case 'arquivar': case 'devolver': case 'reabrir': return await modalMotivo(acao);
      case 'nota': return await modalNota();
      case 'remover_membro': return await removerMembro(Number(dados.funcionario), dados.nome);
      case 'anexo': raiz.querySelector('.oc-ficheiro')?.click(); return null;
      case 'ver_foto': {
        const a = oc.anexos?.[Number(dados.indice)];
        if (a) abrirImagem(a.url, a.legenda || `Fotografia de ${a.funcionario_nome || '—'} · ${formatarDataHora(a.criado_em)}`);
        return null;
      }
      default: return null;
    }
  } catch (erro) {
    toast({ tipo: 'erro', titulo: 'Não foi possível concluir a ação', mensagem: mensagemErro(erro) });
    return null;
  }
}

// Atalho: POST a uma ação e devolve o detalhe
const enviarAcao = (caminho, corpo) => api(`/ocorrencias/${oc.id}/${caminho}`, { metodo: 'POST', corpo });

// O modal mais recente (para ligar botões extra dentro de um formularioModal já aberto)
const ultimoModal = () => [...document.querySelectorAll('.modal-fundo .modal')].pop();

// ---- Encaminhar ---------------------------------------------------------------
async function modalEncaminhar() {
  const c = categoriaAtual();
  const sugerida = c?.unidade_sugerida_id && c.unidade_sugerida_id !== oc.unidade_atual_id ? c.unidade_sugerida_id : null;
  const opcoes = opcoesUnidades(unidades, { excluir: [oc.unidade_atual_id] })
    .map((o) => (o.valor === sugerida ? { ...o, rotulo: `${o.rotulo}  ★ sugerida` } : o));
  const destaque = sugerida
    ? html`<div class="oc-sugestao">${icone('check-circle', 16)}<span>Sugestão para «${c.nome}»:</span>${siglaUnidade(c.unidade_sugerida_sigla, unidades)}<span class="oc-sugestao-nome">${unidades.find((u) => u.id === sugerida)?.nome || ''}</span></div>`
    : c?.entidade_externa
      ? html`<div class="oc-sugestao aviso">${icone('alerta-triangulo', 16)}<span>«${c.nome}» é da competência de <strong>${c.entidade_externa}</strong> (entidade externa). Considere arquivar com esse motivo.</span></div>`
      : '';
  const r = await formularioModal({
    titulo: 'Encaminhar ocorrência',
    subtitulo: `${oc.numero} · está em ${oc.unidade_atual_sigla}`,
    icone: 'enviar',
    campos: [
      ...(destaque ? [{ nome: 'sugestao', tipo: 'html', conteudo: destaque }] : []),
      { nome: 'unidade_id', rotulo: 'Unidade de destino', tipo: 'select', obrigatorio: true, opcoes, valor: sugerida ?? '',
        ajuda: 'A chefia da unidade escolhida recebe uma notificação de imediato.' },
      { nome: 'mensagem', rotulo: 'Mensagem para a unidade', tipo: 'textarea', linhas: 3,
        placeholder: oc.estado === 'registada' ? 'Ex.: Munícipe refere cheiro intenso; zona escolar.' : 'Ex.: Coletor reparado; falta repor o pavimento (calçada) na zona da vala.' },
    ],
    textoSubmeter: 'Encaminhar', iconeSubmeter: 'enviar',
    aoAlterar: limparErrosPreenchidos,
    aoSubmeter: (v) => enviarAcao('encaminhar', { unidade_id: v.unidade_id, mensagem: v.mensagem }),
  });
  if (r?.id) aplicarDetalhe(r, `Encaminhada para ${r.unidade_atual_sigla}. A chefia da unidade foi notificada.`, `${r.numero} encaminhada`);
}

// ---- Enviar equipa (modal próprio com a lista de pessoas) ------------------------
// Sem a extensão da assiduidade (E5) não há situação do dia: mostram-se todas as pessoas, só com
// as tarefas ativas (sem «Só disponíveis» nem os chips «Ao serviço», «Férias»...).
async function modalEnviarEquipa() {
  const jaNaEquipa = new Set(equipaAtiva().map((m) => m.funcionario_id));
  const selecionados = new Set();
  const comAssiduidade = moduloAtivo('assiduidade');
  let membros = null;          // null = a carregar
  let erroMembros = null;
  let soDisponiveis = comAssiduidade;
  let pesquisa = '';
  let unidadeFiltro = '';
  let controlo = null;

  const conteudo = el('div', { class: `oc-seletor-equipa${comAssiduidade ? '' : ' sem-assiduidade'}` });
  conteudo.innerHTML = html`
    <div class="oc-se-resumo">
      <span class="numero-oc">${oc.numero}</span>${chipPrioridade(oc.prioridade, { pequeno: true })}
      <span class="oc-se-resumo-texto"><strong>${oc.assunto}</strong>${oc.morada ? html` <span class="texto-suave">· ${oc.morada}</span>` : ''}</span>
    </div>
    <div class="oc-se-barra">
      <label class="pesquisa">${icone('pesquisa', 16)}<input class="controlo" type="search" placeholder="Procurar por nome, cargo ou n.º" aria-label="Procurar pessoas" data-pesquisa></label>
      ${comAssiduidade ? html`<label class="caixa-verificacao oc-se-interruptor"><input type="checkbox" checked data-so-disponiveis><span>Só disponíveis</span></label>` : ''}
      <span class="oc-se-contador" aria-live="polite"></span>
    </div>
    <div class="filtros-chips oc-se-unidades"></div>
    <div class="seletor-membros oc-se-lista" role="group" aria-label="Pessoas da unidade"></div>
    <div class="oc-se-selecionados"></div>
    <div class="campo">
      <label class="campo-rotulo" for="oc-se-instrucoes">Instruções para a equipa <span class="texto-fraco">(opcional)</span></label>
      <textarea class="controlo" id="oc-se-instrucoes" rows="2" maxlength="2000" data-instrucoes
        placeholder="Ex.: Levar material para reparação de coletor DN200 e sinalização da via."></textarea>
    </div>`;

  const lista = conteudo.querySelector('.oc-se-lista');

  const atualizarBotao = () => {
    const b = controlo?.botao('enviar');
    if (!b) return;
    const n = selecionados.size;
    b.innerHTML = html`${icone('enviar', 16)}${n ? `Enviar equipa (${n})` : 'Enviar equipa'}`;
    b.dataset.desativado = n ? '0' : '1';
    b.disabled = !n;
    conteudo.querySelector('.oc-se-contador').textContent = n ? `${pluralizar(n, 'pessoa selecionada', 'pessoas selecionadas')}` : 'Nenhuma pessoa selecionada';
    const nomes = (membros || []).filter((m) => selecionados.has(m.id));
    conteudo.querySelector('.oc-se-selecionados').innerHTML = nomes.length
      ? html`<span class="oc-rotulo-mini">Equipa a enviar</span>${nomes.map((m) => html`<span class="oc-se-escolhido">${avatar(m.nome, { tamanho: 20 })}${m.nome}<button type="button" class="btn-icone" data-tirar="${m.id}" aria-label="Retirar ${m.nome}">${icone('x', 12)}</button></span>`)}`
      : '';
  };

  const desenharLista = () => {
    if (membros === null) { lista.innerHTML = html`<div class="carregando"><span class="spinner"></span><span>A carregar a equipa da unidade…</span></div>`; return; }
    if (erroMembros) { lista.innerHTML = html`<div class="estado-erro"><p class="estado-erro-titulo">Não foi possível carregar as pessoas</p><p class="estado-erro-texto">${mensagemErro(erroMembros)}</p></div>`; return; }
    const termo = normalizar(pesquisa);
    const visiveis = membros.filter((m) => {
      if (unidadeFiltro && m.unidade_sigla !== unidadeFiltro) return false;
      if (termo && !normalizar(`${m.nome} ${m.cargo} ${m.numero_mecanografico}`).includes(termo)) return false;
      if (soDisponiveis && !m.situacao?.disponivel && !selecionados.has(m.id) && !jaNaEquipa.has(m.id)) return false;
      return true;
    });
    const escondidos = membros.length - visiveis.length;
    if (!visiveis.length) {
      lista.innerHTML = estadoVazio({ icone: 'users', compacto: true, titulo: 'Ninguém com estes filtros',
        texto: soDisponiveis ? 'Desligue «Só disponíveis» para ver também quem está ausente ou sem registo.' : 'Experimente outra pesquisa.' });
      return;
    }
    lista.innerHTML = html`${visiveis.map((m) => {
      const ja = jaNaEquipa.has(m.id);
      const marcado = selecionados.has(m.id);
      const disponivel = comAssiduidade ? m.situacao?.disponivel : true;
      const classes = ['membro', 'selecionavel', 'oc-se-membro', marcado ? 'selecionado' : '', !disponivel && !ja ? 'indisponivel' : '', ja ? 'ja-na-equipa' : ''].filter(Boolean).join(' ');
      return html`<label class="${classes}">
        <input type="checkbox" value="${m.id}"${marcado || ja ? html` checked` : ''}${ja ? html` disabled` : ''} aria-label="${m.nome}">
        ${avatar(m.nome, { tamanho: 34 })}
        <span class="membro-info">
          <span class="membro-nome">${m.nome}${m.trabalho_terreno ? html` <span class="oc-se-terreno" title="Trabalho de terreno">${icone('capacete', 13)}</span>` : ''}</span>
          <span class="membro-meta">${m.cargo || '—'} · n.º ${m.numero_mecanografico || '—'}</span>
        </span>
        <span class="oc-se-unidade">${siglaUnidade(m.unidade_sigla, unidades)}</span>
        ${comAssiduidade ? html`<span class="oc-se-situacao">${chipSituacao(m.situacao, { pequeno: true })}${m.situacao?.detalhe ? html`<span class="oc-se-detalhe">${m.situacao.detalhe}</span>` : ''}</span>` : ''}
        <span class="oc-se-tarefas">${ja ? etiqueta('Já na equipa', { icone: 'check', cor: '#7c3aed' })
          : Number(m.tarefas_ativas) > 0 ? etiqueta(`${m.tarefas_ativas} ${Number(m.tarefas_ativas) === 1 ? 'tarefa ativa' : 'tarefas ativas'}`, { icone: 'prancheta', cor: '#b45309' })
            : html`<span class="texto-fraco texto-pequeno">Sem tarefas</span>`}</span>
      </label>`;
    })}${escondidos && soDisponiveis ? html`<p class="texto-fraco texto-pequeno oc-se-escondidos">${pluralizar(escondidos, 'pessoa indisponível escondida', 'pessoas indisponíveis escondidas')} (ausentes, sem registo ou já de saída).</p>` : ''}`;
  };

  const desenharUnidades = () => {
    const siglas = [...new Set((membros || []).map((m) => m.unidade_sigla).filter(Boolean))];
    const caixa = conteudo.querySelector('.oc-se-unidades');
    if (siglas.length < 2) { caixa.innerHTML = ''; return; }
    caixa.innerHTML = html`<button type="button" class="chip-filtro" data-unidade="" aria-pressed="${String(!unidadeFiltro)}">Todas as unidades<span class="contagem">${membros.length}</span></button>
      ${siglas.map((s) => html`<button type="button" class="chip-filtro" data-unidade="${s}" aria-pressed="${String(unidadeFiltro === s)}">${s}<span class="contagem">${membros.filter((m) => m.unidade_sigla === s).length}</span></button>`)}`;
  };

  // Eventos do conteúdo do modal
  conteudo.addEventListener('change', (ev) => {
    if (ev.target.matches('[data-so-disponiveis]')) { soDisponiveis = ev.target.checked; desenharLista(); return; }
    if (ev.target.matches('.oc-se-membro input[type="checkbox"]')) {
      const id = Number(ev.target.value);
      if (ev.target.checked) selecionados.add(id); else selecionados.delete(id);
      ev.target.closest('.oc-se-membro').classList.toggle('selecionado', ev.target.checked);
      atualizarBotao();
    }
  });
  conteudo.addEventListener('input', debounce((ev) => {
    if (ev.target.matches('[data-pesquisa]')) { pesquisa = ev.target.value; desenharLista(); }
  }, 150));
  conteudo.addEventListener('click', (ev) => {
    const u = ev.target.closest('[data-unidade]');
    if (u) { unidadeFiltro = u.dataset.unidade; desenharUnidades(); desenharLista(); return; }
    const tirar = ev.target.closest('[data-tirar]');
    if (tirar) { selecionados.delete(Number(tirar.dataset.tirar)); desenharLista(); atualizarBotao(); }
  });

  const promessa = modal({
    titulo: 'Enviar equipa',
    subtitulo: `Escolha quem vai ao local · pessoas da unidade ${oc.unidade_atual_sigla} e das suas subunidades`,
    icone: 'users',
    largura: 'grande',
    conteudo,
    botoes: [
      { texto: 'Cancelar', tipo: 'secundario', valor: null },
      {
        texto: 'Enviar equipa', tipo: 'primario', icone: 'enviar', valor: 'enviar', desativado: true,
        aoClicar: async () => {
          if (!selecionados.size) throw new Error('Selecione pelo menos uma pessoa.');
          const instrucoes = conteudo.querySelector('[data-instrucoes]').value.trim() || undefined;
          return enviarAcao('equipa', { funcionario_ids: [...selecionados], instrucoes });
        },
      },
    ],
    aoAbrir: (c) => { controlo = c; },
  });

  desenharLista();
  atualizarBotao();
  try {
    const r = await api(`/unidades/${oc.unidade_atual_id}/membros`);
    membros = r?.membros || [];
  } catch (erro) {
    membros = [];
    erroMembros = erro;
  }
  desenharUnidades();
  desenharLista();
  atualizarBotao();

  const r = await promessa;
  if (r?.id) {
    const nomes = (membros || []).filter((m) => selecionados.has(m.id)).map((m) => m.nome.split(' ').slice(0, 1).concat(m.nome.split(' ').slice(-1)).join(' '));
    aplicarDetalhe(r, `${nomes.join(', ')} ${nomes.length === 1 ? 'foi notificado(a)' : 'foram notificados'} da tarefa.`, 'Equipa enviada');
  }
}

// ---- Informar estado ---------------------------------------------------------
async function modalInformarEstado() {
  const hoje = dataIso();
  const r = await formularioModal({
    titulo: 'Informar estado',
    subtitulo: `${oc.numero} · ${oc.assunto}`,
    icone: 'clock',
    descricao: 'Quem registou, o atendimento, a chefia e a equipa recebem esta atualização.',
    campos: [
      { nome: 'estado', rotulo: 'Situação', tipo: 'radio', estilo: 'cartoes', obrigatorio: true,
        valor: ['em_curso', 'em_espera'].includes(oc.estado) ? oc.estado : 'em_curso',
        opcoes: [
          { valor: 'em_curso', rotulo: 'Em curso', descricao: 'O trabalho está a decorrer normalmente.', cor: cor('estados_ocorrencia', 'em_curso') },
          { valor: 'em_espera', rotulo: 'Em espera', descricao: 'Vai demorar: material, obra ou terceiros.', cor: cor('estados_ocorrencia', 'em_espera') },
        ] },
      { nome: 'previsao_conclusao', rotulo: 'Previsão de conclusão', tipo: 'data', largura: 'metade', min: hoje,
        valor: oc.previsao_conclusao || '', ajuda: 'Obrigatória quando fica em espera.',
        validar: (v, vals) => {
          if (vals.estado === 'em_espera' && !v) return 'Indique a previsão de conclusão.';
          if (v && v < hoje) return 'A previsão não pode ser uma data passada.';
          return null;
        } },
      { nome: 'mensagem', rotulo: 'Mensagem', tipo: 'textarea', obrigatorio: true, linhas: 4, maxLength: 2000,
        placeholder: 'Ex.: Reparação do coletor exige abertura de vala; prevista conclusão a 14/10.' },
    ],
    textoSubmeter: 'Informar estado', iconeSubmeter: 'enviar',
    aoAlterar: limparErrosPreenchidos,
    aoSubmeter: (v) => enviarAcao('estado', { estado: v.estado, mensagem: v.mensagem, previsao_conclusao: v.previsao_conclusao || undefined }),
  });
  if (r?.id) aplicarDetalhe(r, `Estado: ${rotulo('estados_ocorrencia', r.estado)}${r.previsao_conclusao ? ` · previsão ${formatarData(r.previsao_conclusao)}` : ''}. Os interessados foram notificados.`, 'Estado atualizado');
}

// ---- Encerrar (resposta ao munícipe) ------------------------------------------
function modeloResposta() {
  const nome = String(oc.municipe_nome || '').replace(/\s*\(fict[ií]ci[oa]\)\s*/i, '').trim();
  const saudacao = nome ? `Exmo.(a) Sr.(a) ${nome},` : 'Exmo.(a) Senhor(a),';
  const local = oc.morada ? ` (local: ${oc.morada})` : '';
  const servico = oc.unidade_atual?.nome || 'serviços municipais competentes';
  const assinatura = oc.unidade_origem?.nome || 'Atendimento Municipal';
  return `${saudacao}

Agradecemos a sua participação n.º ${oc.numero}, registada a ${formatarData(oc.criada_em)}, relativa a «${oc.assunto}»${local}.

Informamos que a situação foi analisada e resolvida pelos serviços municipais (${servico}). Caso o problema volte a ocorrer, poderá contactar-nos indicando o número desta participação.

Com os melhores cumprimentos,
${assinatura} — Município do Montijo (simulação)`;
}

async function modalEncerrar() {
  const queixa = oc.tipo === 'queixa';
  const promessa = formularioModal({
    titulo: 'Encerrar ocorrência',
    subtitulo: `${oc.numero} · ${oc.assunto}`,
    icone: 'cadeado',
    largura: 'largo',
    descricao: queixa
      ? `A resposta fica registada e é dada ao munícipe${oc.municipe_contacto ? ` (${oc.municipe_contacto})` : ''}. O atendimento e a equipa são notificados.`
      : 'O processo fica fechado. A equipa e quem registou são notificados.',
    campos: [
      { nome: 'resposta_municipe', rotulo: queixa ? 'Resposta ao munícipe' : 'Resposta / conclusão (opcional)', tipo: 'textarea',
        obrigatorio: queixa, linhas: 9, maxLength: 4000,
        placeholder: 'Escreva a resposta ou use o modelo abaixo e ajuste-o.' },
      { nome: 'modelo', tipo: 'html', conteudo: html`<button type="button" class="btn btn-fantasma btn-pequeno oc-usar-modelo" data-modelo>${icone('lapis', 14)}Preencher com o modelo de resposta</button>` },
      { nome: 'mensagem', rotulo: 'Nota interna (opcional)', tipo: 'texto', maxLength: 500, placeholder: 'Ex.: Pavimento reposto; vala fechada.' },
    ],
    textoSubmeter: 'Encerrar', iconeSubmeter: 'cadeado', tipoSubmeter: 'sucesso',
    aoAlterar: limparErrosPreenchidos,
    aoSubmeter: (v) => enviarAcao('encerrar', { resposta_municipe: v.resposta_municipe || undefined, mensagem: v.mensagem || undefined }),
  });
  // O modal já está aberto: ligar o botão "modelo" (preenche a resposta com um texto educado)
  const m = ultimoModal();
  m?.querySelector('[data-modelo]')?.addEventListener('click', () => {
    const t = m.querySelector('[name="resposta_municipe"]');
    t.value = modeloResposta();
    t.dispatchEvent(new Event('input', { bubbles: true }));   // → aoAlterar tira o aviso "Preencha este campo."
    t.focus();
    t.setSelectionRange(0, 0);
    t.scrollTop = 0;
  });
  const r = await promessa;
  if (r?.id) aplicarDetalhe(r, queixa ? 'Processo fechado e resposta ao munícipe registada.' : 'Processo fechado.', `${r.numero} encerrada`);
}

// ---- Progresso do elemento da equipa ------------------------------------------
async function modalProgresso() {
  const minha = minhaLinhaEquipa();
  const passo = PROXIMO_PASSO[minha?.estado];
  if (!passo) return;
  const vistoria = oc.tipo === 'vistoria' && passo.estado === 'concluido';
  const campos = [];
  if (vistoria) {
    campos.push({ nome: 'resultado_vistoria', rotulo: 'Resultado da vistoria', tipo: 'radio', estilo: 'cartoes', obrigatorio: true,
      opcoes: lista('resultados_vistoria').map((x) => ({ valor: x.chave, rotulo: x.rotulo, cor: x.cor })) });
  }
  campos.push({
    nome: 'mensagem', tipo: 'textarea', linhas: 3, maxLength: 2000,
    rotulo: passo.estado === 'concluido' ? (vistoria ? 'Relatório da vistoria' : 'O que foi feito (opcional)') : 'Comentário (opcional)',
    placeholder: passo.estado === 'a_caminho' ? 'Ex.: Saída do estaleiro com a carrinha 12.'
      : passo.estado === 'no_local' ? 'Ex.: Confirmado abatimento do pavimento junto ao n.º 45.'
        : 'Ex.: Coletor substituído em 3 m; vala tapada provisoriamente.',
  });
  const r = await formularioModal({
    titulo: passo.texto,
    subtitulo: `${oc.numero} · ${oc.assunto}`,
    icone: passo.icone,
    descricao: passo.estado === 'concluido'
      ? 'A sua parte fica concluída. Quando todos os elementos concluírem, a ocorrência passa a «Resolvida».'
      : `${passo.dica} A chefia de ${oc.unidade_atual_sigla} é notificada.`,
    campos,
    textoSubmeter: passo.texto, iconeSubmeter: passo.icone, tipoSubmeter: passo.estado === 'concluido' ? 'sucesso' : 'primario',
    aoAlterar: limparErrosPreenchidos,
    aoSubmeter: (v) => enviarAcao('progresso', { estado: passo.estado, mensagem: v.mensagem || undefined, resultado_vistoria: v.resultado_vistoria || undefined }),
  });
  if (!r?.id) return;
  const mensagens = {
    a_caminho: 'A chefia sabe que vai a caminho do local.',
    no_local: 'Chegada ao local registada.',
    concluido: r.estado === 'resolvida' ? 'Todos concluíram: a ocorrência ficou resolvida e pronta a encerrar.' : 'A sua parte ficou concluída. Falta(m) outro(s) elemento(s) da equipa.',
  };
  aplicarDetalhe(r, mensagens[passo.estado], passo.texto);
}

// ---- Marcar como resolvida ------------------------------------------------------
async function modalResolvida() {
  const r = await formularioModal({
    titulo: 'Marcar como resolvida', subtitulo: oc.numero, icone: 'check-circle',
    descricao: 'A ocorrência passa a «Resolvida» e fica pronta a encerrar (com a resposta ao munícipe).',
    campos: [{ nome: 'mensagem', rotulo: 'Observações (opcional)', tipo: 'textarea', linhas: 3, placeholder: 'Ex.: Reparação concluída pelo empreiteiro.' }],
    textoSubmeter: 'Marcar como resolvida', iconeSubmeter: 'check-circle', tipoSubmeter: 'sucesso',
    aoAlterar: limparErrosPreenchidos,
    aoSubmeter: (v) => enviarAcao('resolver', { mensagem: v.mensagem || undefined }),
  });
  if (r?.id) aplicarDetalhe(r, 'Pode agora encerrar com a resposta ao munícipe.', 'Marcada como resolvida');
}

// ---- Arquivar / Devolver / Reabrir (motivo obrigatório) ---------------------------
async function modalMotivo(acao) {
  const config = {
    arquivar: { titulo: 'Arquivar ocorrência', icone: 'arquivo', botao: 'Arquivar', tipo: 'perigo', caminho: 'arquivar',
      descricao: 'Use quando não há seguimento: duplicada, fora da competência municipal, sem fundamento…',
      placeholder: 'Ex.: Competência da PSP — munícipe informado do contacto da esquadra.', sucesso: 'Ocorrência arquivada.' },
    devolver: { titulo: 'Devolver à triagem', icone: 'desfazer', botao: 'Devolver', tipo: 'primario', caminho: 'devolver',
      descricao: `Volta para ${oc.unidade_origem_sigla}, que a pode encaminhar para a unidade certa.`,
      placeholder: 'Ex.: Não é competência dos SMAS — a reparação do passeio é da UMOM.', sucesso: `Devolvida a ${oc.unidade_origem_sigla}.` },
    reabrir: { titulo: 'Reabrir ocorrência', icone: 'rodar', botao: 'Reabrir', tipo: 'primario', caminho: 'reabrir',
      descricao: `Volta à caixa de entrada de ${oc.unidade_atual_sigla}, que decide se envia nova equipa.`,
      placeholder: 'Ex.: O munícipe informa que a fuga voltou a aparecer.', sucesso: 'Ocorrência reaberta.' },
  }[acao];
  const r = await formularioModal({
    titulo: config.titulo, subtitulo: `${oc.numero} · ${oc.assunto}`, icone: config.icone, descricao: config.descricao,
    campos: [{ nome: 'motivo', rotulo: 'Motivo', tipo: 'textarea', obrigatorio: true, linhas: 3, maxLength: 1000, placeholder: config.placeholder }],
    textoSubmeter: config.botao, iconeSubmeter: config.icone, tipoSubmeter: config.tipo,
    aoAlterar: limparErrosPreenchidos,
    aoSubmeter: (v) => enviarAcao(config.caminho, { motivo: v.motivo }),
  });
  if (r?.id) aplicarDetalhe(r, config.sucesso, config.titulo);
}

// ---- Nota ------------------------------------------------------------------------
async function modalNota() {
  const r = await formularioModal({
    titulo: 'Adicionar nota', subtitulo: oc.numero, icone: 'mensagem',
    descricao: 'Fica na linha do tempo. A chefia e a equipa ativa são notificadas.',
    campos: [{ nome: 'mensagem', rotulo: 'Nota', tipo: 'textarea', obrigatorio: true, linhas: 4, maxLength: 2000, placeholder: 'Ex.: Munícipe voltou a ligar a perguntar pelo ponto da situação.' }],
    textoSubmeter: 'Adicionar nota', iconeSubmeter: 'mensagem',
    aoAlterar: limparErrosPreenchidos,
    aoSubmeter: (v) => enviarAcao('notas', { mensagem: v.mensagem }),
  });
  if (r?.id) aplicarDetalhe(r, 'A nota ficou registada na linha do tempo.', 'Nota adicionada');
}

// ---- Retirar elemento da equipa ------------------------------------------------------
async function removerMembro(funcionarioId, nome) {
  const ok = await confirmar(`${nome} deixa de fazer parte da equipa desta ocorrência e a tarefa desaparece da sua lista.`, {
    titulo: 'Retirar da equipa', textoConfirmar: 'Retirar', perigo: true,
  });
  if (!ok) return;
  const r = await api(`/ocorrencias/${oc.id}/equipa/${funcionarioId}`, { metodo: 'DELETE' });
  aplicarDetalhe(r, `${nome} foi retirado(a) da equipa.`, 'Equipa atualizada');
}

// ---- Fotografia (lerImagem reduz o tamanho antes de enviar em base64) ---------------
async function prepararFotografia(ficheiro) {
  let imagem;
  try {
    imagem = await lerImagem(ficheiro);
  } catch (erro) {
    toast({ tipo: 'erro', titulo: 'Fotografia inválida', mensagem: mensagemErro(erro) });
    return;
  }
  const conteudo = el('div', { class: 'oc-foto-previa' });
  conteudo.innerHTML = html`<img src="${imagem}" alt="Pré-visualização da fotografia">
    <div class="campo"><label class="campo-rotulo" for="oc-foto-legenda">Legenda <span class="texto-fraco">(opcional)</span></label>
      <input class="controlo" id="oc-foto-legenda" maxlength="200" placeholder="Ex.: Abatimento do pavimento antes da intervenção"></div>`;
  const r = await modal({
    titulo: 'Adicionar fotografia', subtitulo: oc.numero, icone: 'camara', conteudo,
    botoes: [
      { texto: 'Cancelar', tipo: 'secundario', valor: null },
      { texto: 'Enviar fotografia', tipo: 'primario', icone: 'upload', valor: 'enviar',
        aoClicar: () => enviarAcao('anexos', { imagem, legenda: conteudo.querySelector('input').value.trim() || undefined }) },
    ],
  });
  if (r?.id) aplicarDetalhe(r, 'A fotografia ficou associada à ocorrência.', 'Fotografia adicionada');
}
