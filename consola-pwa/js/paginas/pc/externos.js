// =====================================================================================
// paginas/pc/externos.js — entradas externas SIMULADAS da Sala de Operações
// -------------------------------------------------------------------------------------
// Na realidade estes dados chegam "de fora" e o município não os decide:
//   • avisos meteorológicos do IPMA (distrito de Setúbal) — cores amarelo/laranja/vermelho
//     com os limiares oficiais de cada parâmetro (mostrados como ajuda);
//   • perigo de incêndio rural (PIR, IPMA) — 5 classes;
//   • Estado de Prontidão Especial do SIOPS (EPE, ANEPC/CCON) — normal, I a IV.
// Para o exercício, os membros do SMPC introduzem-nos à mão (rótulo "Fonte: … (simulado)").
// API: GET/POST/DELETE /api/pc/avisos-meteo · PUT /api/pc/indicadores/:chave { valor }
// =====================================================================================
import { api } from '../../api.js';
import { html, icone, chip, toast, confirmar, formatarDataHora, tempoNaFrase, paraData, corTexto } from '../../ui.js';
import { item, lista } from '../../constantes.js';
import { pode, iconeParametro, paraInputDataHora, dataHoraCurta, corNivel } from './comum.js';

const NIVEIS_IPMA = ['amarelo', 'laranja', 'vermelho'];

// Nível de empenhamento do DECIR pela data (DON 2/2024 e 2/2025 — mesma estrutura em 2026)
function nivelDecir(d = new Date()) {
  const m = d.getMonth() + 1, dia = d.getDate();
  if (m >= 7 && m <= 9) return { nivel: 'Delta', periodo: '1 de julho a 30 de setembro (período crítico)' };
  if (m === 6 || (m === 10 && dia <= 15)) return { nivel: 'Charlie', periodo: m === 6 ? '1 a 30 de junho' : '1 a 15 de outubro' };
  if ((m === 5 && dia >= 15) || (m === 10 && dia >= 16)) return { nivel: 'Bravo', periodo: m === 5 ? '15 a 31 de maio' : '16 a 31 de outubro' };
  return { nivel: 'Alfa', periodo: 'permanente' };
}

/** Desenha a estrutura (uma vez): cartão IPMA com formulário + cartões PIR e EPE */
export function montarExternos(contentor, ctx) {
  const parametros = lista('parametros_meteo');
  const decir = nivelDecir();
  const editavel = pode('protecao_civil');
  contentor.innerHTML = html`
    <div class="pc-externos">
      <section class="cartao pc-ipma">
        <div class="cartao-cabecalho">
          <div><h3 class="cartao-titulo">${icone('chuva', 18)}Avisos meteorológicos — distrito de Setúbal</h3>
            <p class="cartao-subtitulo">O IPMA emite avisos por distrito para as próximas 72 horas. Servem de critério de pré-ativação (não ativam nada sozinhos).</p></div>
          <span class="pc-fonte">${icone('globo', 13)}Fonte: IPMA (simulado)</span>
        </div>
        <div class="pc-lista-ipma"></div>
        ${editavel ? html`<form class="pc-form-ipma" novalidate>
          <p class="pc-form-ipma-titulo">${icone('plus', 15)}Registar aviso do IPMA (simulação)</p>
          <div class="pc-form-ipma-grelha">
            <div class="campo pc-ipma-c-parametro"><label class="campo-rotulo" for="ipma-parametro">Parâmetro</label>
              <select class="controlo" id="ipma-parametro" name="parametro">${parametros.map((p) => html`<option value="${p.chave}">${p.rotulo}</option>`)}</select></div>
            <div class="campo pc-ipma-c-nivel"><span class="campo-rotulo">Nível</span>
              <div class="pc-ipma-niveis" role="radiogroup" aria-label="Nível do aviso IPMA">${NIVEIS_IPMA.map((n, i) => html`
                <label class="pc-ipma-nivel" style="--opcao-cor:${corNivel(n)}"><input type="radio" name="nivel" value="${n}"${i === 0 ? ' checked' : ''}><span>${n.charAt(0).toUpperCase() + n.slice(1)}</span></label>`)}</div></div>
            <div class="campo pc-ipma-c-data"><label class="campo-rotulo" for="ipma-inicio">Início</label>
              <input class="controlo" type="datetime-local" id="ipma-inicio" name="inicio"></div>
            <div class="campo pc-ipma-c-data"><label class="campo-rotulo" for="ipma-fim">Fim</label>
              <input class="controlo" type="datetime-local" id="ipma-fim" name="fim"></div>
            <div class="campo pc-ipma-descricao"><label class="campo-rotulo" for="ipma-descricao">Descrição</label>
              <input class="controlo" id="ipma-descricao" name="descricao" maxlength="500" placeholder="Ex.: Precipitação por vezes forte, podendo ser acompanhada de trovoada."></div>
            <div class="campo pc-ipma-botao"><button type="submit" class="btn btn-primario">${icone('plus', 16)}Registar</button></div>
          </div>
          <div class="pc-limiares"></div>
          <p class="campo-erro oculto pc-ipma-erro"></p>
        </form>` : ''}
      </section>
      <div class="pc-externos-lateral">
        <section class="cartao pc-pir">
          <div class="cartao-cabecalho">
            <div><h3 class="cartao-titulo">${icone('chama', 18)}Perigo de incêndio rural</h3>
              <p class="cartao-subtitulo">Classe do IPMA para o concelho (previsões a 24, 48 e 72 h).</p></div>
            <span class="pc-fonte">Fonte: IPMA (simulado)</span>
          </div>
          <div class="pc-seletor-classes" data-indicador="perigo_incendio" role="radiogroup" aria-label="Perigo de incêndio rural"></div>
          <p class="pc-pir-regra texto-pequeno"></p>
          <p class="pc-decir">${icone('calendario', 14)}<span>DECIR hoje: nível <strong>${decir.nivel}</strong> (${decir.periodo}). Período crítico: 1 de julho a 30 de setembro.</span></p>
        </section>
        <section class="cartao pc-epe">
          <div class="cartao-cabecalho">
            <div><h3 class="cartao-titulo">${icone('escudo', 18)}Estado de Prontidão Especial (EPE)</h3>
              <p class="cartao-subtitulo">SIOPS — ativado pelo CCON/ANEPC (DL n.º 90-A/2022). O município não o altera: aqui é uma entrada do exercício.</p></div>
            <span class="pc-fonte">Fonte: ANEPC (simulado)</span>
          </div>
          <div class="pc-seletor-classes pc-seletor-epe" data-indicador="epe" role="radiogroup" aria-label="Estado de Prontidão Especial"></div>
          <p class="pc-epe-detalhe texto-pequeno"></p>
        </section>
      </div>
    </div>`;

  // --- formulário IPMA ---
  const form = contentor.querySelector('.pc-form-ipma');
  if (form) {
    // por omissão: em vigor desde a hora atual (arredondada para baixo) e durante 24 h
    const inicio = new Date();
    inicio.setMinutes(0, 0, 0);
    form.querySelector('[name="inicio"]').value = paraInputDataHora(inicio);
    form.querySelector('[name="fim"]').value = paraInputDataHora(new Date(inicio.getTime() + 24 * 3600000));
    const atualizarLimiares = () => desenharLimiares(form);
    form.addEventListener('change', atualizarLimiares);
    atualizarLimiares();
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const erro = form.querySelector('.pc-ipma-erro');
      const valor = (n) => form.querySelector(`[name="${n}"]`).value.trim();
      const dados = {
        parametro: valor('parametro'),
        nivel: form.querySelector('[name="nivel"]:checked')?.value,
        inicio: valor('inicio').replace('T', ' '),
        fim: valor('fim').replace('T', ' '),
        descricao: valor('descricao') || null,
      };
      let msg = null;
      if (!dados.inicio || !dados.fim) msg = 'Indique o início e o fim do aviso.';
      else if (dados.fim <= dados.inicio) msg = 'O fim tem de ser posterior ao início.';
      erro.textContent = msg || '';
      erro.classList.toggle('oculto', !msg);
      if (msg) return;
      const botao = form.querySelector('button[type="submit"]');
      botao.disabled = true;
      botao.classList.add('a-carregar');
      try {
        await api('/pc/avisos-meteo', { metodo: 'POST', corpo: dados });
        toast({ tipo: 'sucesso', titulo: 'Aviso do IPMA registado', mensagem: `${item('parametros_meteo', dados.parametro)?.rotulo || dados.parametro} · ${dados.nivel} (simulação).` });
        form.querySelector('[name="descricao"]').value = '';
        await ctx.aposAcao();
      } catch (e) {
        erro.textContent = e.mensagem || e.message;
        erro.classList.remove('oculto');
      } finally {
        botao.disabled = false;
        botao.classList.remove('a-carregar');
      }
    });
  }

  // --- remover aviso IPMA ---
  contentor.querySelector('.pc-lista-ipma').addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-remover]');
    if (!b) return;
    const aviso = (ctx.dados.meteo || []).find((x) => String(x.id) === b.dataset.remover);
    const nome = item('parametros_meteo', aviso?.parametro)?.rotulo || 'aviso';
    if (!await confirmar(`Remover o aviso ${aviso?.nivel || ''} de ${nome.toLowerCase()} (entrada simulada do IPMA)?`, { titulo: 'Remover aviso do IPMA', textoConfirmar: 'Remover', perigo: true })) return;
    try {
      await api(`/pc/avisos-meteo/${b.dataset.remover}`, { metodo: 'DELETE' });
      toast({ tipo: 'sucesso', mensagem: 'Aviso do IPMA removido.' });
      await ctx.aposAcao();
    } catch (e) {
      toast({ tipo: 'erro', titulo: 'Não foi possível remover', mensagem: e.mensagem || e.message });
    }
  });

  // --- PIR e EPE (botões) ---
  contentor.querySelectorAll('.pc-seletor-classes').forEach((grupo) => grupo.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-valor]');
    if (!b || b.getAttribute('aria-checked') === 'true' || !editavel) return;
    const chave = grupo.dataset.indicador;
    grupo.querySelectorAll('[data-valor]').forEach((x) => { x.disabled = true; });
    try {
      await api(`/pc/indicadores/${chave}`, { metodo: 'PUT', corpo: { valor: b.dataset.valor } });
      const nome = chave === 'epe' ? item('niveis_epe', b.dataset.valor)?.rotulo : item('classes_perigo_incendio', b.dataset.valor)?.rotulo;
      toast({ tipo: 'sucesso', titulo: chave === 'epe' ? 'EPE atualizado' : 'Perigo de incêndio atualizado', mensagem: `${nome} (entrada simulada).` });
      await ctx.aposAcao();
    } catch (e) {
      toast({ tipo: 'erro', titulo: 'Não foi possível atualizar', mensagem: e.mensagem || e.message });
      desenharExternos(contentor, ctx);
    }
  }));
}

// Ajuda com os limiares do IPMA do parâmetro escolhido (o nível escolhido fica realçado)
function desenharLimiares(form) {
  const p = item('parametros_meteo', form.querySelector('[name="parametro"]').value);
  const nivel = form.querySelector('[name="nivel"]:checked')?.value;
  const caixa = form.querySelector('.pc-limiares');
  if (!p?.limiares) { caixa.innerHTML = ''; return; }
  caixa.innerHTML = html`<p class="pc-limiares-titulo">${icone('info', 13)}Critérios do IPMA — ${p.rotulo}</p>
    <div class="pc-limiares-lista">${NIVEIS_IPMA.map((n) => html`<div class="pc-limiar${n === nivel ? ' escolhido' : ''}" style="--nivel-cor:${corNivel(n)}">
      <span class="pc-limiar-nivel">${n.charAt(0).toUpperCase() + n.slice(1)}</span><span>${p.limiares[n] || '—'}</span></div>`)}</div>`;
}

const ORDEM_ESTADO = { ativo: 0, previsto: 1, terminado: 2 };

function estadoAviso(a, agora = new Date()) {
  const ini = paraData(a.inicio), fim = paraData(a.fim);
  if (fim && fim <= agora) return 'terminado';
  if (ini && ini > agora) return 'previsto';
  return 'ativo';
}

/** Redesenha a lista de avisos IPMA e os seletores PIR/EPE com os dados atuais */
export function desenharExternos(contentor, ctx) {
  const e = ctx.dados.estado || {};
  const editavel = pode('protecao_civil');

  // --- lista IPMA ---
  const avisos = (ctx.dados.meteo || []).map((a) => ({ ...a, situacao: estadoAviso(a) }))
    .sort((a, b) => ORDEM_ESTADO[a.situacao] - ORDEM_ESTADO[b.situacao] || String(a.inicio).localeCompare(String(b.inicio)));
  const vigentes = avisos.filter((a) => a.situacao !== 'terminado');
  const terminados = avisos.filter((a) => a.situacao === 'terminado').slice(0, 3);
  const caixa = contentor.querySelector('.pc-lista-ipma');
  const linha = (a) => {
    const p = item('parametros_meteo', a.parametro);
    const estado = { ativo: ['Em vigor', '#dc2626'], previsto: ['Previsto', '#2563eb'], terminado: ['Terminado', '#64748b'] }[a.situacao];
    return html`<li class="pc-ipma-aviso ${a.situacao}" style="--nivel-cor:${corNivel(a.nivel)}">
      <span class="pc-ipma-icone">${icone(iconeParametro(a.parametro), 18)}</span>
      <div class="pc-ipma-info">
        <div class="linha"><strong>${p?.rotulo || a.parametro}</strong>${chip(a.nivel.charAt(0).toUpperCase() + a.nivel.slice(1), corNivel(a.nivel), { solido: true, pequeno: true })}${chip(estado[0], estado[1], { pequeno: true })}</div>
        <p class="pc-ipma-periodo">${icone('clock', 13)}${dataHoraCurta(a.inicio)} → ${dataHoraCurta(a.fim)}${a.situacao === 'ativo' ? html` · termina ${tempoNaFrase(a.fim)}` : a.situacao === 'previsto' ? html` · começa ${tempoNaFrase(a.inicio)}` : ''}</p>
        ${a.descricao ? html`<p class="pc-ipma-descricao-texto">${a.descricao}</p>` : ''}
        ${p?.limiares?.[a.nivel] ? html`<p class="pc-ipma-limiar">Critério ${a.nivel}: ${p.limiares[a.nivel]}</p>` : ''}
      </div>
      ${editavel ? html`<button type="button" class="btn-icone" data-remover="${a.id}" title="Remover (simulação)" aria-label="Remover aviso">${icone('lixo', 16)}</button>` : ''}
    </li>`;
  };
  caixa.innerHTML = vigentes.length || terminados.length
    ? html`${vigentes.length ? html`<ul class="pc-ipma-lista">${vigentes.map(linha)}</ul>`
      : html`<p class="pc-ipma-nenhum">${icone('check-circle', 16)}Sem avisos meteorológicos em vigor ou previstos para o distrito de Setúbal.</p>`}
      ${terminados.length ? html`<p class="pc-ipma-sub">Terminados recentemente</p><ul class="pc-ipma-lista">${terminados.map(linha)}</ul>` : ''}`
    : html`<p class="pc-ipma-nenhum">${icone('check-circle', 16)}Sem avisos meteorológicos para o distrito de Setúbal (verde — «não se prevê nenhuma situação meteorológica de risco»).</p>`;

  // --- PIR ---
  const pir = e.perigo_incendio?.classe || 'reduzido';
  const grupoPir = contentor.querySelector('[data-indicador="perigo_incendio"]');
  grupoPir.innerHTML = html`${lista('classes_perigo_incendio').map((c) => html`<button type="button" class="pc-classe" role="radio" aria-checked="${String(c.chave === pir)}" data-valor="${c.chave}" style="--classe-cor:${c.cor};--classe-texto:${corTexto(c.cor)}"${editavel ? '' : ' disabled'}>
    <span class="pc-classe-amostra"></span><span>${c.rotulo}</span></button>`)}`;
  const regraPir = ['muito_elevado', 'maximo'].includes(pir)
    ? 'Queimadas e queimas de amontoados não permitidas; uso de maquinaria condicionado (DL n.º 82/2021).'
    : 'Queimas de amontoados e fogueiras exigem autorização municipal entre 1 de junho e 31 de outubro (DL n.º 82/2021).';
  contentor.querySelector('.pc-pir-regra').innerHTML = html`${icone('info', 13)} ${regraPir}${e.perigo_incendio?.atualizado_em ? html` <span class="texto-suave">Atualizado ${tempoNaFrase(e.perigo_incendio.atualizado_em)}.</span>` : ''}`;

  // --- EPE ---
  const epe = e.epe?.nivel || 'normal';
  const grupoEpe = contentor.querySelector('[data-indicador="epe"]');
  grupoEpe.innerHTML = html`${lista('niveis_epe').map((n) => html`<button type="button" class="pc-classe" role="radio" aria-checked="${String(n.chave === epe)}" data-valor="${n.chave}" style="--classe-cor:${n.cor};--classe-texto:${corTexto(n.cor)}"${editavel ? '' : ' disabled'} title="${n.descricao || ''}">
    <span class="pc-classe-amostra"></span><span>${n.chave === 'normal' ? 'Normal' : `Nível ${n.chave}`}</span></button>`)}`;
  const i = item('niveis_epe', epe);
  contentor.querySelector('.pc-epe-detalhe').innerHTML = html`${icone('info', 13)} <strong>${i?.rotulo || epe}</strong> — ${i?.descricao || ''}.${['III', 'IV'].includes(epe) ? ' Níveis III e IV obrigam a reuniões extraordinárias dos centros de coordenação; o SMPC monitoriza em permanência.' : epe !== 'normal' ? ' Qualquer nível de EPE obriga o SMPC a monitorizar em permanência.' : ''}${e.epe?.atualizado_em ? html` <span class="texto-suave">Atualizado ${tempoNaFrase(e.epe.atualizado_em)} (${formatarDataHora(e.epe.atualizado_em)}).</span>` : ''}`;
}

