// =====================================================================================
// paginas/obras-comum.js — código partilhado pelas páginas de obras
// -------------------------------------------------------------------------------------
// Usado por obras.js (lista + mapa), obra-detalhe.js (ficha da obra) e mapa.js (camada
// "Obras" do Mapa do concelho). Contém:
//  • garantirEstilosObras()  — carrega css/paginas/obras.css uma única vez;
//  • rótulos curtos, cores dos grupos e explicação de cada estado (para os formulários);
//  • estaAtrasada(), chipObra(), etiquetaTipo(), corProgresso(), popupObra() (popup no mapa);
//  • o "percurso típico" de cada tipo de obra (spec 05 "OBRAS") e o desenho do percurso;
//  • ajudas para os seletores de técnicos (lista de membros vinda de /api/unidades/:id/membros;
//    sem a extensão da assiduidade não há situação do dia e todos contam como disponíveis).
// Os estados, cores e rótulos oficiais vêm SEMPRE do servidor (constantes.js).
// =====================================================================================
import { rotulo, cor, item, lista, nomeCurtoFreguesia, moduloAtivo } from '../constantes.js';
import {
  html, icone, chip, etiqueta, avatar, chipSituacao, dataIso, paraData, formatarPercentagem, formatarData, barraProgresso,
} from '../ui.js';

// ---------- Folha de estilos própria (não mexemos em estilos.css, que é partilhado) ----------
let promessaEstilos = null;

/** Junta <link href="/css/paginas/obras.css"> ao <head> (só uma vez) e espera que carregue. */
export function garantirEstilosObras() {
  if (promessaEstilos) return promessaEstilos;
  promessaEstilos = new Promise((resolver) => {
    let link = document.querySelector('link[data-estilos="obras"]');
    if (link?.sheet) { resolver(); return; }
    if (!link) {
      link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/css/paginas/obras.css';
      link.dataset.estilos = 'obras';
      document.head.append(link);
    }
    // Mesmo que falhe (sem rede), a página aparece na mesma — só fica menos arrumada.
    const fim = () => resolver();
    link.addEventListener('load', fim, { once: true });
    link.addEventListener('error', fim, { once: true });
    setTimeout(fim, 1500);
  });
  return promessaEstilos;
}

// ---------- Rótulos curtos (para tabelas e chips) ----------
export const TIPO_CURTO = {
  empreitada: { rotulo: 'Empreitada', icone: 'edificio', cor: '#0e4f86' },
  particular: { rotulo: 'Particular', icone: 'casa', cor: '#6d28d9' },
  loteamento: { rotulo: 'Loteamento', icone: 'mapa', cor: '#0f766e' },
  rede_smas: { rotulo: 'Redes SMAS', icone: 'gota', cor: '#0e7490' },
};

const ESTADO_CURTO = {
  em_apreciacao: 'Em apreciação',
  em_contratacao: 'Em contratação',
  rececao_provisoria: 'Em garantia',
};

// Cor de cada grupo (chips de filtro rápido da lista)
export const COR_GRUPO = {
  preparacao: '#6366f1', em_curso: '#2563eb', vistoria: '#ea580c',
  parada: '#ca8a04', concluida: '#16a34a', arquivada: '#6b7280',
};

// O que significa cada estado — aparece como ajuda no formulário "Atualizar obra"
// (texto baseado no RJUE e no Código dos Contratos Públicos, ver pesquisa/obras.md §5).
const SIGNIFICADO_ESTADO = {
  em_projeto: 'Obra municipal em programa, estudo prévio ou projeto de execução (com pareceres internos).',
  em_apreciacao: 'Pedido particular ou de loteamento submetido e ainda sem título: saneamento, consultas a entidades, apreciação e decisão (RJUE).',
  em_contratacao: 'Procedimento de contratação pública: decisão de contratar, propostas, adjudicação, contrato e visto do Tribunal de Contas (CCP).',
  licenciada: 'Título emitido ou contrato eficaz — aguarda a consignação ou a comunicação do início dos trabalhos.',
  em_curso: 'Obra a decorrer. Atualize a % de execução (autos de medição nas empreitadas; estimativa da fiscalização nas obras particulares).',
  suspensa: 'Trabalhos parados, total ou parcialmente, com auto de suspensão. Indique o motivo e a previsão de retoma.',
  embargada: 'Embargo por despacho do Presidente da Câmara (ou Vereador com delegação), preparado pela fiscalização municipal.',
  aguarda_vistoria: 'Conclusão comunicada ou vistoria determinada (receção provisória/definitiva ou autorização de utilização). Agende a vistoria.',
  rececao_provisoria: 'Receção provisória feita: obra terminada e prazo de garantia a correr até à receção definitiva.',
  concluida: 'Receção definitiva ou autorização de utilização concedida — processo de obra concluído.',
  arquivada: 'Processo sem seguimento: indeferido, caducado, desistência, procedimento deserto ou contrato resolvido.',
};

// Exemplo de mensagem para o histórico, consoante o estado escolhido
const EXEMPLO_MENSAGEM = {
  em_projeto: 'Ex.: Entregue o projeto de execução; aguarda parecer dos SMAS.',
  em_apreciacao: 'Ex.: Saneamento concluído; consulta às entidades externas (20 dias).',
  em_contratacao: 'Ex.: Abertura das propostas a 29/09; júri em análise.',
  licenciada: 'Ex.: Contrato com visto do Tribunal de Contas; consignação agendada para 20/10.',
  em_curso: 'Ex.: Auto de medição n.º 7 — concluída a pavimentação do troço norte.',
  suspensa: 'Ex.: Suspensão parcial — patologia na estrutura metálica da cobertura (auto de 15/09).',
  embargada: 'Ex.: Embargo parcial por despacho do Presidente — mezanino não licenciado.',
  aguarda_vistoria: 'Ex.: O empreiteiro comunicou a conclusão e pediu a vistoria de receção provisória.',
  rececao_provisoria: 'Ex.: Auto de receção provisória assinado; garantia até 09/2031.',
  concluida: 'Ex.: Auto de receção definitiva assinado; cauções libertadas.',
  arquivada: 'Ex.: Pedido indeferido após audiência prévia (despacho de 02/10).',
};

export function significadoEstado(estado) {
  return SIGNIFICADO_ESTADO[estado] || item('estados_obra', estado)?.descricao || '';
}
export function exemploMensagem(estado) {
  return EXEMPLO_MENSAGEM[estado] || 'Ex.: Descreva o que mudou na obra.';
}

// ---------- Pequenos componentes ----------

/** Chip do estado da obra (curto = versão compacta para tabelas; o rótulo completo fica no tooltip) */
export function chipObra(estado, { curto = false, pequeno = false } = {}) {
  if (!estado) return html`<span class="texto-suave">—</span>`;
  const completo = rotulo('estados_obra', estado);
  const texto = curto && ESTADO_CURTO[estado] ? ESTADO_CURTO[estado] : completo;
  return chip(texto, cor('estados_obra', estado), { titulo: curto ? completo : significadoEstado(estado), pequeno });
}

/** Etiqueta do tipo de obra (ícone + nome curto; o nome legal fica no tooltip) */
export function etiquetaTipo(tipo, { completo = false } = {}) {
  const t = TIPO_CURTO[tipo] || { rotulo: rotulo('tipos_obra', tipo), icone: 'capacete', cor: '#5f6f81' };
  const texto = completo ? rotulo('tipos_obra', tipo) : t.rotulo;
  return html`<span title="${rotulo('tipos_obra', tipo)}">${etiqueta(texto, { icone: t.icone, cor: t.cor })}</span>`;
}

/** Obra terminada (concluída, em garantia ou arquivada) — não pode estar atrasada */
export function obraTerminada(obra) {
  return ['concluida', 'arquivada'].includes(item('estados_obra', obra?.estado)?.grupo);
}

/** Atrasada = não terminada e fim previsto < hoje (o servidor também envia "atrasada") */
export function estaAtrasada(obra) {
  if (!obra) return false;
  if (obra.atrasada != null) return Boolean(Number(obra.atrasada) || obra.atrasada === true);
  return !obraTerminada(obra) && Boolean(obra.data_fim_prevista) && obra.data_fim_prevista < dataIso();
}

/** Dias de atraso (inteiro ≥ 0) */
export function diasDeAtraso(obra) {
  const fim = paraData(obra?.data_fim_prevista);
  if (!fim) return 0;
  const hojeD = paraData(dataIso());
  return Math.max(0, Math.round((hojeD - fim) / 86400000));
}

/** Cor da barra de progresso: suspensa/embargada ficam com a cor do estado */
export function corProgresso(obra) {
  if (['suspensa', 'embargada'].includes(obra?.estado)) return cor('estados_obra', obra.estado);
  if (Number(obra?.percentagem) >= 100 || item('estados_obra', obra?.estado)?.grupo === 'concluida') return '#16a34a';
  return null;   // cor primária por omissão
}

/** Freguesia: nome curto ('Pegões' em vez de 'União das Freguesias de Pegões') */
export function freguesiaCurta(nome) {
  return nome ? nomeCurtoFreguesia(nome) : '';
}

/** Conteúdo do popup de uma obra no mapa (código, estado, designação, progresso, atraso, «Abrir obra») */
export function popupObra(o) {
  return html`<div class="popup-obra">
    <div class="popup-obra-topo"><span class="numero-oc">${o.codigo}</span>${chipObra(o.estado, { curto: true, pequeno: true })}</div>
    <strong class="popup-obra-titulo">${o.designacao}</strong>
    <span class="popup-obra-meta">${TIPO_CURTO[o.tipo]?.rotulo || rotulo('tipos_obra', o.tipo)} · ${freguesiaCurta(o.freguesia) || '—'}</span>
    ${barraProgresso(o.percentagem, { cor: corProgresso(o), fina: true })}
    ${estaAtrasada(o) ? html`<span class="popup-obra-atraso">${icone('alerta-triangulo', 12)}Atrasada — fim previsto ${formatarData(o.data_fim_prevista)}</span>` : ''}
    <a href="#/obras/${o.id}">Abrir obra ${icone('seta-direita', 13)}</a>
  </div>`;
}

/** 'Ana Costa Ribeiro' → 'Ana Ribeiro' */
export function nomeCurto(nome) {
  const p = String(nome || '').trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1]}` : (p[0] || '');
}

/** Texto sem acentos e em minúsculas (pesquisa) */
export function normalizar(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** As obras municipais (empreitadas e redes SMAS) seguem o CCP; as restantes o RJUE */
export function ehObraPublica(tipo) {
  return tipo === 'empreitada' || tipo === 'rede_smas';
}

// =====================================================================================
// Percurso típico de cada tipo de obra (spec 05 "OBRAS" + pesquisa/obras.md §5.1)
//   empreitada  em_projeto → em_contratacao → licenciada → em_curso ⇄ suspensa → aguarda_vistoria
//               → rececao_provisoria → aguarda_vistoria (definitiva) → concluida
//   particular  em_apreciacao → licenciada → em_curso ⇄ suspensa/embargada → aguarda_vistoria → concluida
//   loteamento  como a particular + receção provisória e definitiva das obras de urbanização
// "suspensa" e "embargada" são desvios do passo "em execução"; "arquivada" é um fim alternativo.
// =====================================================================================
const PERCURSO_PUBLICO = [
  { estado: 'em_projeto', rotulo: 'Projeto' },
  { estado: 'em_contratacao', rotulo: 'Contratação', sub: 'CCP' },
  { estado: 'licenciada', rotulo: 'A aguardar início', sub: 'consignação' },
  { estado: 'em_curso', rotulo: 'Em execução' },
  { estado: 'aguarda_vistoria', rotulo: 'Vistoria', sub: 'receção provisória' },
  { estado: 'rececao_provisoria', rotulo: 'Em garantia' },
  { estado: 'aguarda_vistoria', rotulo: 'Vistoria', sub: 'receção definitiva' },
  { estado: 'concluida', rotulo: 'Concluída' },
];

export const PERCURSOS = {
  empreitada: PERCURSO_PUBLICO,
  rede_smas: PERCURSO_PUBLICO,
  particular: [
    { estado: 'em_apreciacao', rotulo: 'Apreciação', sub: 'RJUE' },
    { estado: 'licenciada', rotulo: 'Título emitido', sub: 'a aguardar início' },
    { estado: 'em_curso', rotulo: 'Em execução' },
    { estado: 'aguarda_vistoria', rotulo: 'Vistoria', sub: 'autorização de utilização' },
    { estado: 'concluida', rotulo: 'Concluída' },
  ],
  loteamento: [
    { estado: 'em_apreciacao', rotulo: 'Apreciação', sub: 'RJUE' },
    { estado: 'licenciada', rotulo: 'Alvará emitido', sub: 'a aguardar início' },
    { estado: 'em_curso', rotulo: 'Obras de urbanização' },
    { estado: 'aguarda_vistoria', rotulo: 'Vistoria', sub: 'receção provisória' },
    { estado: 'rececao_provisoria', rotulo: 'Em garantia' },
    { estado: 'aguarda_vistoria', rotulo: 'Vistoria', sub: 'receção definitiva' },
    { estado: 'concluida', rotulo: 'Concluída' },
  ],
};

// Histórico por ordem cronológica (o servidor pode enviar do mais antigo ou do mais recente)
function historicoCronologico(obra) {
  const h = Array.isArray(obra?.historico) ? [...obra.historico] : [];
  return h.sort((a, b) => String(a.criado_em || '').localeCompare(String(b.criado_em || '')) || (a.id || 0) - (b.id || 0));
}

// Já passou pela receção provisória? (decide qual das duas "vistorias" é a atual)
function passouGarantia(obra) {
  return historicoCronologico(obra).some((h) => h.estado === 'rececao_provisoria');
}

/** Índice do passo atual no percurso (-1 se o estado não fizer parte do percurso) */
function indicePasso(percurso, estado, obra) {
  if (['suspensa', 'embargada'].includes(estado)) return percurso.findIndex((p) => p.estado === 'em_curso');
  const indices = percurso.map((p, i) => (p.estado === estado ? i : -1)).filter((i) => i >= 0);
  if (!indices.length) return -1;
  if (indices.length > 1 && passouGarantia(obra)) return indices[indices.length - 1];
  return indices[0];
}

/** Próximo passo sugerido (texto curto) */
export function proximoPasso(obra) {
  const publica = ehObraPublica(obra.tipo);
  switch (obra.estado) {
    case 'em_projeto': return 'Concluir o projeto de execução e lançar o procedimento de contratação.';
    case 'em_apreciacao': return 'Decisão sobre o pedido e emissão do título depois do pagamento das taxas.';
    case 'em_contratacao': return 'Adjudicação, contrato e visto do Tribunal de Contas (quando aplicável).';
    case 'licenciada': return publica ? 'Auto de consignação — início dos trabalhos.' : 'Comunicação do início dos trabalhos pelo titular.';
    case 'em_curso': return 'Acompanhar a execução; quando os trabalhos terminarem, agendar a vistoria.';
    case 'suspensa': return 'Retomar os trabalhos (auto de retoma) e rever o prazo de execução.';
    case 'embargada': return 'Legalização ou reposição da legalidade e levantamento do embargo por despacho.';
    case 'aguarda_vistoria':
      if (obra.tipo === 'particular') return 'Realizar a vistoria para autorização de utilização.';
      return passouGarantia(obra) ? 'Realizar a vistoria de receção definitiva (fim da garantia).' : 'Realizar a vistoria de receção provisória.';
    case 'rececao_provisoria': return 'No fim do prazo de garantia: vistoria de receção definitiva e libertação da caução.';
    case 'concluida': return 'Processo concluído.';
    case 'arquivada': return 'Processo arquivado — sem seguimento.';
    default: return '';
  }
}

/** Tipo de vistoria mais provável para o estado atual da obra (valor por omissão no formulário) */
export function tipoVistoriaSugerido(obra) {
  if (obra.estado === 'embargada') return 'fiscalizacao';
  if (obra.estado === 'rececao_provisoria') return 'rececao_definitiva';
  if (['em_curso', 'aguarda_vistoria', 'suspensa'].includes(obra.estado)) {
    if (obra.tipo === 'particular') return obra.estado === 'aguarda_vistoria' ? 'vistoria_utilizacao' : 'fiscalizacao';
    if (obra.estado === 'aguarda_vistoria' && passouGarantia(obra)) return 'rececao_definitiva';
    return obra.estado === 'aguarda_vistoria' || Number(obra.percentagem) >= 100 ? 'rececao_provisoria' : 'fiscalizacao';
  }
  return 'fiscalizacao';
}

/** Desenha o percurso da obra (passos feitos / atual / por fazer) — devolve HtmlSeguro */
export function desenharPercurso(obra) {
  const percurso = PERCURSOS[obra.tipo] || PERCURSO_PUBLICO;
  const arquivada = obra.estado === 'arquivada';
  let atual = indicePasso(percurso, obra.estado, obra);

  // Arquivada: os passos feitos são os que a obra atingiu antes de ser arquivada
  let feitosAte = atual;
  if (arquivada) {
    feitosAte = -1;
    for (const h of historicoCronologico(obra)) {
      const i = h.estado && h.estado !== 'arquivada' ? indicePasso(percurso, h.estado, obra) : -1;
      if (i > feitosAte) feitosAte = i;
    }
    atual = -1;
  }

  const desvio = ['suspensa', 'embargada'].includes(obra.estado) ? obra.estado : null;
  const corAtual = cor('estados_obra', obra.estado);
  const concluida = obra.estado === 'concluida';

  const passos = percurso.map((p, i) => {
    let classe = 'futuro';
    if (arquivada) classe = i <= feitosAte ? 'feito' : 'futuro';
    else if (i < atual || (concluida && i === atual)) classe = 'feito';
    else if (i === atual) classe = 'atual';
    const corPasso = classe === 'atual' ? corAtual : cor('estados_obra', p.estado);
    const marca = classe === 'feito' ? icone('check', 14)
      : classe === 'atual' && desvio ? icone(desvio === 'suspensa' ? 'pausa' : 'proibido', 14)
        : html`<span>${i + 1}</span>`;
    const sub = classe === 'atual' && desvio ? rotulo('estados_obra', desvio)
      : classe === 'atual' && obra.estado === 'em_curso' ? `${formatarPercentagem(Number(obra.percentagem) || 0)} executado`
        : (p.sub || '');
    return html`<li class="percurso-passo ${classe}${classe === 'atual' && desvio ? ' desvio' : ''}" style="--passo-cor:${corPasso}"${classe === 'atual' ? html` aria-current="step"` : ''}>
      <span class="percurso-marca">${marca}</span>
      <span class="percurso-rotulo">${p.rotulo}</span>
      ${sub ? html`<span class="percurso-sub">${sub}</span>` : ''}
    </li>`;
  });
  if (arquivada) {
    passos.push(html`<li class="percurso-passo atual terminal" style="--passo-cor:${corAtual}" aria-current="step">
      <span class="percurso-marca">${icone('arquivo', 14)}</span><span class="percurso-rotulo">Arquivada</span></li>`);
  }
  return html`<ol class="percurso" style="--passos:${passos.length}">${passos}</ol>`;
}

// =====================================================================================
// Técnicos (membros das unidades) — para os seletores dos formulários
// =====================================================================================

const RE_TECNICO = /engenh|t[ée]cnic[oa] superior|fiscal|arquitet|topógraf|topograf/i;

/** Ordena para vistorias: técnico responsável, engenheiros/terreno, disponíveis primeiro; chefias no fim */
export function ordenarTecnicos(membros, { tecnicoId = null, unidadeObraId = null } = {}) {
  const peso = (m) => {
    if (tecnicoId && m.id === tecnicoId) return 0;
    const chefia = m.perfil && m.perfil !== 'trabalhador' && !/^tecnico/.test(m.perfil);
    if (chefia) return 5;
    const tecnico = RE_TECNICO.test(m.cargo || '');
    if (tecnico && Number(m.trabalho_terreno)) return 1;
    if (tecnico) return 2;
    if (Number(m.trabalho_terreno)) return 3;
    return 4;
  };
  return [...membros].sort((a, b) => peso(a) - peso(b)
    || (b.situacao?.disponivel ? 1 : 0) - (a.situacao?.disponivel ? 1 : 0)
    || (unidadeObraId ? (b.unidade_id === unidadeObraId) - (a.unidade_id === unidadeObraId) : 0)
    || String(a.nome).localeCompare(String(b.nome), 'pt'));
}

/** Opções para um <select> de técnico responsável (agrupadas pela sigla da unidade) */
export function opcoesTecnico(membros = [], atual = null) {
  const opcoes = membros.map((m) => ({ valor: m.id, rotulo: `${m.nome} — ${m.cargo || 'sem cargo'}`, grupo: m.unidade_sigla || 'Unidade' }));
  // o técnico atual pode pertencer a outra unidade: não o deixar "desaparecer" do formulário
  if (atual?.id && !opcoes.some((o) => o.valor === atual.id)) {
    opcoes.unshift({ valor: atual.id, rotulo: `${atual.nome} — ${atual.cargo || 'técnico atual'}`, grupo: 'Técnico atual' });
  }
  return opcoes;
}

/** Rótulo rico (HtmlSeguro) de um técnico no seletor de vistorias: avatar, nome, cargo, situação */
export function rotuloTecnico(m, { responsavel = false } = {}) {
  const comAssiduidade = moduloAtivo('assiduidade');   // sem ela não há situação do dia (nem "indisponível")
  const disponivel = !comAssiduidade || Boolean(m.situacao?.disponivel);
  const pesquisa = normalizar(`${m.nome} ${m.cargo || ''} ${m.unidade_sigla || ''} ${m.numero_mecanografico || ''}`);
  return html`<span class="tecnico-opcao" data-disponivel="${disponivel ? '1' : '0'}" data-pesquisa="${pesquisa}">
    ${avatar(m.nome, { tamanho: 30 })}
    <span class="tecnico-info">
      <span class="tecnico-nome">${m.nome}${responsavel ? html` <span class="tecnico-marca" title="Técnico responsável pela obra">responsável</span>` : ''}</span>
      <span class="tecnico-meta">${m.cargo || '—'} · ${m.unidade_sigla || ''}${Number(m.tarefas_ativas) ? html` · ${m.tarefas_ativas} tarefa(s)` : ''}</span>
    </span>
    ${comAssiduidade ? chipSituacao(m.situacao, { pequeno: true }) : ''}
  </span>`;
}

/** Opções de freguesias (valor = nome oficial; rótulo = nome curto), pela ordem do servidor */
export function opcoesFreguesias() {
  return lista('freguesias').map((f) => ({ valor: f.nome || f.chave, rotulo: f.nome_curto || freguesiaCurta(f.nome || f.chave) }));
}
