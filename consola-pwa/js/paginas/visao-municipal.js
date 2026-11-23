// =====================================================================================
// paginas/visao-municipal.js — Visão municipal (#/visao-municipal) — Presidente e Vereador
// (permissão "visao_global": leitura de todo o município)
// -------------------------------------------------------------------------------------
// • Indicadores: ocorrências abertas, urgentes, por triar, em espera, presentes hoje, obras, alertas;
// • Ocorrências abertas por unidade orgânica de topo, com barras horizontais (urgentes a vermelho);
// • Lista das ocorrências urgentes ainda em aberto (clique → detalhe);
// • Distribuição por estado, presenças do dia, resumo das obras e da Proteção Civil.
// Dados: GET /api/painel (bloco "global") · GET /api/ocorrencias?vista=todas&prioridade=urgente · GET /api/unidades
// As ligações para a lista de ocorrências levam estado=abertas (os números são de ocorrências abertas).
// Extensões desligadas neste servidor (CMM_MODULOS): sem os indicadores e os cartões das presenças
// (assiduidade), das obras e da Proteção Civil; sem nenhum, a coluna principal ocupa a largura toda.
// =====================================================================================
import { api } from '../api.js';
import { temPermissao } from '../sessao.js';
import { item, lista, cor, moduloAtivo } from '../constantes.js';
import {
  html, icone, cartaoKpi, tabela, chip, chipEstado, chipNivel, sigla, erroCarregamento, esqueleto, estadoVazio,
  aoAtualizar, tempoRelativo, formatarHora, formatarNumero, pluralizar,
} from '../ui.js';
import { recarregar } from '../router.js';
import { garantirEstilos } from './equipa-comum.js';

const ESTADOS_ABERTOS = ['registada', 'encaminhada', 'atribuida', 'em_curso', 'em_espera', 'resolvida'];

let raiz = null;
let pedido = 0;

export async function render(contentor) {
  raiz = contentor;
  await garantirEstilos();
  if (raiz !== contentor) return;
  // Cartões laterais das extensões ligadas neste servidor
  const laterais = [
    moduloAtivo('assiduidade') ? 'vm-presencas' : null,
    moduloAtivo('obras') ? 'vm-obras-cartao' : null,
    moduloAtivo('protecao_civil') ? 'vm-pc' : null,
  ].filter(Boolean);

  contentor.innerHTML = html`
    <div class="cabecalho-pagina">
      <div>
        <h2 class="titulo-pagina">Visão municipal</h2>
        <p class="texto-suave vm-subtitulo">Resumo de todas as unidades orgânicas do Município.</p>
      </div>
      <div class="cabecalho-pagina-acoes">
        <button type="button" class="btn btn-fantasma btn-pequeno" data-recarregar title="Atualizar agora">${icone('atualizar', 15)}Atualizar</button>
        <a class="btn btn-secundario" href="#/ocorrencias?vista=todas&estado=abertas">${icone('caixa', 16)}Ocorrências abertas</a>
      </div>
    </div>
    <div class="kpis vm-kpis">${esqueleto(2)}</div>
    <div class="vm-conteudo">
      <div class="grelha-principal${laterais.length ? '' : ' sem-lateral'}">
        <div class="coluna-principal">
          <section class="cartao sem-padding vm-por-unidade">
            <div class="cartao-cabecalho"><div><h3 class="cartao-titulo">${icone('grafico', 18)}Ocorrências abertas por unidade orgânica</h3>
              <p class="cartao-subtitulo">Inclui as subunidades (ex.: UMAU conta na DPTU). Clique numa unidade para ver as ocorrências.</p></div></div>
            <div class="vm-unidades-caixa">${html`<div style="padding:0 20px 20px">${esqueleto(6)}</div>`}</div>
          </section>
          <section class="cartao vm-urgentes-cartao">
            <div class="cartao-cabecalho"><div><h3 class="cartao-titulo">${icone('raio', 18)}Urgentes em aberto</h3>
              <p class="cartao-subtitulo">Risco para pessoas ou bens — ordenadas pela última atualização.</p></div>
              <a class="link-acao" href="#/ocorrencias?vista=todas&estado=abertas&prioridade=urgente">Ver na lista ${icone('seta-direita', 14)}</a></div>
            <div class="cartao-tabela vm-urgentes-tabela">${esqueleto(4)}</div>
          </section>
          <section class="cartao vm-estados">${esqueleto(3)}</section>
        </div>
        ${laterais.length ? html`<aside class="coluna-lateral">
          ${laterais.map((classe) => html`<section class="cartao ${classe}">${esqueleto(3)}</section>`)}
        </aside>` : ''}
      </div>
    </div>`;

  contentor.addEventListener('click', (ev) => { if (ev.target.closest('[data-recarregar]')) carregar(); });
  await carregar();
  aoAtualizar(['ocorrencia', 'assiduidade', 'obra', 'alerta', 'pc'], () => carregar({ silencioso: true }), 800);
}

export function destruir() {
  raiz = null;
}

async function carregar({ silencioso = false } = {}) {
  const n = ++pedido;
  const [rp, ru, run] = await Promise.allSettled([
    api('/painel'),
    api(`/ocorrencias?vista=todas&prioridade=urgente&estado=${ESTADOS_ABERTOS.join(',')}`),
    api('/unidades'),
  ]);
  if (n !== pedido || !raiz) return;
  if (rp.status !== 'fulfilled' || !rp.value?.global) {
    if (silencioso) return;
    const erro = rp.status === 'rejected' ? rp.reason : { mensagem: 'O resumo municipal não está disponível para o seu perfil.' };
    erroCarregamento(raiz.querySelector('.vm-conteudo'), erro, () => recarregar());
    raiz.querySelector('.vm-kpis').innerHTML = '';
    return;
  }
  const painel = rp.value;
  const urgentes = ru.status === 'fulfilled' ? ru.value?.ocorrencias || [] : null;
  const unidades = run.status === 'fulfilled' ? run.value?.unidades || [] : [];
  raiz.querySelector('.vm-subtitulo').textContent = `Resumo de todas as unidades orgânicas do Município · atualizado às ${formatarHora(new Date())}`;
  desenharKpis(painel, urgentes);
  desenharUnidades(painel.global, unidades);
  desenharUrgentes(urgentes, ru.reason);
  desenharEstados(painel.ocorrencias?.por_estado || {});
  desenharPresencas(painel.global);
  desenharObras(painel.obras);
  desenharPc(painel);
}

// ---------- Indicadores ----------
function desenharKpis(p, urgentes) {
  const g = p.global || {};
  const o = p.ocorrencias || {};
  const pe = o.por_estado || {};
  const ob = p.obras;
  const nUrgentes = Array.isArray(urgentes) ? urgentes.length : o.urgentes_abertas;
  const tiles = [
    { icone: 'caixa', rotulo: 'Ocorrências abertas', valor: g.total_abertas, cor: '#0e4f86', href: '#/ocorrencias?vista=todas&estado=abertas', detalhe: 'em todo o município' },
    { icone: 'raio', rotulo: 'Urgentes abertas', valor: nUrgentes, cor: '#dc2626', destaque: true, href: '#/ocorrencias?vista=todas&estado=abertas&prioridade=urgente', detalhe: 'pessoas ou bens' },
    { icone: 'ampulheta', rotulo: 'Em espera', valor: pe.em_espera ?? 0, cor: '#b45309', href: '#/ocorrencias?vista=todas&estado=em_espera', detalhe: 'com previsão' },
  ];
  // extensões (só com o módulo ligado neste servidor)
  if (moduloAtivo('assiduidade')) tiles.push({ icone: 'user-check', rotulo: 'Presentes hoje', valor: g.presentes_hoje, cor: '#16a34a', detalhe: 'ao serviço' });
  if (moduloAtivo('obras')) tiles.push({ icone: 'capacete', rotulo: 'Obras em execução', valor: ob?.em_curso, cor: '#ea580c', detalhe: ob?.atrasadas ? pluralizar(ob.atrasadas, 'atrasada', 'atrasadas') : 'obras do concelho' });
  if (moduloAtivo('protecao_civil')) tiles.push({ icone: 'megafone', rotulo: 'Avisos em vigor', valor: (p.alertas_ativos || []).length, cor: '#e8590c', destaque: true, href: '#/alertas', detalhe: 'Proteção Civil' });
  raiz.querySelector('.vm-kpis').innerHTML = html`${tiles.map((t) => cartaoKpi(t))}`;
}

// ---------- Por unidade orgânica ----------
function desenharUnidades(g, unidades) {
  const caixa = raiz.querySelector('.vm-unidades-caixa');
  const corDe = new Map(unidades.map((u) => [Number(u.id), u.cor]));
  const linhas = [...(g.por_unidade || [])].sort((a, b) => (b.abertas || 0) - (a.abertas || 0) || (b.urgentes || 0) - (a.urgentes || 0));
  if (!linhas.length) {
    caixa.innerHTML = html`<div style="padding:0 20px 20px">${estadoVazio({ icone: 'grafico', compacto: true, titulo: 'Sem unidades' })}</div>`;
    return;
  }
  const maximo = Math.max(1, ...linhas.map((x) => x.abertas || 0));
  const total = Math.max(1, g.total_abertas || 0);
  caixa.innerHTML = html`<ul class="vm-unidades">
    <li class="vm-unidade cabecalho" aria-hidden="true"><span>Unidade</span><span><span class="legenda-ponto" style="background:var(--cor-primaria);display:inline-block;vertical-align:-1px"></span> Abertas
      &nbsp; <span class="legenda-ponto" style="background:var(--cor-perigo);display:inline-block;vertical-align:-1px"></span> Das quais urgentes</span><span class="vm-numero">Abertas</span><span class="vm-urgentes">Urgentes</span></li>
    ${linhas.map((x) => {
      const abertas = x.abertas || 0;
      const urg = Math.min(x.urgentes || 0, abertas);
      const pNormal = ((abertas - urg) / maximo) * 100;
      const pUrg = (urg / maximo) * 100;
      return html`<li><a class="vm-unidade${abertas ? '' : ' zero'}" href="#/ocorrencias?vista=todas&estado=abertas&unidade_id=${x.id}" title="${x.nome}: ${abertas} abertas (${Math.round((abertas / total) * 100)} % do total), ${urg} urgentes">
        <span class="vm-unidade-nome">${sigla(x.sigla, corDe.get(Number(x.id)) || '#0e4f86')}<span>${x.nome}</span></span>
        <span class="vm-pista" role="img" aria-label="${abertas} abertas, ${urg} urgentes">${abertas - urg > 0 ? html`<span class="vm-barra" style="width:${pNormal.toFixed(1)}%"></span>` : ''}${urg ? html`<span class="vm-barra-urgente" style="width:${pUrg.toFixed(1)}%"></span>` : ''}</span>
        <span class="vm-numero">${abertas}</span>
        <span class="vm-urgentes${urg ? '' : ' zero'}">${urg ? `${urg} urg.` : '—'}</span>
      </a></li>`;
    })}
  </ul>`;
}

// ---------- Urgentes em aberto ----------
function desenharUrgentes(urgentes, erro) {
  const caixa = raiz.querySelector('.vm-urgentes-tabela');
  if (urgentes === null) {
    caixa.innerHTML = html`<div style="padding:0 20px 16px">${estadoVazio({ icone: 'alerta-circulo', compacto: true, titulo: 'Lista indisponível', texto: erro?.mensagem || 'Tente atualizar.' })}</div>`;
    return;
  }
  const ordenadas = [...urgentes].sort((a, b) => String(b.atualizada_em).localeCompare(String(a.atualizada_em)));
  caixa.replaceChildren(tabela({
    linhas: ordenadas,
    compacta: true,
    colunas: [
      { titulo: 'N.º', largura: '128px', render: (o) => html`<span class="numero-oc">${o.numero}</span>` },
      { titulo: 'Assunto', render: (o) => html`<div class="celula-principal"><span class="celula-titulo">${o.assunto}</span><span class="celula-sub">${o.morada || o.categoria_nome || ''}</span></div>` },
      { titulo: 'Unidade', largura: '96px', render: (o) => html`<span class="sigla-texto">${o.unidade_atual_sigla || '—'}</span>` },
      { titulo: 'Estado', largura: '140px', render: (o) => chipEstado('estados_ocorrencia', o.estado) },
      { titulo: 'Atualizada', largura: '110px', classe: 'texto-suave', render: (o) => html`<span title="${o.atualizada_em}">${tempoRelativo(o.atualizada_em)}</span>` },
    ],
    aoClicar: (o) => { location.hash = `#/ocorrencias/${o.id}`; },
    vazio: { icone: 'check-circle', titulo: 'Sem ocorrências urgentes em aberto', texto: 'Nenhuma situação urgente por resolver neste momento.' },
  }));
}

// ---------- Distribuição por estado ----------
function desenharEstados(porEstado) {
  const caixa = raiz.querySelector('.vm-estados');
  const abertos = lista('estados_ocorrencia').filter((e) => ESTADOS_ABERTOS.includes(e.chave)).map((e) => ({ ...e, valor: Number(porEstado[e.chave]) || 0 }));
  const totalAbertos = abertos.reduce((s, e) => s + e.valor, 0);
  const fechadas = (Number(porEstado.encerrada) || 0) + (Number(porEstado.arquivada) || 0);
  caixa.innerHTML = html`
    <div class="cartao-cabecalho"><div><h3 class="cartao-titulo">${icone('atividade', 18)}Em que fase estão as ocorrências</h3>
      <p class="cartao-subtitulo">${formatarNumero(totalAbertos)} em aberto · ${formatarNumero(Number(porEstado.encerrada) || 0)} encerradas · ${formatarNumero(Number(porEstado.arquivada) || 0)} arquivadas (${formatarNumero(totalAbertos + fechadas)} no total)</p></div></div>
    ${totalAbertos ? html`<div class="barra-segmentada" role="img" aria-label="${abertos.map((e) => `${e.rotulo}: ${e.valor}`).join(', ')}">
      ${abertos.filter((e) => e.valor > 0).map((e) => html`<span style="flex:${e.valor};background:${e.cor}" title="${e.rotulo}: ${e.valor}"></span>`)}
    </div>` : ''}
    <ul class="lista-legenda">
      ${abertos.map((e) => html`<li><span class="legenda-ponto" style="background:${e.cor}"></span><a href="#/ocorrencias?vista=todas&estado=${e.chave}">${e.rotulo}</a><strong>${e.valor}</strong></li>`)}
    </ul>`;
}

// ---------- Lateral ----------
// (cada cartão só existe com a sua extensão ligada)
function desenharPresencas(g) {
  const caixa = raiz.querySelector('.vm-presencas');
  if (!caixa) return;
  caixa.innerHTML = html`
    <div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('user-check', 18)}Presenças hoje</h3></div>
    <div class="vm-grande"><strong>${g.presentes_hoje ?? '—'}</strong><span>trabalhadores ao serviço</span></div>
    <p class="texto-pequeno texto-suave mb-0">Em todo o município, incluindo serviço externo, teletrabalho, piquete e formação. O detalhe por pessoa é visto por cada chefia em «Equipa e assiduidade».</p>`;
}

function desenharObras(ob) {
  const caixa = raiz.querySelector('.vm-obras-cartao');
  if (!caixa) return;
  const link = temPermissao('ver_obras') ? html`<a class="link-acao" href="#/obras">Ver obras ${icone('seta-direita', 14)}</a>` : '';
  if (!ob) {
    caixa.innerHTML = html`<div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('capacete', 18)}Obras do concelho</h3></div>
      ${estadoVazio({ icone: 'capacete', compacto: true, titulo: 'Resumo indisponível' })}`;
    return;
  }
  caixa.innerHTML = html`
    <div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('capacete', 18)}Obras do concelho</h3>${link}</div>
    <div class="vm-obras">
      <div><strong>${ob.em_curso ?? 0}</strong><span>Em execução</span></div>
      <div><strong>${ob.aguarda_vistoria ?? 0}</strong><span>A aguardar vistoria</span></div>
      <div class="${ob.atrasadas ? 'atraso' : ''}"><strong>${ob.atrasadas ?? 0}</strong><span>Atrasadas</span></div>
      <div><strong>${ob.concluidas_ano ?? 0}</strong><span>Concluídas em ${new Date().getFullYear()}</span></div>
    </div>`;
}

function desenharPc(p) {
  const caixa = raiz.querySelector('.vm-pc');
  if (!caixa) return;
  const s = p.situacao_pc || {};
  const alertas = p.alertas_ativos || [];
  const epm = Number(s.epm) || 0;
  const epmInfo = item('niveis_epm', String(epm));
  const destino = temPermissao('protecao_civil') ? '#/protecao-civil' : '#/alertas';
  caixa.innerHTML = html`
    <div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('escudo-alerta', 18)}Proteção Civil</h3>
      <a class="link-acao" href="${destino}">${temPermissao('protecao_civil') ? 'Sala de Operações' : 'Alertas'} ${icone('seta-direita', 14)}</a></div>
    <ul class="lista-estado">
      <li><span>Situação municipal</span>${s.situacao_alerta ? chip('Situação de alerta', '#e8590c', { solido: true }) : chip('Normalidade', '#16a34a')}</li>
      <li><span>PMEPC</span>${s.pmepc_ativo ? chip('Ativado', '#dc2626') : chip('Não ativado', '#64748b')}</li>
      <li><span title="Estado de Prontidão Municipal">Prontidão</span>${chip(`EPM ${epm}${epmInfo?.rotulo ? ` · ${epmInfo.rotulo}` : ''}`, epmInfo?.cor || '#64748b')}</li>
    </ul>
    ${alertas.length ? html`<div class="painel-alertas">${alertas.slice(0, 3).map((a) => html`
      <a class="alerta-mini" href="#/alertas" style="--nivel-cor:${cor('niveis_alerta', a.nivel)}">${chipNivel(a.nivel, { pequeno: true })}<span class="alerta-mini-titulo">${a.titulo}</span></a>`)}</div>`
      : html`<p class="texto-suave texto-pequeno mb-0">Sem avisos à população em vigor.</p>`}
    <p class="tag-exercicio-linha">EXERCÍCIO — dados simulados</p>`;
}
