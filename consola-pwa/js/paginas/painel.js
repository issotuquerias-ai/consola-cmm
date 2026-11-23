// =====================================================================================
// paginas/painel.js — página inicial depois do login (#/painel)
// -------------------------------------------------------------------------------------
// Mostra um resumo adaptado ao perfil (spec 03 §5 "Painel"):
//  • indicadores (KPI) — caixa de entrada, por triar, tarefas, urgentes, equipa, obras, alertas;
//  • "Ocorrências recentes"; registo de entrada/saída; "Equipa hoje" (chefias);
//  • situação de Proteção Civil; resumo municipal (Presidente/Vereador).
// Dados: GET /api/painel e GET /api/assiduidade/eu. Se o servidor ainda não tiver estas rotas
// (404), os indicadores aparecem com "—" e a página continua utilizável.
// Extensões desligadas neste servidor (CMM_MODULOS): sem os indicadores e os cartões delas
// (assiduidade → «O meu dia», «Equipa hoje», presenças; obras; Proteção Civil → avisos e situação).
// Sem nenhum cartão na coluna lateral, a coluna principal ocupa a largura toda.
// =====================================================================================
import { api } from '../api.js';
import { obterUtilizador } from '../sessao.js';
import { rotulo, cor, item, moduloAtivo } from '../constantes.js';
import {
  html, icone, cartaoKpi, tabela, chipEstado, chipPrioridade, chipNivel, tempoRelativo, formatarDataLonga,
  formatarHora, estadoVazio, esqueleto, toast, aoAtualizar, sigla, pluralizar,
} from '../ui.js';
import { minutosEntre, duracao } from './equipa-comum.js';
import { atualizarContadores } from '../layout.js';

let raiz = null;
let dados = null;            // resposta de /api/painel (ou null)
let erroPainel = null;
let assiduidade = null;      // resposta de /api/assiduidade/eu (ou null)
let erroAssiduidade = null;

function saudacao() {
  const h = new Date().getHours();
  if (h < 12) return 'Bom dia';
  if (h < 20) return 'Boa tarde';
  return 'Boa noite';
}

export async function render(contentor) {
  raiz = contentor;
  const u = obterUtilizador() || {};
  const p = u.permissoes || {};
  const primeiroNome = String(u.nome || '').split(' ')[0];
  // Cartões das extensões: só com o módulo ligado neste servidor
  const comAssiduidade = moduloAtivo('assiduidade');
  const comPc = moduloAtivo('protecao_civil');

  contentor.innerHTML = html`
    <div class="painel">
      <div class="cabecalho-pagina">
        <div>
          <h2 class="titulo-pagina">${saudacao()}, ${primeiroNome}</h2>
          <p class="texto-suave painel-data">${formatarDataLonga(new Date())} · ${u.perfil_rotulo || ''}${u.unidade ? html` · ${u.unidade.sigla}` : ''}</p>
        </div>
        <div class="cabecalho-pagina-acoes">
          ${p.criar_ocorrencias ? html`<a class="btn btn-primario" href="#/ocorrencias/nova">${icone('plus', 16)}${p.receber_queixas ? 'Registar queixa' : 'Nova ocorrência'}</a>` : ''}
          <a class="btn btn-secundario" href="#/ocorrencias">${icone('caixa', 16)}Ver ocorrências</a>
        </div>
      </div>
      <div class="painel-faixa-pc"></div>
      <section class="cartao painel-fluxo" aria-labelledby="painel-fluxo-titulo">
        <div class="cartao-cabecalho">
          <div><h3 class="cartao-titulo" id="painel-fluxo-titulo">${icone('percurso', 18)}Fluxo das ocorrências</h3>
            <p class="cartao-subtitulo">O que está à sua espera e em que fase estão as ocorrências que acompanha.</p></div>
          <a class="link-acao" href="#/ocorrencias?vista=todas">Ver todas ${icone('seta-direita', 14)}</a>
        </div>
        <div class="fluxo">
          <div class="kpis fluxo-espera">${esqueleto(2)}</div>
          <div class="fluxo-estados">${esqueleto(2)}</div>
        </div>
      </section>
      <div class="kpis painel-kpis"></div>
      <div class="painel-aviso"></div>
      <div class="grelha-principal${comAssiduidade || comPc ? '' : ' sem-lateral'}">
        <div class="coluna-principal">
          <section class="cartao">
            <div class="cartao-cabecalho">
              <div><h3 class="cartao-titulo">${icone('caixa', 18)}Ocorrências recentes</h3>
                <p class="cartao-subtitulo">As últimas ocorrências em que interveio ou que a sua unidade acompanha.</p></div>
              <a class="link-acao" href="#/ocorrencias">Ver todas ${icone('seta-direita', 14)}</a>
            </div>
            <div class="painel-recentes cartao-tabela">${esqueleto(5)}</div>
          </section>
          <section class="cartao painel-global oculto"></section>
        </div>
        ${comAssiduidade || comPc ? html`<aside class="coluna-lateral">
          ${comAssiduidade ? html`<section class="cartao painel-ponto">${esqueleto(3)}</section>
          <section class="cartao painel-equipa oculto"></section>` : ''}
          ${comPc ? html`<section class="cartao painel-pc">${esqueleto(3)}</section>` : ''}
        </aside>` : ''}
      </div>
    </div>`;

  await carregar();
  // Atualiza sozinho quando o servidor avisa que algo mudou
  aoAtualizar(['ocorrencia', 'assiduidade', 'obra', 'alerta', 'pc'], () => carregar());
}

export function destruir() {
  raiz = null;
}

async function carregar() {
  const [rp, ra] = await Promise.allSettled([api('/painel'), moduloAtivo('assiduidade') ? api('/assiduidade/eu') : null]);
  if (!raiz) return;                                   // o utilizador já saiu da página
  dados = rp.status === 'fulfilled' ? rp.value : null;
  erroPainel = rp.status === 'rejected' ? rp.reason : null;
  assiduidade = ra.status === 'fulfilled' ? ra.value : null;
  erroAssiduidade = ra.status === 'rejected' ? ra.reason : null;
  desenhar();
}

function desenhar() {
  const u = obterUtilizador() || {};
  desenharKpis(u);
  desenharFluxo(u);
  desenharAviso();
  desenharRecentes();
  desenharPonto();
  desenharEquipa(u);
  desenharPc();
  desenharGlobal(u);
}

// ---------- Indicadores ----------
function desenharKpis(u) {
  const p = u.permissoes || {};
  const o = dados?.ocorrencias || {};
  const eq = dados?.equipa || null;
  const ob = dados?.obras || null;
  const alertas = dados?.alertas_ativos;
  // «À sua espera» (ocorrências) vai para o cartão «Fluxo das ocorrências»; o resto fica na grelha de indicadores
  const espera = [];
  const tiles = [];

  if (p.receber_queixas) espera.push({ icone: 'caixa', rotulo: 'Por triar', valor: o.triagem, cor: '#475569', href: '#/ocorrencias?vista=triagem', detalhe: 'Queixas a encaminhar' });
  if (p.chefiar) espera.push({ icone: 'caixa', rotulo: 'Caixa de entrada', valor: o.caixa, cor: '#0e4f86', href: '#/ocorrencias?vista=caixa', detalhe: 'Nas unidades que chefia' });
  if (u.nivel === 3 || Number(o.minhas_tarefas) > 0) espera.push({ icone: 'prancheta', rotulo: 'As minhas tarefas', valor: o.minhas_tarefas, cor: '#7c3aed', href: '#/ocorrencias?vista=tarefas', detalhe: 'Equipas em que está' });
  if (p.chefiar || p.receber_queixas || p.visao_global) espera.push({ icone: 'raio', rotulo: 'Urgentes abertas', valor: o.urgentes_abertas, cor: '#dc2626', href: '#/ocorrencias?prioridade=urgente', destaque: true });
  if (p.chefiar && moduloAtivo('assiduidade')) {
    tiles.push({ icone: 'user-check', rotulo: 'Presentes hoje', valor: eq?.presentes, cor: '#16a34a', href: '#/equipa?filtro=presentes', detalhe: eq ? `de ${eq.total} na equipa` : '' });
    tiles.push({ icone: 'navegacao', rotulo: 'No terreno', valor: eq?.no_terreno, cor: '#0e7490', href: '#/equipa?filtro=no_terreno' });
    tiles.push({ icone: 'user-x', rotulo: 'Faltas injustificadas', valor: eq?.faltas_injustificadas, cor: '#dc2626', href: '#/equipa?filtro=faltas', destaque: true });
  }
  if (p.ver_obras && moduloAtivo('obras')) {
    tiles.push({ icone: 'capacete', rotulo: 'Obras em execução', valor: ob?.em_curso, cor: '#ea580c', href: '#/obras?grupo=em_curso', detalhe: ob?.atrasadas ? pluralizar(ob.atrasadas, 'atrasada', 'atrasadas') : '' });
    tiles.push({ icone: 'prancheta-check', rotulo: 'A aguardar vistoria', valor: ob?.aguarda_vistoria, cor: '#7c3aed', href: '#/obras?grupo=vistoria' });
  }
  if (p.visao_global && dados?.global) {
    espera.push({ icone: 'globo', rotulo: 'Abertas no concelho', valor: dados.global.total_abertas, cor: '#0f8b8d', href: '#/visao-municipal' });
  }
  if (moduloAtivo('protecao_civil')) {
    tiles.push({ icone: 'megafone', rotulo: 'Avisos em vigor', valor: Array.isArray(alertas) ? alertas.length : null, cor: '#e8590c', href: '#/alertas', destaque: true, detalhe: 'Proteção Civil' });
  }

  raiz.querySelector('.fluxo-espera').innerHTML = html`${espera.map((t) => cartaoKpi(t))}`;
  raiz.querySelector('.painel-kpis').innerHTML = html`${tiles.map((t) => cartaoKpi(t))}`;
}

// ---------- Fluxo das ocorrências: abertas por estado (dados.ocorrencias.por_estado) ----------
const ESTADOS_FLUXO = ['registada', 'encaminhada', 'atribuida', 'em_curso', 'em_espera', 'resolvida'];

function dicaEstado(estado, p) {
  switch (estado) {
    case 'registada': return p.receber_queixas ? 'Por encaminhar' : 'Na triagem';
    case 'encaminhada': return p.chefiar ? 'Decidir quem vai' : 'Na unidade responsável';
    case 'atribuida': return 'Equipa a caminho';
    case 'em_curso': return 'Trabalho no local';
    case 'em_espera': return 'Com previsão';
    case 'resolvida': return p.chefiar ? 'Por encerrar' : 'Aguarda encerramento';
    default: return '';
  }
}

// Estados em que a decisão é de quem está a ver o painel
const pedeAcao = (estado, p) => (estado === 'registada' && p.receber_queixas) || (p.chefiar && ['encaminhada', 'resolvida'].includes(estado));

function desenharFluxo(u) {
  const p = u.permissoes || {};
  const caixa = raiz.querySelector('.fluxo-estados');
  const porEstado = dados?.ocorrencias?.por_estado;
  if (!porEstado) {
    caixa.innerHTML = estadoVazio({ icone: 'percurso', compacto: true, titulo: 'Sem dados de momento', texto: 'Abra a lista de ocorrências para ver o detalhe.' });
    return;
  }
  const n = (e) => Number(porEstado[e]) || 0;
  const ligacao = (e) => `#/ocorrencias?vista=todas&estado=${e}`;
  caixa.innerHTML = html`
    <ol class="fluxo-lista" aria-label="Ocorrências abertas por estado">${ESTADOS_FLUXO.map((e) => html`
      <li class="fluxo-passo${pedeAcao(e, p) ? ' pede-acao' : ''}${n(e) ? '' : ' vazio'}" style="--estado-cor:${cor('estados_ocorrencia', e)}">
        <a class="fluxo-ligacao" href="${ligacao(e)}" title="${item('estados_ocorrencia', e)?.descricao || ''}">
          <span class="fluxo-valor">${n(e)}</span>
          <span class="fluxo-rotulo">${rotulo('estados_ocorrencia', e)}</span>
          <span class="fluxo-dica">${dicaEstado(e, p)}</span>
        </a>
      </li>`)}
    </ol>
    <p class="fluxo-fechadas">Fechadas:
      <a href="${ligacao('encerrada')}">${pluralizar(n('encerrada'), 'encerrada', 'encerradas')}</a> ·
      <a href="${ligacao('arquivada')}">${pluralizar(n('arquivada'), 'arquivada', 'arquivadas')}</a></p>`;
}

function desenharAviso() {
  const caixa = raiz.querySelector('.painel-aviso');
  if (!erroPainel) { caixa.innerHTML = ''; return; }
  const texto = erroPainel.estado === 0
    ? 'Sem ligação ao servidor. Os indicadores serão atualizados quando a ligação voltar.'
    : 'Não foi possível obter os indicadores. Tente novamente dentro de momentos.';
  caixa.innerHTML = html`<div class="banner banner-info">${icone('info', 18)}<span>${texto}</span></div>`;
}

// ---------- Ocorrências recentes ----------
function desenharRecentes() {
  const caixa = raiz.querySelector('.painel-recentes');
  const recentes = dados?.recentes || [];
  if (!dados) {
    caixa.innerHTML = estadoVazio({ icone: 'caixa', titulo: 'Sem dados de momento', texto: 'Abra a lista de ocorrências para ver o detalhe.', compacto: true });
    return;
  }
  caixa.replaceChildren(tabela({
    linhas: recentes,
    colunas: [
      { titulo: 'N.º', largura: '120px', render: (o) => html`<span class="numero-oc">${o.numero}</span>` },
      { titulo: 'Assunto', render: (o) => html`<div class="celula-principal"><span class="celula-titulo">${o.assunto}</span>
          <span class="celula-sub">${o.categoria_nome || rotulo('tipos_ocorrencia', o.tipo)}${o.morada ? html` · ${o.morada}` : ''}</span></div>` },
      { titulo: 'Unidade', largura: '90px', classe: 'ocultar-md', render: (o) => html`<span class="sigla-texto">${o.unidade_atual_sigla || '—'}</span>` },
      { titulo: 'Estado', largura: '140px', render: (o) => chipEstado('estados_ocorrencia', o.estado) },
      { titulo: 'Prioridade', largura: '110px', render: (o) => chipPrioridade(o.prioridade) },
      { titulo: 'Atualizada', largura: '110px', classe: 'texto-suave ocultar-md', render: (o) => html`<span title="${o.atualizada_em}">${tempoRelativo(o.atualizada_em)}</span>` },
    ],
    aoClicar: (o) => { location.hash = `#/ocorrencias/${o.id}`; },
    classeLinha: (o) => `estado-${o.estado}`,          // cor do estado na linha (Direção B)
    vazio: { icone: 'caixa', titulo: 'Sem ocorrências recentes', texto: 'Quando houver movimento na sua unidade aparece aqui.' },
  }));
}

// ---------- Registo de assiduidade (entrada / saída) ----------
function desenharPonto() {
  const caixa = raiz.querySelector('.painel-ponto');
  if (!caixa) return;                                  // assiduidade desligada
  const cabecalho = html`<div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('clock', 18)}O meu dia</h3>
    <a class="link-acao" href="#/assiduidade">Histórico ${icone('seta-direita', 14)}</a></div>`;
  if (!assiduidade) {
    caixa.innerHTML = html`${cabecalho}${estadoVazio({
      icone: erroAssiduidade?.estado === 0 ? 'wifi-off' : 'calendario', compacto: true,
      titulo: 'Registo de assiduidade indisponível', texto: 'Tente novamente dentro de momentos.',
    })}`;
    return;
  }
  const r = assiduidade.hoje;
  const estado = r?.estado || null;
  const podeEntrada = !r || (!r.hora_entrada && ['presente', 'servico_externo', 'teletrabalho', 'piquete', 'formacao'].includes(estado || 'presente'));
  const podeSaida = r && r.hora_entrada && !r.hora_saida;
  caixa.innerHTML = html`${cabecalho}
    <div class="ponto">
      <div class="ponto-estado">${estado ? chipEstado('estados_assiduidade', estado) : html`<span class="chip" style="--chip-cor:#94a3b8"><span class="chip-ponto"></span>Sem registo</span>`}</div>
      <div class="ponto-horas">
        <div><span class="ponto-rotulo">Entrada</span><span class="ponto-hora">${r?.hora_entrada ? formatarHora(r.hora_entrada) : '—'}</span></div>
        <div><span class="ponto-rotulo">Saída</span><span class="ponto-hora">${r?.hora_saida ? formatarHora(r.hora_saida) : '—'}</span></div>
      </div>
      ${podeEntrada ? html`<button type="button" class="btn btn-sucesso largura-total" data-ponto="entrada">${icone('entrar', 16)}Registar entrada</button>`
        : podeSaida ? html`<button type="button" class="btn btn-secundario largura-total" data-ponto="saida">${icone('sair', 16)}Registar saída</button>`
          : html`<p class="texto-suave texto-pequeno ponto-nota">${r?.hora_saida ? textoDiaRegistado(r) : 'Sem registo de ponto necessário hoje.'}</p>`}
    </div>`;
  caixa.querySelector('[data-ponto]')?.addEventListener('click', async (ev) => {
    const botao = ev.currentTarget;
    const tipo = botao.dataset.ponto;
    botao.disabled = true;
    botao.classList.add('a-carregar');
    try {
      await api(`/assiduidade/${tipo}`, { metodo: 'POST' });
      toast({ tipo: 'sucesso', mensagem: tipo === 'entrada' ? `Entrada registada às ${formatarHora(new Date())}.` : `Saída registada às ${formatarHora(new Date())}.` });
      await carregar();
      atualizarContadores();
    } catch (e) {
      toast({ tipo: 'erro', titulo: 'Não foi possível registar', mensagem: e.mensagem || e.message });
      botao.disabled = false;
      botao.classList.remove('a-carregar');
    }
  });
}

// 'Dia de trabalho registado (8 h 10 min).'
function textoDiaRegistado(r) {
  const minutos = minutosEntre(formatarHora(r.hora_entrada), formatarHora(r.hora_saida));
  return minutos != null ? `Dia de trabalho registado (${duracao(minutos)}).` : `Saída registada às ${formatarHora(r.hora_saida)}.`;
}

// ---------- Equipa hoje (chefias) ----------
function desenharEquipa(u) {
  const caixa = raiz.querySelector('.painel-equipa');
  if (!caixa) return;                                  // assiduidade desligada
  if (!u.permissoes?.chefiar) { caixa.classList.add('oculto'); return; }
  caixa.classList.remove('oculto');
  const eq = dados?.equipa;
  const cabecalho = html`<div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('users', 18)}Equipa hoje</h3>
    <a class="link-acao" href="#/equipa">Ver equipa ${icone('seta-direita', 14)}</a></div>`;
  if (!eq) {
    caixa.innerHTML = html`${cabecalho}${estadoVazio({ icone: 'users', compacto: true, titulo: 'Resumo indisponível', texto: 'Abra a página da equipa para ver o detalhe.' })}`;
    return;
  }
  const total = Number(eq.total) || 0;
  const segmentos = [
    { rotulo: 'Ao serviço', valor: Math.max(0, (Number(eq.presentes) || 0) - (Number(eq.no_terreno) || 0)), cor: '#16a34a' },
    { rotulo: 'No terreno', valor: Number(eq.no_terreno) || 0, cor: '#0e7490' },
    { rotulo: 'Ausentes / folga', valor: Number(eq.ausentes) || 0, cor: '#2563eb' },
    { rotulo: 'Faltas injustificadas', valor: Number(eq.faltas_injustificadas) || 0, cor: '#dc2626' },
    { rotulo: 'Sem registo', valor: Number(eq.sem_registo) || 0, cor: '#94a3b8' },
  ];
  caixa.innerHTML = html`${cabecalho}
    <div class="resumo-equipa">
      <div class="barra-segmentada" role="img" aria-label="Distribuição da equipa hoje">
        ${segmentos.filter((s) => s.valor > 0).map((s) => html`<span style="flex:${s.valor};background:${s.cor}" title="${s.rotulo}: ${s.valor}"></span>`)}
      </div>
      <ul class="lista-legenda">
        ${segmentos.map((s) => html`<li><span class="legenda-ponto" style="background:${s.cor}"></span><span>${s.rotulo}</span><strong>${s.valor}</strong></li>`)}
      </ul>
      <p class="texto-suave texto-pequeno">${pluralizar(total, 'pessoa', 'pessoas')} nas unidades que chefia${Number(eq.justificacoes_pendentes) ? html` · <a href="#/equipa?filtro=pendentes">${pluralizar(Number(eq.justificacoes_pendentes), 'justificação', 'justificações')} por analisar</a>` : ''}</p>
    </div>`;
}

// ---------- Proteção Civil ----------
function desenharPc() {
  const caixa = raiz.querySelector('.painel-pc');
  if (!caixa) return;                                  // Proteção Civil desligada
  const s = dados?.situacao_pc;
  const alertas = dados?.alertas_ativos || [];
  const cabecalho = html`<div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('escudo-alerta', 18)}Proteção Civil</h3>
    <a class="link-acao" href="#/alertas">Alertas ${icone('seta-direita', 14)}</a></div>`;
  if (!dados) {
    caixa.innerHTML = html`${cabecalho}${estadoVazio({ icone: 'escudo', compacto: true, titulo: 'Situação indisponível' })}`;
    raiz.querySelector('.painel-faixa-pc').innerHTML = '';
    return;
  }
  const epm = Number(s?.epm) || 0;
  const epmInfo = item('niveis_epm', String(epm));
  caixa.innerHTML = html`${cabecalho}
    <ul class="lista-estado">
      <li><span>Situação municipal</span>${s?.situacao_alerta
        ? html`<span class="chip solido" style="--chip-cor:#e8590c;--chip-texto:#fff">Situação de alerta</span>`
        : html`<span class="chip" style="--chip-cor:#16a34a"><span class="chip-ponto"></span>Normalidade</span>`}</li>
      <li><span>PMEPC</span>${s?.pmepc_ativo
        ? html`<span class="chip" style="--chip-cor:#dc2626"><span class="chip-ponto"></span>Ativado</span>`
        : html`<span class="chip" style="--chip-cor:#64748b"><span class="chip-ponto"></span>Não ativado</span>`}</li>
      <li><span title="Estado de Prontidão Municipal">Prontidão</span><span class="chip" style="--chip-cor:${epmInfo?.cor || (epm ? '#ea580c' : '#64748b')}"><span class="chip-ponto"></span>EPM ${epm}${epmInfo?.rotulo ? html` · ${epmInfo.rotulo}` : ''}</span></li>
    </ul>
    ${alertas.length ? html`<div class="painel-alertas">${alertas.slice(0, 3).map((a) => html`
      <a class="alerta-mini" href="#/alertas" style="--nivel-cor:${cor('niveis_alerta', a.nivel)}">
        ${chipNivel(a.nivel, { pequeno: true })}<span class="alerta-mini-titulo">${a.titulo}</span>
      </a>`)}</div>` : html`<p class="texto-suave texto-pequeno">Sem avisos à população em vigor.</p>`}
    <p class="tag-exercicio-linha">EXERCÍCIO — dados simulados</p>`;

  // Faixa no topo quando há situação de alerta / PMEPC ativado
  const faixa = raiz.querySelector('.painel-faixa-pc');
  faixa.innerHTML = s?.situacao_alerta || s?.pmepc_ativo
    ? html`<div class="banner banner-pc">${icone('sirene', 18)}<span><strong>${s.situacao_alerta ? 'Situação de alerta municipal declarada' : 'PMEPC ativado'}</strong> · ${s.pmepc_ativo && s.situacao_alerta ? 'PMEPC ativado · ' : ''}EXERCÍCIO</span>
        <a class="faixa-link" href="#/alertas">Ver avisos ${icone('seta-direita', 14)}</a></div>`
    : '';
}

// ---------- Resumo municipal (Presidente / Vereador) ----------
function desenharGlobal(u) {
  const caixa = raiz.querySelector('.painel-global');
  const g = dados?.global;
  if (!u.permissoes?.visao_global || !g) { caixa.classList.add('oculto'); return; }
  caixa.classList.remove('oculto');
  const unidades = [...(g.por_unidade || [])].sort((a, b) => (b.abertas || 0) - (a.abertas || 0)).slice(0, 8);
  const maximo = Math.max(1, ...unidades.map((x) => x.abertas || 0));
  caixa.innerHTML = html`
    <div class="cartao-cabecalho">
      <div><h3 class="cartao-titulo">${icone('globo', 18)}Visão municipal</h3>
        <p class="cartao-subtitulo">${g.total_abertas ?? '—'} ocorrências abertas${moduloAtivo('assiduidade') ? ` · ${g.presentes_hoje ?? '—'} trabalhadores presentes hoje` : ''}</p></div>
      <a class="link-acao" href="#/visao-municipal">Abrir ${icone('seta-direita', 14)}</a>
    </div>
    ${unidades.length ? html`<ul class="barras-horizontais">${unidades.map((x) => html`
      <li title="${x.nome}">
        <span class="bh-rotulo">${sigla(x.sigla, '#0e4f86')}</span>
        <span class="bh-pista"><span class="bh-barra" style="width:${Math.round(((x.abertas || 0) / maximo) * 100)}%"></span></span>
        <span class="bh-valor">${x.abertas || 0}${x.urgentes ? html` <span class="bh-urgentes">${x.urgentes} urg.</span>` : ''}</span>
      </li>`)}</ul>` : estadoVazio({ icone: 'grafico', compacto: true, titulo: 'Sem ocorrências abertas' })}`;
}

