// =====================================================================================
// paginas/pc/avisos.js — avisos de proteção civil à população (DL n.º 2/2019)
// -------------------------------------------------------------------------------------
// • Formulário "Emitir aviso" com pré-visualização ao vivo em forma de comunicado oficial
//   (inspirado no Modelo 5 do PMEPC do Montijo: "Comunicado de medidas de prevenção,
//   autoproteção e aviso"). O tipo de risco carrega o modelo do SMPC (GET /api/pc/modelos).
// • Circuito: o técnico prepara (rascunho → "A aguardar validação"); quem tem pc_validar
//   valida e emite. Em urgência o Coordenador Municipal emite logo (DL 2/2019, art. 5.º).
// • Avisos ativos (cartões com a cor do nível) com "Terminar" → "Fim de situação".
// O formulário é desenhado UMA vez (não se perde o que se está a escrever quando chegam
// atualizações em tempo real); só as listas são redesenhadas.
// =====================================================================================
import { api } from '../../api.js';
import {
  html, icone, toast, modal, confirmar, formularioModal, estadoVazio, formatarDataHora, tempoNaFrase, etiqueta,
} from '../../ui.js';
import { item, lista } from '../../constantes.js';
import {
  TODO_CONCELHO, NIVEIS, utilizador, pode, podeNivel, QUEM_PODE, EMISSOR_POR_PERFIL, tagExercicio, corNivel, nomeNivel,
  chipNivelPc, freguesias, textoFreguesias, iconeRisco, rotuloRisco, rotuloTipoAviso, paraInputDataHora, daquiA,
  dataHoraCurta, notaInfo,
} from './comum.js';

// ---------------------------------------------------------------------------------
// Comunicado (pré-visualização) — usado no formulário, na confirmação e nos rascunhos
// ---------------------------------------------------------------------------------

/**
 * HTML do comunicado oficial (simulado).
 * a = { tipo_aviso, nivel, tipo_risco, titulo, mensagem, medidas, freguesias, valido_ate }
 * opcoes = { codigo, emissor, quando, contactoSmpc, rascunho }
 */
export function htmlComunicado(a, { codigo, emissor, quando = new Date(), contactoSmpc, rascunho = false } = {}) {
  const nivel = a.nivel || null;
  const medidas = String(a.medidas || '').split('\n').map((m) => m.trim()).filter(Boolean);
  const mensagem = String(a.mensagem || '').trim();
  const vazio = (texto) => html`<span class="pc-com-vazio">${texto}</span>`;
  return html`<article class="pc-comunicado${nivel ? ` nivel-${nivel}` : ''}" style="--nivel-cor:${nivel ? corNivel(nivel) : '#94a3b8'}" aria-label="Pré-visualização do comunicado">
    <div class="pc-com-marca-agua" aria-hidden="true">EXERCÍCIO</div>
    <header class="pc-com-cabecalho">
      <img src="/icons/emblema.svg" alt="" width="38" height="38">
      <div class="pc-com-entidade">
        <strong>Município do Montijo — SIMULAÇÃO</strong>
        <span>Serviço Municipal de Proteção Civil</span>
      </div>
      ${tagExercicio()}
    </header>
    <p class="pc-com-doc">Comunicado — Aviso de proteção civil n.º <span class="mono">${codigo || 'AV-____ (atribuído na emissão)'}</span></p>
    <div class="pc-com-faixa">
      ${icone('sirene', 18)}
      <span>${nivel ? `AVISO ${nomeNivel(nivel)}` : 'NÍVEL POR ESCOLHER'} · ${rotuloTipoAviso(a.tipo_aviso)}</span>
      ${rascunho ? html`<span class="pc-com-rascunho">Rascunho — por validar</span>` : ''}
    </div>
    <h4 class="pc-com-titulo">${a.titulo || vazio('Título do aviso')}</h4>
    <dl class="pc-com-dados">
      <div><dt>Emissor</dt><dd>${emissor || '—'}</dd></div>
      <div><dt>Data e hora</dt><dd>${formatarDataHora(quando)}</dd></div>
      <div><dt>Evento</dt><dd>${a.tipo_risco ? rotuloRisco(a.tipo_risco) : vazio('Tipo de risco')}</dd></div>
      <div><dt>Área</dt><dd>${a.freguesias?.length ? textoFreguesias(a.freguesias) : vazio('Freguesias abrangidas')}</dd></div>
      <div class="largo"><dt>Período</dt><dd>${formatarDataHora(quando)} → ${a.valido_ate ? formatarDataHora(a.valido_ate) : 'até novo comunicado'}</dd></div>
    </dl>
    <p class="pc-com-mensagem">${mensagem || vazio('Mensagem à população: o que está a acontecer, onde e quando, e os efeitos esperados.')}</p>
    <div class="pc-com-medidas">
      <p class="pc-com-medidas-titulo">${icone('escudo', 14)}Medidas de autoproteção</p>
      ${medidas.length ? html`<ol>${medidas.map((m) => html`<li>${m}</li>`)}</ol>` : html`<p class="pc-com-vazio">Uma medida por linha (3 a 6 ações curtas).</p>`}
    </div>
    <footer class="pc-com-rodape">
      <span>${icone('telefone', 13)}<strong>112</strong> emergência</span>
      <span>${icone('escudo-alerta', 13)}SMPC ${contactoSmpc || '(contacto fictício)'}</span>
      <span class="pc-com-aviso-legal">Simulação escolar (PAP) — não difundir. Nenhuma mensagem sai para canais reais.</span>
    </footer>
  </article>`;
}

// Descrição curta de cada nível nos cartões do formulário (a descrição completa fica no title)
const DESCRICAO_CURTA_NIVEL = {
  azul: 'Informação à população',
  amarelo: 'Manter-se informado',
  laranja: 'Seguir as medidas de autoproteção',
  vermelho: 'Cumprir as indicações das autoridades',
};

// Contacto do SMPC na lista de contactos (fictício) — para o rodapé do comunicado
function contactoSmpc(ctx) {
  const c = (ctx.dados.contactos || []).find((x) => /proteção civil|SMPC/i.test(`${x.entidade}`) && !/112/.test(String(x.contacto)));
  return c?.contacto ? `${c.contacto}` : '(contacto fictício)';
}

// Emissor mostrado no comunicado: o cargo de quem emite (ou de quem validou, nos avisos já emitidos)
function emissorDoUtilizador() {
  const u = utilizador();
  return EMISSOR_POR_PERFIL[u.perfil] || u.cargo || u.perfil_rotulo || '—';
}

function emissorDoAlerta(a) {
  if (a.estado === 'rascunho') return `A validar — preparado por ${a.criado_por_nome || 'SMPC'}`;
  return [a.emitido_por_cargo, a.emitido_por_nome].filter(Boolean).join(' — ') || '—';
}

// ---------------------------------------------------------------------------------
// Formulário "Emitir aviso"
// ---------------------------------------------------------------------------------

let estadoForm = null;   // { form, previa, editado, ctx }

/** Desenha o formulário + pré-visualização + lista de rascunhos dentro de "contentor" (uma vez) */
export function montarAvisos(contentor, ctx) {
  const validador = pode('pc_validar');
  const riscos = lista('riscos');
  const tiposAviso = lista('tipos_aviso');
  const niveis = NIVEIS.map((n) => ({ chave: n, ...(item('niveis_alerta', n) || {}) }));
  const fregs = freguesias();
  const zonas = ['Oeste', 'Este'];

  contentor.innerHTML = html`
    <div class="pc-aviso-grelha">
      <form class="cartao pc-form-aviso formulario" novalidate>
        <div class="cartao-cabecalho">
          <div>
            <h3 class="cartao-titulo">${icone('megafone', 18)}${validador ? 'Emitir aviso à população' : 'Preparar aviso à população'}</h3>
            <p class="cartao-subtitulo">Aviso de proteção civil (DL n.º 2/2019, art. 2.º). Conteúdo obrigatório do art. 8.º, n.º 2: emissor, evento, área, período e medidas de autoproteção.</p>
          </div>
          ${tagExercicio()}
        </div>
        ${validador ? '' : html`<div class="banner banner-pc pc-banner-tecnico">${icone('info', 18)}<span>Como <strong>Técnico(a) do SMPC</strong> prepara o aviso; a emissão compete à CMPC ou, em urgência, ao(à) Coordenador(a) Municipal (DL n.º 2/2019, art. 5.º). O aviso fica <strong>a aguardar validação</strong> e quem valida é notificado.</span></div>`}
        <div class="form-grelha">
          <div class="campo" data-campo="tipo_risco">
            <label class="campo-rotulo" for="pc-risco">Tipo de risco <span class="obrigatorio" aria-hidden="true">*</span></label>
            <select class="controlo" id="pc-risco" name="tipo_risco" required>
              <option value="">Selecione o risco…</option>
              ${riscos.map((r) => html`<option value="${r.chave}">${r.rotulo}${ctx.dados.modelos?.[r.chave] ? ' · modelo SMPC' : ''}</option>`)}
            </select>
            <p class="campo-ajuda pc-ajuda-modelo">Os riscos com «modelo SMPC» preenchem o título, a mensagem, as medidas e o nível sugerido.</p>
            <p class="campo-erro oculto"></p>
          </div>

          <div class="campo" data-campo="tipo_aviso">
            <span class="campo-rotulo">Tipo de aviso <span class="obrigatorio" aria-hidden="true">*</span></span>
            <div class="opcoes-radio cartoes pc-tipos-aviso" role="radiogroup" aria-label="Tipo de aviso">
              ${tiposAviso.map((t, i) => html`<label class="opcao-radio" style="--opcao-cor:${t.chave === 'acao' ? '#c2410c' : '#0e4f86'}">
                <input type="radio" name="tipo_aviso" value="${t.chave}"${i === 0 ? ' checked' : ''}>
                <span class="opcao-texto"><span class="opcao-rotulo">${icone(t.chave === 'acao' ? 'raio' : 'info', 14)}${t.rotulo}</span><span class="opcao-descricao">${t.descricao || ''}</span></span>
              </label>`)}
            </div>
            <p class="campo-erro oculto"></p>
          </div>

          <div class="campo" data-campo="nivel">
            <span class="campo-rotulo">Nível ${validador ? '' : 'proposto '}<span class="obrigatorio" aria-hidden="true">*</span></span>
            <div class="opcoes-radio cartoes pc-niveis" role="radiogroup" aria-label="Nível do aviso">
              ${niveis.map((n) => {
                const bloqueado = validador && !podeNivel(n.chave);
                const ajuda = bloqueado ? `Requer ${QUEM_PODE.pc_niveis}` : (n.descricao || '');
                const curta = DESCRICAO_CURTA_NIVEL[n.chave] || n.descricao || '';
                return html`<label class="opcao-radio pc-nivel nivel-${n.chave}${bloqueado ? ' desativada' : ''}" style="--opcao-cor:${n.cor}" title="${ajuda}">
                  <input type="radio" name="nivel" value="${n.chave}"${bloqueado ? ' disabled' : ''}>
                  <span class="pc-nivel-amostra"></span>
                  <span class="opcao-texto"><span class="opcao-rotulo">${String(n.rotulo || n.chave).split(' — ')[0]}</span>
                    <span class="opcao-descricao">${bloqueado ? html`${icone('cadeado', 12)} Sem competência` : curta}</span></span>
                </label>`;
              })}
            </div>
            ${validador ? '' : html`<p class="campo-ajuda">O nível é uma proposta: confirma-o quem valida o aviso.</p>`}
            <p class="campo-erro oculto"></p>
          </div>

          <div class="campo" data-campo="freguesias">
            <span class="campo-rotulo">Área abrangida (freguesias) <span class="obrigatorio" aria-hidden="true">*</span></span>
            <div class="pc-freguesias" role="group" aria-label="Freguesias abrangidas">
              <label class="caixa-verificacao pc-freg-todo"><input type="checkbox" name="freguesia_todo" value="${TODO_CONCELHO}"><span><strong>Todo o concelho</strong> <span class="texto-suave">(5 freguesias, território Oeste e Este)</span></span></label>
              ${zonas.map((z) => html`<div class="pc-freg-zona">
                <p class="pc-freg-zona-titulo">Território ${z}</p>
                ${fregs.filter((f) => f.zona === z).map((f) => html`<label class="caixa-verificacao"><input type="checkbox" name="freguesia" value="${f.nome}"><span>${f.nome_curto || f.nome}</span></label>`)}
              </div>`)}
            </div>
            <p class="campo-erro oculto"></p>
          </div>

          <div class="campo" data-campo="titulo">
            <label class="campo-rotulo" for="pc-titulo">Título <span class="obrigatorio" aria-hidden="true">*</span></label>
            <input class="controlo" id="pc-titulo" name="titulo" maxlength="150" placeholder="Ex.: Risco de inundação na zona ribeirinha">
            <p class="campo-erro oculto"></p>
          </div>

          <div class="campo" data-campo="mensagem">
            <label class="campo-rotulo" for="pc-mensagem">Mensagem à população <span class="obrigatorio" aria-hidden="true">*</span></label>
            <textarea class="controlo" id="pc-mensagem" name="mensagem" rows="4" maxlength="2000" placeholder="O que está a acontecer, fonte da informação (IPMA, ANEPC, SMPC), onde, quando e efeitos esperados."></textarea>
            <p class="campo-erro oculto"></p>
          </div>

          <div class="campo" data-campo="medidas">
            <label class="campo-rotulo" for="pc-medidas">Medidas de autoproteção <span class="texto-suave">(uma por linha)</span></label>
            <textarea class="controlo" id="pc-medidas" name="medidas" rows="4" maxlength="2000" placeholder="Não atravesse zonas inundadas.&#10;Retire viaturas de caves e zonas baixas.&#10;Ligue 112 apenas em emergência."></textarea>
          </div>

          <div class="campo metade" data-campo="valido_ate">
            <label class="campo-rotulo" for="pc-validade">Válido até</label>
            <input class="controlo" type="datetime-local" id="pc-validade" name="valido_ate">
            <p class="campo-erro oculto"></p>
          </div>
          <div class="campo metade pc-campo-nota">
            <p class="campo-ajuda">${icone('info', 13)} Todos os avisos levam a marca <strong>EXERCÍCIO</strong>. A emissão notifica todos os trabalhadores na consola e na app (simulação).</p>
          </div>
        </div>
        <div class="cartao-rodape">
          <button type="button" class="btn btn-fantasma pc-limpar alinhar-esquerda">${icone('desfazer', 16)}Limpar</button>
          ${validador
            ? html`<button type="button" class="btn btn-secundario" data-submeter="rascunho">${icone('documento', 16)}Guardar rascunho</button>
                   <button type="button" class="btn btn-pc" data-submeter="emitir">${icone('megafone', 16)}Emitir aviso</button>`
            : html`<button type="button" class="btn btn-pc" data-submeter="validacao">${icone('enviar', 16)}Enviar para validação</button>`}
        </div>
      </form>
      <aside class="pc-previa-coluna">
        <p class="pc-previa-rotulo">${icone('olho', 14)}Pré-visualização em tempo real</p>
        <div class="pc-previa"></div>
      </aside>
    </div>
    <section class="cartao pc-rascunhos mt-4">
      <div class="cartao-cabecalho">
        <div><h3 class="cartao-titulo">${icone('ampulheta', 18)}A aguardar validação <span class="aba-contador pc-contador-rascunhos">0</span></h3>
          <p class="cartao-subtitulo">Avisos preparados pelo SMPC que ainda não foram emitidos. ${validador ? 'Valide e emita, ou elimine.' : `Validam: ${QUEM_PODE.pc_validar}.`}</p></div>
        ${tagExercicio()}
      </div>
      <div class="pc-lista-rascunhos"></div>
    </section>`;

  const form = contentor.querySelector('.pc-form-aviso');
  estadoForm = { form, previa: contentor.querySelector('.pc-previa'), editado: false, ctx };
  form.querySelector('[name="valido_ate"]').value = paraInputDataHora(daquiA(24));

  // Pré-visualização ao vivo
  form.addEventListener('input', (ev) => {
    if (['titulo', 'mensagem', 'medidas'].includes(ev.target.name)) estadoForm.editado = true;
    limparErro(ev.target.closest('.campo'));
    atualizarPrevia();
  });
  form.addEventListener('change', (ev) => {
    if (ev.target.name === 'freguesia_todo') alternarTodoConcelho(form);
    if (ev.target.name === 'tipo_risco') carregarModelo(ev.target.value);
    limparErro(ev.target.closest('.campo'));
    atualizarPrevia();
  });
  form.addEventListener('submit', (ev) => ev.preventDefault());
  form.querySelector('.pc-limpar').addEventListener('click', () => limparFormulario());
  form.querySelectorAll('[data-submeter]').forEach((b) => b.addEventListener('click', () => submeter(b.dataset.submeter, b)));

  // Ações da lista de rascunhos
  contentor.querySelector('.pc-lista-rascunhos').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-acao]');
    if (!b) return;
    const a = (ctx.dados.alertas || []).find((x) => String(x.id) === b.dataset.id);
    if (!a) return;
    if (b.dataset.acao === 'ver') verComunicado(a, ctx);
    if (b.dataset.acao === 'emitir') validarEEmitir(a, ctx);
    if (b.dataset.acao === 'eliminar') eliminarRascunho(a, ctx);
  });

  atualizarPrevia();
}

function alternarTodoConcelho(form) {
  const todo = form.querySelector('[name="freguesia_todo"]').checked;
  form.querySelectorAll('[name="freguesia"]').forEach((c) => {
    c.checked = todo ? true : false;
    c.disabled = todo;
    c.closest('.caixa-verificacao').classList.toggle('desativada', todo);
  });
}

// Lê o formulário → objeto no formato da API
function lerFormulario(form = estadoForm.form) {
  const valor = (nome) => form.querySelector(`[name="${nome}"]`)?.value?.trim() || '';
  const marcado = (nome) => form.querySelector(`[name="${nome}"]:checked`)?.value || null;
  const todo = form.querySelector('[name="freguesia_todo"]').checked;
  const fregs = todo ? [TODO_CONCELHO] : [...form.querySelectorAll('[name="freguesia"]:checked')].map((c) => c.value);
  const validade = valor('valido_ate');
  return {
    tipo_risco: valor('tipo_risco') || null,
    tipo_aviso: marcado('tipo_aviso') || 'preventivo',
    nivel: marcado('nivel'),
    freguesias: fregs,
    titulo: valor('titulo'),
    mensagem: valor('mensagem'),
    medidas: form.querySelector('[name="medidas"]').value.split('\n').map((m) => m.trim()).filter(Boolean).join('\n'),
    valido_ate: validade ? validade.replace('T', ' ') : null,
  };
}

function atualizarPrevia() {
  if (!estadoForm?.previa) return;
  const dados = lerFormulario();
  estadoForm.previa.innerHTML = htmlComunicado(dados, {
    emissor: emissorDoUtilizador(),
    contactoSmpc: contactoSmpc(estadoForm.ctx),
    rascunho: !pode('pc_validar'),
  });
}

// Carrega o modelo do SMPC para o risco escolhido (pergunta antes de apagar texto escrito à mão)
async function carregarModelo(risco) {
  const modelo = estadoForm.ctx.dados.modelos?.[risco];
  const ajuda = estadoForm.form.querySelector('.pc-ajuda-modelo');
  if (!modelo) {
    ajuda.textContent = risco ? 'Não há modelo do SMPC para este risco — escreva o texto do aviso.' : 'Os riscos com «modelo SMPC» preenchem o título, a mensagem, as medidas e o nível sugerido.';
    return;
  }
  if (estadoForm.editado) {
    const ok = await confirmar('Substituir o título, a mensagem e as medidas pelo modelo do SMPC para este risco?', {
      titulo: 'Carregar modelo', textoConfirmar: 'Substituir',
    });
    if (!ok) return;
  }
  const f = estadoForm.form;
  f.querySelector('[name="titulo"]').value = modelo.titulo || '';
  f.querySelector('[name="mensagem"]').value = modelo.mensagem || '';
  f.querySelector('[name="medidas"]').value = modelo.medidas || '';
  const tipo = f.querySelector(`[name="tipo_aviso"][value="${CSS.escape(modelo.tipo_aviso || 'preventivo')}"]`);
  if (tipo) tipo.checked = true;
  const nivel = f.querySelector(`[name="nivel"][value="${CSS.escape(modelo.nivel_sugerido || '')}"]`);
  if (nivel && !nivel.disabled) nivel.checked = true;
  estadoForm.editado = false;
  ajuda.innerHTML = html`${icone('check', 13)} Modelo do SMPC carregado (nível sugerido: <strong>${modelo.nivel_sugerido || '—'}</strong>). Pode editar o texto.`;
  f.querySelectorAll('.campo.com-erro').forEach(limparErro);
  atualizarPrevia();
}

function limparFormulario() {
  const f = estadoForm.form;
  f.reset();
  alternarTodoConcelho(f);
  f.querySelector('[name="valido_ate"]').value = paraInputDataHora(daquiA(24));
  f.querySelectorAll('.campo.com-erro').forEach(limparErro);
  f.querySelector('.pc-ajuda-modelo').textContent = 'Os riscos com «modelo SMPC» preenchem o título, a mensagem, as medidas e o nível sugerido.';
  estadoForm.editado = false;
  atualizarPrevia();
}

function marcarErro(nome, mensagem) {
  const caixa = estadoForm.form.querySelector(`[data-campo="${nome}"]`);
  if (!caixa) return;
  caixa.classList.add('com-erro');
  const e = caixa.querySelector('.campo-erro');
  if (e) { e.textContent = mensagem; e.classList.remove('oculto'); }
}

function limparErro(caixa) {
  if (!caixa) return;
  caixa.classList.remove('com-erro');
  caixa.querySelector('.campo-erro')?.classList.add('oculto');
}

function validar(d, { emitir }) {
  const erros = [];
  if (!d.tipo_risco) erros.push(['tipo_risco', 'Escolha o tipo de risco.']);
  if (!d.nivel) erros.push(['nivel', 'Escolha o nível do aviso.']);
  else if (emitir && !podeNivel(d.nivel)) erros.push(['nivel', `Não tem competência para emitir este nível. ${QUEM_PODE.pc_niveis}.`]);
  if (!d.freguesias.length) erros.push(['freguesias', 'Indique pelo menos uma freguesia (ou «Todo o concelho»).']);
  if (!d.titulo) erros.push(['titulo', 'Escreva o título do aviso.']);
  if (!d.mensagem) erros.push(['mensagem', 'Escreva a mensagem à população.']);
  if (d.valido_ate && new Date(d.valido_ate.replace(' ', 'T')) <= new Date()) erros.push(['valido_ate', 'A validade tem de ser posterior ao momento atual.']);
  estadoForm.form.querySelectorAll('.campo.com-erro').forEach(limparErro);
  erros.forEach(([n, m]) => marcarErro(n, m));
  if (erros.length) {
    estadoForm.form.querySelector(`[data-campo="${erros[0][0]}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    estadoForm.form.querySelector(`[data-campo="${erros[0][0]}"] input, [data-campo="${erros[0][0]}"] select, [data-campo="${erros[0][0]}"] textarea`)?.focus({ preventScroll: true });
  }
  return !erros.length;
}

// modo: 'emitir' (quem valida) | 'rascunho' (guardar) | 'validacao' (técnico)
async function submeter(modo, botao) {
  const d = lerFormulario();
  const emitir = modo === 'emitir';
  if (!validar(d, { emitir })) return;
  const ctx = estadoForm.ctx;

  if (emitir) {
    const ok = await confirmarEmissao(d, ctx, { emissor: emissorDoUtilizador() });
    if (!ok) return;
  }
  botao.disabled = true;
  botao.classList.add('a-carregar');
  try {
    const alerta = await api('/pc/alertas', { metodo: 'POST', corpo: { ...d, rascunho: !emitir } });
    if (emitir) {
      toast({ tipo: 'sucesso', titulo: `Aviso ${alerta?.codigo || ''} emitido`, mensagem: 'EXERCÍCIO — todos os trabalhadores foram notificados na consola e na app.' });
    } else if (modo === 'validacao') {
      toast({ tipo: 'sucesso', titulo: 'Aviso enviado para validação', mensagem: `${alerta?.codigo || ''} — quem valida avisos foi notificado(a).` });
    } else {
      toast({ tipo: 'sucesso', titulo: 'Rascunho guardado', mensagem: `${alerta?.codigo || ''} — fica em «A aguardar validação».` });
    }
    limparFormulario();
    await ctx.aposAcao();
  } catch (e) {
    toast({ tipo: 'erro', titulo: 'Não foi possível guardar o aviso', mensagem: e.mensagem || e.message });
  } finally {
    botao.disabled = false;
    botao.classList.remove('a-carregar');
  }
}

/** Janela de confirmação com o comunicado. Devolve true/false. */
function confirmarEmissao(a, ctx, { emissor, codigo, aoConfirmar } = {}) {
  const grave = ['laranja', 'vermelho'].includes(a.nivel);
  return modal({
    titulo: `Emitir aviso ${nomeNivel(a.nivel)}?`,
    subtitulo: `${rotuloTipoAviso(a.tipo_aviso)} · ${textoFreguesias(a.freguesias)}`,
    icone: 'megafone',
    largura: 'largo',
    classe: 'pc-modal-emitir',
    conteudo: html`${notaInfo(html`Ao emitir, <strong>todos os trabalhadores do município</strong> recebem uma notificação${grave ? html` <strong>urgente</strong> e uma janela de aviso no ecrã` : ''}. É um <strong>EXERCÍCIO</strong>: nenhuma mensagem sai para canais reais (SMS, redes sociais, sirenes).`, { icone: 'alerta-triangulo', classe: 'pc-nota-pc' })}
      ${htmlComunicado(a, { codigo, emissor, contactoSmpc: contactoSmpc(ctx) })}`,
    botoes: [
      { texto: 'Cancelar', tipo: 'secundario', valor: false },
      { texto: 'Emitir aviso', tipo: 'pc', icone: 'megafone', valor: true, aoClicar: aoConfirmar ? async () => { await aoConfirmar(); return true; } : undefined },
    ],
  }).then((r) => r === true);
}

// ---------------------------------------------------------------------------------
// Rascunhos ("A aguardar validação")
// ---------------------------------------------------------------------------------

export function desenharRascunhos(contentor, ctx) {
  const caixa = contentor.querySelector('.pc-lista-rascunhos');
  if (!caixa) return;
  const rascunhos = (ctx.dados.alertas || []).filter((a) => a.estado === 'rascunho');
  contentor.querySelector('.pc-contador-rascunhos').textContent = String(rascunhos.length);
  const u = utilizador();
  if (!rascunhos.length) {
    caixa.innerHTML = estadoVazio({ icone: 'check-circle', titulo: 'Sem avisos a aguardar validação', texto: 'Os avisos preparados pelos técnicos do SMPC aparecem aqui.', compacto: true });
    return;
  }
  caixa.innerHTML = html`<ul class="pc-lista-avisos">${rascunhos.map((a) => {
    const podeEmitir = pode('pc_validar') && podeNivel(a.nivel);
    const podeApagar = pode('pc_validar') || a.criado_por === u.id;
    return html`<li class="pc-rascunho" style="--nivel-cor:${corNivel(a.nivel)}">
      <span class="pc-rascunho-icone">${icone(iconeRisco(a.tipo_risco), 18)}</span>
      <div class="pc-rascunho-info">
        <div class="linha">${chipNivelPc(a.nivel, { pequeno: true })}<span class="mono texto-suave texto-pequeno">${a.codigo || ''}</span>${etiqueta(rotuloTipoAviso(a.tipo_aviso))}${tagExercicio({ mini: true })}</div>
        <p class="pc-rascunho-titulo">${a.titulo}</p>
        <p class="pc-rascunho-meta">${rotuloRisco(a.tipo_risco)} · ${textoFreguesias(a.freguesias)} · preparado por <strong>${a.criado_por_nome || '—'}</strong> <span title="${formatarDataHora(a.criado_em)}">${tempoNaFrase(a.criado_em)}</span>${a.valido_ate ? html` · válido até ${dataHoraCurta(a.valido_ate)}` : ''}</p>
      </div>
      <div class="pc-rascunho-acoes">
        <button type="button" class="btn btn-fantasma btn-pequeno" data-acao="ver" data-id="${a.id}">${icone('olho', 15)}Ver</button>
        ${podeApagar ? html`<button type="button" class="btn btn-secundario btn-pequeno" data-acao="eliminar" data-id="${a.id}">${icone('lixo', 15)}Eliminar</button>` : ''}
        ${pode('pc_validar')
          ? html`<button type="button" class="btn btn-pc btn-pequeno" data-acao="emitir" data-id="${a.id}"${podeEmitir ? '' : html` disabled title="${QUEM_PODE.pc_niveis}"`}>${icone('check', 15)}Validar e emitir</button>`
          : ''}
      </div>
    </li>`;
  })}</ul>`;
}

function verComunicado(a, ctx) {
  return modal({
    titulo: `${a.codigo || 'Aviso'} — ${a.titulo}`,
    subtitulo: a.estado === 'rascunho' ? 'Rascunho a aguardar validação' : `${rotuloTipoAviso(a.tipo_aviso)} · ${a.estado === 'ativo' ? 'em vigor' : 'terminado'}`,
    icone: 'documento',
    largura: 'largo',
    conteudo: htmlComunicado(a, {
      codigo: a.codigo, emissor: emissorDoAlerta(a), quando: a.emitido_em || a.criado_em,
      contactoSmpc: contactoSmpc(ctx), rascunho: a.estado === 'rascunho',
    }),
    botoes: [{ texto: 'Fechar', tipo: 'secundario', valor: null }],
  });
}

async function validarEEmitir(a, ctx) {
  const ok = await confirmarEmissao(a, ctx, {
    codigo: a.codigo,
    emissor: emissorDoUtilizador(),
    aoConfirmar: async () => {
      const r = await api(`/pc/alertas/${a.id}/emitir`, { metodo: 'POST', corpo: {} });
      toast({ tipo: 'sucesso', titulo: `Aviso ${r?.codigo || a.codigo} validado e emitido`, mensagem: `Preparado por ${a.criado_por_nome || 'SMPC'}. EXERCÍCIO — todos os trabalhadores foram notificados.` });
    },
  });
  if (ok) await ctx.aposAcao();
}

async function eliminarRascunho(a, ctx) {
  const ok = await confirmar(html`Eliminar o rascunho <strong>${a.codigo || ''} — ${a.titulo}</strong>? Esta ação não pode ser desfeita.`, {
    titulo: 'Eliminar rascunho', textoConfirmar: 'Eliminar', perigo: true,
  });
  if (!ok) return;
  try {
    await api(`/pc/alertas/${a.id}`, { metodo: 'DELETE' });
    toast({ tipo: 'sucesso', mensagem: 'Rascunho eliminado.' });
    await ctx.aposAcao();
  } catch (e) {
    toast({ tipo: 'erro', titulo: 'Não foi possível eliminar', mensagem: e.mensagem || e.message });
  }
}

// ---------------------------------------------------------------------------------
// Avisos ativos (cartões com a cor do nível)
// ---------------------------------------------------------------------------------

export function desenharAtivos(caixa, ctx) {
  const ativos = ctx.dados.estado?.alertas_ativos || [];
  if (!ativos.length) {
    caixa.innerHTML = html`<div class="pc-sem-avisos">${icone('check-circle', 22)}<div><strong>Sem avisos à população em vigor</strong>
      <span>Normalidade — nenhum aviso de proteção civil ativo no concelho.</span></div></div>`;
    return;
  }
  caixa.innerHTML = html`<div class="pc-avisos-ativos">${ativos.map((a) => html`
    <article class="cartao-alerta pc-aviso-ativo nivel-${a.nivel}" style="--nivel-cor:${corNivel(a.nivel)}">
      <div class="pc-aa-topo">
        ${chipNivelPc(a.nivel, { pequeno: true })}
        <span class="mono pc-aa-codigo">${a.codigo || ''}</span>
        <span class="etiqueta">${rotuloTipoAviso(a.tipo_aviso)}</span>
        ${a.expirado ? html`<span class="etiqueta com-cor" style="--etiqueta-cor:#b45309" title="A validade terminou — deve ser terminado">${icone('clock', 12)}Validade ultrapassada</span>` : ''}
      </div>
      <h4 class="pc-aa-titulo">${a.titulo}</h4>
      <p class="pc-aa-risco">${icone(iconeRisco(a.tipo_risco), 15)}<span>${rotuloRisco(a.tipo_risco)}</span></p>
      <p class="pc-aa-area">${icone('mapa-pin', 15)}<span>${textoFreguesias(a.freguesias)}</span></p>
      <dl class="pc-aa-meta">
        <div><dt>Emitido por</dt><dd>${a.emitido_por_cargo || '—'}${a.emitido_por_nome ? html` <span class="texto-suave">· ${a.emitido_por_nome}</span>` : ''}</dd></div>
        <div><dt>Emitido</dt><dd title="${formatarDataHora(a.emitido_em)}">${dataHoraCurta(a.emitido_em)}</dd></div>
        <div><dt>Válido até</dt><dd>${a.valido_ate ? dataHoraCurta(a.valido_ate) : 'novo comunicado'}</dd></div>
      </dl>
      <div class="pc-aa-acoes">
        ${tagExercicio({ mini: true })}
        <button type="button" class="btn btn-fantasma btn-pequeno" data-acao="ver" data-id="${a.id}">${icone('documento', 15)}Comunicado</button>
        ${pode('pc_terminar_alertas')
          ? html`<button type="button" class="btn btn-secundario btn-pequeno" data-acao="terminar" data-id="${a.id}">${icone('check-circle', 15)}Terminar</button>`
          : html`<span class="pc-aa-sem" title="${QUEM_PODE.pc_terminar_alertas}">${icone('cadeado', 13)}Terminar: Coordenador(a), Vereador(a) ou Presidente</span>`}
      </div>
    </article>`)}</div>`;
  caixa.querySelectorAll('[data-acao]').forEach((b) => b.addEventListener('click', () => {
    const a = ativos.find((x) => String(x.id) === b.dataset.id);
    if (!a) return;
    if (b.dataset.acao === 'ver') verComunicado({ ...a, estado: 'ativo' }, ctx);
    if (b.dataset.acao === 'terminar') terminarAviso(a, ctx);
  }));
}

async function terminarAviso(a, ctx) {
  const r = await formularioModal({
    titulo: `Terminar o aviso ${a.codigo || ''}`,
    subtitulo: `${nomeNivel(a.nivel)} · ${a.titulo}`,
    icone: 'check-circle',
    descricao: 'É enviado a todos os trabalhadores um aviso de «Fim de situação» (EXERCÍCIO). O aviso passa para o histórico.',
    campos: [
      { nome: 'mensagem', rotulo: 'Mensagem de fim de situação', tipo: 'textarea', linhas: 3, maxLength: 1000,
        valor: `Terminou a situação que motivou o aviso «${a.titulo}». Mantenha-se atento(a) às indicações da Proteção Civil.`,
        ajuda: 'Ex.: condições meteorológicas normalizadas; zonas reabertas à circulação.' },
    ],
    textoSubmeter: 'Terminar aviso',
    iconeSubmeter: 'check-circle',
    aoSubmeter: (v) => api(`/pc/alertas/${a.id}/terminar`, { metodo: 'POST', corpo: { mensagem: v.mensagem } }),
  });
  if (!r) return;
  toast({ tipo: 'sucesso', titulo: `Aviso ${a.codigo || ''} terminado`, mensagem: 'Fim de situação comunicado a todos os trabalhadores (EXERCÍCIO).' });
  await ctx.aposAcao();
}

// Usado por outras secções (ex.: registo de eventos) para abrir o comunicado de um aviso
export { verComunicado };
