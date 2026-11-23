// =====================================================================================
// paginas/pc/registo.js — "Registo de eventos" e "Cargos e competências"
// -------------------------------------------------------------------------------------
// • Linha do tempo única que junta as decisões municipais (pc_eventos: quem, cargo, quando)
//   com a emissão e o fim dos avisos à população (tabela alertas).
// • Cargos reais da proteção civil municipal (GET /api/pc/cargos) com base legal,
//   competências e ocupantes (pessoas fictícias), a matriz "quem pode fazer o quê" e os
//   agentes de proteção civil / contactos (GET /api/pc/contactos — números fictícios exceto 112).
// =====================================================================================
import { html, icone, linhaTempo, tabela, avatar, estadoVazio, formatarDataHora } from '../../ui.js';
import { item } from '../../constantes.js';
import {
  utilizador, tagExercicio, corNivel, nomeNivel, textoFreguesias, rotuloRisco, MATRIZ_PC, PERFIS_PC, baseLegal,
} from './comum.js';
import { ICONE_EVENTO } from './decisoes.js';
import { verComunicado } from './avisos.js';

// ---------------------------------------------------------------------------------
// Registo de eventos
// ---------------------------------------------------------------------------------

/** Junta eventos e avisos numa lista ordenada (mais recentes primeiro) */
function itensRegisto(ctx) {
  const itens = [];
  const eventos = ctx.dados.eventos || ctx.dados.estado?.eventos || [];
  for (const ev of eventos) {
    const [ic, c] = ICONE_EVENTO[ev.tipo] || ['escudo-alerta', '#0e4f86'];
    let titulo = item('tipos_evento_pc', ev.tipo)?.rotulo || ev.tipo;
    let corItem = c;
    if (ev.tipo === 'alterar_epm' && ev.valor != null) {
      const n = item('niveis_epm', String(ev.valor));
      titulo = `Estado de Prontidão Municipal → nível ${ev.valor}${n ? ` · ${n.rotulo}` : ''}`;
      corItem = n?.cor || c;
    }
    itens.push({
      grupo: 'decisoes', quando: ev.criado_em, icone: ic, cor: corItem, titulo,
      meta: [ev.por_nome, ev.por_cargo].filter(Boolean).join(' · '),
      texto: ev.mensagem, base: baseLegal(ev.tipo),
    });
  }
  for (const a of ctx.dados.alertas || []) {
    const area = textoFreguesias(a.freguesias);
    if (a.estado === 'rascunho') {
      itens.push({
        grupo: 'avisos', quando: a.criado_em, icone: 'ampulheta', cor: '#64748b', alerta: a,
        titulo: `Aviso preparado para validação — ${a.codigo || ''} · ${nomeNivel(a.nivel)}`,
        meta: `Preparado por ${a.criado_por_nome || '—'}`, texto: `${a.titulo} · ${area}`,
      });
      continue;
    }
    if (a.emitido_em) {
      const validado = a.criado_por_nome && a.emitido_por_nome && a.criado_por_nome !== a.emitido_por_nome;
      itens.push({
        grupo: 'avisos', quando: a.emitido_em, icone: 'megafone', cor: corNivel(a.nivel), alerta: a,
        titulo: `Aviso ${nomeNivel(a.nivel)} emitido — ${a.codigo || ''}`,
        meta: validado
          ? `Preparado por ${a.criado_por_nome} · validado e emitido por ${a.emitido_por_nome}${a.emitido_por_cargo ? ` (${a.emitido_por_cargo})` : ''}`
          : [a.emitido_por_nome, a.emitido_por_cargo].filter(Boolean).join(' · '),
        texto: `${a.titulo} · ${rotuloRisco(a.tipo_risco)} · ${area}`,
      });
    }
    if (a.terminado_em) {
      itens.push({
        grupo: 'avisos', quando: a.terminado_em, icone: 'check-circle', cor: '#16a34a', alerta: a,
        titulo: `Fim de situação — ${a.codigo || ''}`,
        meta: `Terminado por ${a.terminado_por_nome || '—'}`, texto: `${a.titulo} · ${area}`,
      });
    }
  }
  return itens.sort((x, y) => String(y.quando).localeCompare(String(x.quando)));
}

export function desenharRegisto(caixa, ctx, filtro = 'todos') {
  const todos = itensRegisto(ctx);
  const contagem = { todos: todos.length, decisoes: todos.filter((i) => i.grupo === 'decisoes').length, avisos: todos.filter((i) => i.grupo === 'avisos').length };
  const itens = filtro === 'todos' ? todos : todos.filter((i) => i.grupo === filtro);
  caixa.innerHTML = html`
    <section class="cartao pc-registo">
      <div class="cartao-cabecalho">
        <div><h3 class="cartao-titulo">${icone('historico', 18)}Registo de eventos</h3>
          <p class="cartao-subtitulo">Decisões municipais e avisos à população: quem decidiu, com que cargo e quando.</p></div>
        ${tagExercicio()}
      </div>
      <div class="filtros-chips" role="group" aria-label="Filtrar o registo">
        ${[['todos', 'Todos'], ['decisoes', 'Decisões municipais'], ['avisos', 'Avisos à população']].map(([id, r]) => html`
          <button type="button" class="chip-filtro" data-filtro="${id}" aria-pressed="${String(id === filtro)}">${r}<span class="contagem">${contagem[id]}</span></button>`)}
      </div>
      <div class="pc-registo-linha">${itens.length ? linhaTempo(itens.slice(0, 80).map((i, indice) => ({
        icone: i.icone, cor: i.cor, titulo: i.titulo, meta: i.meta, texto: i.texto, quando: i.quando,
        extra: html`<div class="pc-lt-extra">${tagExercicio({ mini: true })}<span class="texto-fraco texto-pequeno">${formatarDataHora(i.quando)}</span>${i.base ? html`<span class="texto-fraco texto-pequeno">· ${i.base}</span>` : ''}${i.alerta ? html`<button type="button" class="link-botao" data-alerta-indice="${indice}">Ver comunicado</button>` : ''}</div>`,
      }))) : estadoVazio({ icone: 'historico', titulo: 'Sem registos', texto: 'As decisões e os avisos aparecem aqui assim que forem registados.', compacto: true })}</div>
    </section>`;
  caixa.querySelectorAll('[data-filtro]').forEach((b) => b.addEventListener('click', () => {
    ctx.filtroRegisto = b.dataset.filtro;
    desenharRegisto(caixa, ctx, b.dataset.filtro);
  }));
  caixa.querySelectorAll('[data-alerta-indice]').forEach((b) => b.addEventListener('click', () => {
    const i = itens[Number(b.dataset.alertaIndice)];
    if (i?.alerta) verComunicado(i.alerta, ctx);
  }));
}

// ---------------------------------------------------------------------------------
// Cargos e competências
// ---------------------------------------------------------------------------------

const ICONE_CARGO = { presidente: 'edificio', vereador: 'balanca', coordenador_pc: 'escudo-alerta', tecnico_pc: 'prancheta' };

export function desenharCargos(caixa, ctx) {
  const u = utilizador();
  const cargos = ctx.dados.cargos || [];
  const contactos = ctx.dados.contactos || [];
  const rotuloPerfil = (p) => item('perfis', p)?.rotulo_curto || item('perfis', p)?.rotulo || p;

  caixa.innerHTML = html`
    <div class="pc-cargos">${cargos.length ? cargos.map((c) => {
      const atual = c.perfil && c.perfil === u.perfil;
      const orgao = !c.perfil;
      return html`<article class="cartao pc-cargo${atual ? ' atual' : ''}${orgao ? ' orgao' : ''}">
        <div class="pc-cargo-topo">
          <span class="pc-cargo-icone">${icone(ICONE_CARGO[c.perfil] || (/CCOM/.test(c.titulo) ? 'mira' : 'users'), 20)}</span>
          <div class="pc-cargo-titulos">
            <h4 class="pc-cargo-titulo">${c.titulo}</h4>
            <p class="pc-cargo-base">${icone('balanca', 12)}${c.base_legal || '—'}</p>
          </div>
          ${atual ? html`<span class="chip solido pequeno pc-chip-atual" style="--chip-cor:#e8590c;--chip-texto:#fff">O seu cargo</span>` : orgao ? html`<span class="etiqueta">Órgão</span>` : ''}
        </div>
        ${c.competencias?.length ? html`<ul class="pc-cargo-competencias">${c.competencias.map((x) => html`<li>${icone('check', 14)}<span>${x}</span></li>`)}</ul>` : ''}
        ${c.composicao ? html`<div class="pc-cargo-composicao"><p class="pc-cargo-rotulo">Composição</p><p>${c.composicao}</p></div>` : ''}
        ${c.perfil ? html`<div class="pc-cargo-ocupantes">
          <p class="pc-cargo-rotulo">${(c.ocupantes || []).length > 1 ? 'Ocupantes' : 'Ocupante'} (pessoas fictícias)</p>
          ${(c.ocupantes || []).length ? (c.ocupantes || []).map((o) => html`<span class="pc-ocupante">${avatar(o.nome, { tamanho: 26 })}<span>${o.nome}</span>${o.id === u.id ? html`<span class="texto-suave">(eu)</span>` : ''}</span>`)
            : html`<span class="texto-suave texto-pequeno">Sem ocupante registado</span>`}
        </div>` : ''}
      </article>`;
    }) : estadoVazio({ icone: 'users', titulo: 'Cargos indisponíveis', compacto: true })}</div>

    <section class="cartao pc-matriz mt-4">
      <div class="cartao-cabecalho">
        <div><h3 class="cartao-titulo">${icone('balanca', 18)}Quem pode fazer o quê nesta consola</h3>
          <p class="cartao-subtitulo">Matriz de competências da simulação (cargos reais, pessoas fictícias). O servidor verifica sempre a permissão antes de registar uma decisão.</p></div>
        ${tagExercicio()}
      </div>
      <div class="tabela-contentor">
        <table class="tabela compacta pc-tabela-matriz">
          <thead><tr><th scope="col">Ato</th>${PERFIS_PC.map((p) => html`<th scope="col" class="alinhar-centro${p === u.perfil ? ' pc-coluna-atual' : ''}">${rotuloPerfil(p)}</th>`)}<th scope="col">Base legal</th></tr></thead>
          <tbody>${MATRIZ_PC.map((l) => html`<tr>
            <td class="negrito">${l.acao}</td>
            ${PERFIS_PC.map((p) => {
              const v = l.valores[p];
              return html`<td class="alinhar-centro${p === u.perfil ? ' pc-coluna-atual' : ''}">${v === true ? html`<span class="pc-sim" title="Sim">${icone('check', 16)}</span>`
                : v ? html`<span class="pc-condicional">${v}</span>` : html`<span class="pc-nao" title="Não">—</span>`}</td>`;
            })}
            <td class="texto-suave texto-pequeno">${l.evento ? baseLegal(l.evento) : l.base}</td>
          </tr>`)}</tbody>
        </table>
      </div>
    </section>

    <section class="cartao pc-contactos mt-4">
      <div class="cartao-cabecalho">
        <div><h3 class="cartao-titulo">${icone('telefone', 18)}Agentes de proteção civil e contactos</h3>
          <p class="cartao-subtitulo">Lei n.º 27/2006, art. 46.º. Números fictícios para a simulação (exceto o 112). A consola nunca liga nem envia mensagens.</p></div>
      </div>
      <div class="cartao-tabela pc-tabela-contactos"></div>
    </section>`;

  caixa.querySelector('.pc-tabela-contactos').replaceChildren(tabela({
    linhas: contactos,
    compacta: true,
    colunas: [
      { titulo: 'Entidade', render: (c) => html`<span class="negrito">${c.entidade}</span>` },
      { titulo: 'Tipo', largura: '200px', render: (c) => html`<span class="etiqueta">${c.tipo || '—'}</span>` },
      { titulo: 'Contacto', largura: '200px', render: (c) => html`<span class="pc-contacto${String(c.contacto) === '112' ? ' pc-112' : ''}">${c.contacto || '—'}</span>` },
      { titulo: 'Observações', classe: 'texto-suave', render: (c) => html`${c.observacoes || '—'}` },
    ],
    vazio: { icone: 'telefone', titulo: 'Sem contactos registados' },
  }));
}
