// =====================================================================================
// paginas/alertas.js — Alertas: avisos à população (#/alertas) — todos os perfis (só leitura)
// -------------------------------------------------------------------------------------
// • Situação atual do município: situação de alerta, PMEPC, Estado de Prontidão Municipal,
//   perigo de incêndio rural, avisos do IPMA e CCOM (GET /api/pc/estado);
// • Avisos à população em vigor, em cartões grandes com a cor do nível, tipo de aviso
//   (preventivo / de ação), risco, freguesias, mensagem e medidas de autoproteção;
// • Histórico dos avisos terminados (GET /api/pc/alertas?estado=terminado);
// • Legenda dos níveis e diferença entre "aviso preventivo" e "aviso de ação".
// Tudo é uma SIMULAÇÃO ("EXERCÍCIO"). Quem é do SMPC tem um atalho para a Sala de Operações.
// =====================================================================================
import { api } from '../api.js';
import { temPermissao } from '../sessao.js';
import { item, lista, rotulo, cor, nomeCurtoFreguesia } from '../constantes.js';
import {
  html, icone, chip, chipNivel, etiqueta, tabela, modal, erroCarregamento, esqueleto, estadoVazio, linhaTempo,
  aoAtualizar, formatarDataHora, tempoRelativo,
} from '../ui.js';
import { garantirEstilos, iconeRisco, rotuloRisco } from './equipa-comum.js';

let raiz = null;
let pedido = 0;

export async function render(contentor) {
  raiz = contentor;
  await garantirEstilos();
  if (raiz !== contentor) return;
  const pc = temPermissao('protecao_civil');

  contentor.innerHTML = html`
    <div class="cabecalho-pagina">
      <div>
        <h2 class="titulo-pagina">Alertas — avisos à população <span class="tag-exercicio">Exercício</span></h2>
        <p class="texto-suave">Avisos à população emitidos pelo Serviço Municipal de Proteção Civil do Montijo — simulação.</p>
      </div>
      <div class="cabecalho-pagina-acoes">
        ${pc ? html`<a class="btn btn-pc" href="#/protecao-civil">${icone('escudo-alerta', 16)}Abrir Sala de Operações</a>` : ''}
      </div>
    </div>
    <section class="cartao al-situacao">${html`<div style="padding:16px 20px">${esqueleto(2)}</div>`}</section>
    <div class="grelha-principal">
      <div class="coluna-principal">
        <div class="al-ativos">${html`<section class="cartao">${esqueleto(5)}</section>`}</div>
        <section class="cartao al-historico">
          <div class="cartao-cabecalho"><div><h3 class="cartao-titulo">${icone('historico', 18)}Histórico de avisos</h3>
            <p class="cartao-subtitulo">Avisos já terminados — clique numa linha para ver o aviso completo.</p></div></div>
          <div class="cartao-tabela al-historico-tabela">${esqueleto(4)}</div>
        </section>
      </div>
      <aside class="coluna-lateral">
        <section class="cartao al-legenda">${htmlLegenda()}</section>
        <section class="cartao al-eventos"></section>
        <section class="cartao">
          <div class="al-112">
            <span class="al-112-numero">112</span>
            <div><strong>Em caso de emergência ligue 112</strong>
              <p class="texto-pequeno texto-suave mb-0">Número Europeu de Emergência. Os restantes contactos desta consola são fictícios.</p></div>
          </div>
        </section>
      </aside>
    </div>`;

  await carregar();
  aoAtualizar(['alerta', 'pc'], () => carregar());
}

export function destruir() {
  raiz = null;
}

// =====================================================================================
// Dados
// =====================================================================================

async function carregar() {
  const n = ++pedido;
  const [re, rh] = await Promise.allSettled([api('/pc/estado'), api('/pc/alertas?estado=terminado')]);
  if (n !== pedido || !raiz) return;

  let estado = re.status === 'fulfilled' ? re.value : null;
  if (!estado) {
    // Recurso: o painel também traz os avisos ativos e um resumo da situação
    try {
      const p = await api('/painel');
      if (n !== pedido || !raiz) return;
      const s = p?.situacao_pc || {};
      estado = {
        parcial: true,
        alertas_ativos: p?.alertas_ativos || [],
        situacao_alerta: { ativa: Boolean(s.situacao_alerta) },
        pmepc: { ativo: Boolean(s.pmepc_ativo) },
        epm: { nivel: Number(s.epm) || 0, rotulo: rotulo('niveis_epm', String(Number(s.epm) || 0)) },
      };
    } catch (e) {
      if (n !== pedido || !raiz) return;
      erroCarregamento(raiz.querySelector('.al-ativos'), re.reason || e, () => carregar());
      raiz.querySelector('.al-situacao').innerHTML = '';
      raiz.querySelector('.al-historico-tabela').innerHTML = '';
      return;
    }
  }
  desenharSituacao(estado);
  desenharAtivos(estado.alertas_ativos || []);
  desenharEventos(estado.eventos || null);
  desenharHistorico(rh.status === 'fulfilled' ? rh.value?.alertas || [] : null, rh.reason);
}

// =====================================================================================
// Situação municipal
// =====================================================================================

function desde(obj) {
  if (!obj?.desde) return '';
  return `desde ${formatarDataHora(obj.desde)}`;
}

function desenharSituacao(e) {
  const epm = Number(e.epm?.nivel) || 0;
  const epmInfo = item('niveis_epm', String(epm));
  const perigo = e.perigo_incendio?.classe;
  const avisos = e.avisos_meteo;
  const celula = (rotuloCel, conteudo, sub = '', titulo = '') => html`<div class="al-celula"${titulo ? html` title="${titulo}"` : ''}>
    <span class="al-celula-rotulo">${rotuloCel}</span>${conteudo}${sub ? html`<span class="al-celula-sub">${sub}</span>` : ''}</div>`;

  const situacaoAtiva = e.situacao_alerta?.ativa;
  raiz.querySelector('.al-situacao').innerHTML = html`
    <div class="al-situacao-titulo">
      <h3>${icone('escudo-alerta', 18)}Situação atual do município</h3>
      <span class="texto-pequeno texto-suave">${e.parcial ? 'Resumo (estado detalhado indisponível)' : 'Atualizado em tempo real'}</span>
    </div>
    <div class="al-celulas">
      ${celula('Situação municipal',
        situacaoAtiva ? chip('Situação de alerta', '#e8590c', { solido: true, icone: 'sirene' }) : chip('Normalidade', '#16a34a'),
        situacaoAtiva ? desde(e.situacao_alerta) : 'Sem declaração em vigor',
        situacaoAtiva ? `Declarada por ${e.situacao_alerta.por_cargo || e.situacao_alerta.por_nome || '—'} (Lei n.º 27/2006, art. 13.º)` : '')}
      ${celula('PMEPC', e.pmepc?.ativo ? chip('Ativado', '#dc2626') : chipNaoAtivo(e.pmepc),
        e.pmepc?.ativo ? desde(e.pmepc) : 'Plano de emergência', 'Plano Municipal de Emergência de Proteção Civil')}
      ${celula('Prontidão municipal (EPM)', chip(`Nível ${epm}`, epmInfo?.cor || '#64748b', { titulo: epmInfo?.medidas }),
        epmInfo?.rotulo || 'Estado de Prontidão Municipal', epmInfo?.quando || '')}
      ${celula('Perigo de incêndio rural', perigo ? chipEstado('classes_perigo_incendio', perigo) : html`<span class="texto-fraco">—</span>`,
        perigo ? 'Classe do IPMA' : 'Indisponível')}
      ${celula('Avisos IPMA', Array.isArray(avisos)
        ? (avisos.length
          ? html`<span class="linha">${avisos.slice(0, 2).map((a) => chip(`${rotulo('parametros_meteo', a.parametro)}`, cor('niveis_alerta', a.nivel), { pequeno: true, titulo: `${rotulo('niveis_alerta', a.nivel)} até ${formatarDataHora(a.fim)}${a.descricao ? ` — ${a.descricao}` : ''}` }))}</span>`
          : chip('Sem avisos', '#16a34a'))
        : html`<span class="texto-fraco">—</span>`,
        Array.isArray(avisos) && avisos.length > 2 ? `+${avisos.length - 2} · distrito de Setúbal` : 'Distrito de Setúbal')}
      ${celula('CCOM', e.ccom ? (e.ccom.ativo ? chip('Ativado', '#0d9488') : chipNaoAtivo(e.ccom)) : html`<span class="texto-fraco">—</span>`,
        e.ccom?.ativo ? desde(e.ccom) : 'Coordenação operacional', 'Centro de Coordenação Operacional Municipal')}
    </div>`;
}

// PMEPC / CCOM desligados: «Não ativado» se nunca foram ativados; «Desativado» só depois de uma desativação
function chipNaoAtivo(interruptor) {
  return interruptor?.desde ? chip('Desativado', '#64748b', { titulo: `Desativado em ${formatarDataHora(interruptor.desde)}` }) : chip('Não ativado', '#64748b');
}

function chipEstado(grupo, chave) {
  return chip(rotulo(grupo, chave), cor(grupo, chave));
}

// =====================================================================================
// Avisos em vigor
// =====================================================================================

function medidasDe(a) {
  return String(a.medidas || '').split('\n').map((m) => m.replace(/^[-•·\s]+/, '').trim()).filter(Boolean);
}

/** Cartão grande de um aviso (também usado no modal do histórico) */
function htmlCartao(a, { historico = false } = {}) {
  const info = item('niveis_alerta', a.nivel) || {};
  const medidas = medidasDe(a);
  const tipoAviso = item('tipos_aviso', a.tipo_aviso);
  const freguesias = (a.freguesias || []).map((f) => nomeCurtoFreguesia(f));
  const emissor = a.emitido_por_cargo || a.emitido_por_nome || a.criado_por_nome;
  return html`<article class="cartao al-cartao nivel-${a.nivel}" style="--nivel-cor:${info.cor || '#f57c00'};--nivel-texto:${info.cor_texto || '#ffffff'}" aria-label="Aviso ${a.nivel}: ${a.titulo}">
    <div class="al-cartao-topo">
      ${icone(a.tipo_aviso === 'acao' ? 'sirene' : 'megafone', 20)}
      <span class="al-cartao-nivel">AVISO ${String(a.nivel || '').toUpperCase()}</span>
      <span class="al-cartao-tipo" title="${tipoAviso?.descricao || ''}">· ${tipoAviso?.rotulo || 'Aviso'}</span>
      ${a.codigo ? html`<span class="al-codigo">${a.codigo}</span>` : ''}
      <span class="tag-exercicio">Exercício</span>
    </div>
    <div class="al-cartao-corpo"${medidas.length ? '' : html` style="grid-template-columns:minmax(0,1fr)"`}>
      <div>
        <p class="al-risco">${icone(iconeRisco(a.tipo_risco), 15)}${rotuloRisco(a.tipo_risco)}</p>
        <h3 class="al-titulo">${a.titulo}</h3>
        <p class="al-mensagem">${a.mensagem}</p>
        ${freguesias.length ? html`<div class="al-freguesias">${freguesias.map((f) => etiqueta(f, { icone: 'mapa-pin' }))}</div>` : ''}
        <div class="al-meta">
          ${emissor ? html`<span>${icone('user', 14)}Emitido por: ${emissor}${a.emitido_por_nome && a.emitido_por_cargo ? ` (${a.emitido_por_nome})` : ''}</span>` : ''}
          ${a.emitido_em ? html`<span>${icone('clock', 14)}${formatarDataHora(a.emitido_em)}</span>` : ''}
          ${historico
            ? html`<span>${icone('check-circle', 14)}Terminado ${a.terminado_em ? formatarDataHora(a.terminado_em) : ''}${a.terminado_por_nome ? ` por ${a.terminado_por_nome}` : ''}</span>`
            : a.valido_ate
              ? html`<span>${icone('ampulheta', 14)}Válido até ${formatarDataHora(a.valido_ate)} (${tempoRelativo(a.valido_ate)})</span>`
              : html`<span>${icone('ampulheta', 14)}Sem prazo de validade definido</span>`}
          ${a.expirado && !historico ? chip('Validade ultrapassada', '#64748b', { pequeno: true, titulo: 'O aviso continua ativo até ser terminado pelo SMPC' }) : ''}
        </div>
      </div>
      ${medidas.length ? html`<div class="al-medidas">
        <p class="al-medidas-titulo">Medidas de autoproteção</p>
        <ul>${medidas.map((m) => html`<li>${icone('check-circle', 15)}<span>${m}</span></li>`)}</ul>
      </div>` : ''}
    </div>
  </article>`;
}

function desenharAtivos(alertas) {
  const caixa = raiz.querySelector('.al-ativos');
  const peso = (a) => item('niveis_alerta', a.nivel)?.peso || 0;
  const ordenados = [...alertas].sort((a, b) => peso(b) - peso(a) || String(b.emitido_em).localeCompare(String(a.emitido_em)));
  if (!ordenados.length) {
    caixa.innerHTML = html`<section class="cartao al-sem-alertas">${estadoVazio({
      icone: 'check-circle', titulo: 'Sem avisos à população em vigor',
      texto: 'Situação de normalidade. Quando o SMPC emitir um aviso, aparece aqui e numa faixa no topo da consola.',
    })}</section>`;
    return;
  }
  caixa.innerHTML = html`
    <p class="eq-legenda-titulo mb-0">${ordenados.length === 1 ? '1 aviso em vigor' : `${ordenados.length} avisos em vigor`}</p>
    ${ordenados.map((a) => htmlCartao(a))}`;
}

// =====================================================================================
// Histórico
// =====================================================================================

function desenharHistorico(alertas, erro) {
  const caixa = raiz.querySelector('.al-historico-tabela');
  if (alertas === null) {
    caixa.innerHTML = estadoVazio({
      icone: erro?.estado === 0 ? 'wifi-off' : 'historico', compacto: true, titulo: 'Histórico indisponível',
      texto: erro?.estado === 0 ? 'Sem ligação ao servidor.' : 'Não foi possível obter os avisos terminados.',
    });
    return;
  }
  const ordenados = [...alertas].sort((a, b) => String(b.emitido_em || b.criado_em).localeCompare(String(a.emitido_em || a.criado_em)));
  caixa.replaceChildren(tabela({
    linhas: ordenados,
    colunas: [
      { titulo: 'Código', largura: '118px', render: (a) => html`<span class="numero-oc">${a.codigo || '—'}</span>` },
      { titulo: 'Nível', largura: '110px', render: (a) => chipNivel(a.nivel, { pequeno: true }) },
      {
        titulo: 'Aviso', render: (a) => html`<div class="celula-principal"><span class="celula-titulo">${a.titulo}</span>
          <span class="celula-sub">${rotuloRisco(a.tipo_risco)} · ${item('tipos_aviso', a.tipo_aviso)?.rotulo || ''}</span></div>`,
      },
      { titulo: 'Freguesias', classe: 'ocultar-md', render: (a) => html`<span class="texto-pequeno">${(a.freguesias || []).map(nomeCurtoFreguesia).join(', ') || '—'}</span>` },
      { titulo: 'Emitido', largura: '150px', render: (a) => html`<div class="celula-principal"><span>${formatarDataHora(a.emitido_em)}</span><span class="celula-sub">${a.emitido_por_cargo || a.emitido_por_nome || ''}</span></div>` },
      { titulo: 'Terminado', largura: '130px', render: (a) => html`<span class="texto-suave">${a.terminado_em ? formatarDataHora(a.terminado_em) : '—'}</span>` },
    ],
    aoClicar: (a) => modal({
      titulo: `${a.codigo || 'Aviso'} — ${a.titulo}`, icone: 'megafone', largura: 'grande',
      conteudo: htmlCartao(a, { historico: true }), botoes: [{ texto: 'Fechar', tipo: 'secundario', valor: null }],
    }),
    vazio: { icone: 'historico', titulo: 'Ainda não há avisos terminados', texto: 'Os avisos terminados pelo SMPC ficam registados aqui.' },
  }));
}

// =====================================================================================
// Lateral: legenda e decisões recentes
// =====================================================================================

function htmlLegenda() {
  const niveis = lista('niveis_alerta');
  const tipos = lista('tipos_aviso');
  return html`
    <div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('info', 18)}Como ler os avisos</h3></div>
    <p class="eq-legenda-titulo">Níveis de aviso</p>
    ${niveis.map((n) => html`<div class="al-legenda-nivel" style="--nivel-cor:${n.cor}">
      <span class="al-amostra" aria-hidden="true"></span>
      <div><strong>${n.rotulo}</strong><span>${n.descricao || ''}</span></div>
    </div>`)}
    <p class="eq-legenda-titulo mt-4">Tipos de aviso</p>
    ${tipos.map((t) => html`<div class="al-tipo-aviso">
      <strong>${icone(t.chave === 'acao' ? 'sirene' : 'megafone', 15)}${t.rotulo}</strong>
      <p>${t.descricao || ''}</p>
    </div>`)}
    <p class="al-nota-legal">Avisos à população: Decreto-Lei n.º 2/2019, art. 2.º. As cores dos níveis são uma convenção desta consola.</p>`;
}

function desenharEventos(eventos) {
  const caixa = raiz.querySelector('.al-eventos');
  if (!Array.isArray(eventos)) { caixa.classList.add('oculto'); return; }
  caixa.classList.remove('oculto');
  const ultimos = eventos.slice(0, 5);
  caixa.innerHTML = html`
    <div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('historico', 18)}Decisões recentes</h3></div>
    ${ultimos.length ? linhaTempo(ultimos.map((ev) => ({
      icone: /ativar|declarar|convocar/.test(ev.tipo) ? 'sirene' : /desativar|terminar/.test(ev.tipo) ? 'check' : 'escudo',
      cor: /desativar|terminar/.test(ev.tipo) ? '#16a34a' : '#e8590c',
      titulo: rotulo('tipos_evento_pc', ev.tipo) + (ev.tipo === 'alterar_epm' && ev.valor != null ? ` → EPM ${ev.valor}` : ''),
      meta: [ev.por_cargo, ev.por_nome].filter(Boolean).join(' · '),
      texto: ev.mensagem || '',
      quando: ev.criado_em,
    }))) : estadoVazio({ icone: 'escudo', compacto: true, titulo: 'Sem decisões registadas' })}`;
}
