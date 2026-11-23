// =====================================================================================
// paginas/ocorrencia-nova.js — Registar queixa / Nova ocorrência (#/ocorrencias/nova)
// -------------------------------------------------------------------------------------
// Quem regista decide o tipo (o servidor confirma):
//   • atendimento (Gabinete do Munícipe, UMA...) → "Queixa de munícipe": fica "Registada" na
//     triagem ("Registar") ou segue logo para a unidade responsável ("Registar e encaminhar");
//   • chefias → "Ocorrência interna"; Proteção Civil → "Proteção Civil" (botão "Criar").
// A categoria sugere a unidade responsável (organograma) e a prioridade.
// A localização pode ser marcada no mapa (Leaflet): um clique define latitude/longitude.
// Validação: no browser (mensagens junto dos campos) e, claro, no servidor.
// =====================================================================================
import { api } from '../api.js';
import { obterUtilizador } from '../sessao.js';
import { lista, rotulo, item, nomeCurtoFreguesia } from '../constantes.js';
import {
  html, icone, toast, opcoesUnidades, criarMapa, marcadorMapa, carregando, erroCarregamento, formatarNumero,
} from '../ui.js';
import { atualizarContadores, definirTitulo } from '../layout.js';
import { carregarEstilos, obterUnidades, obterCategorias, siglaUnidade, mensagemErro } from './ocorrencias-comum.js';

let raiz = null;
let utilizador = null;
let categorias = [];
let unidades = [];
let ponto = null;            // { lat, lng } escolhido no mapa
let mapa = null;
let marcador = null;
let destinoMexido = false;   // o utilizador escolheu o destino à mão → a categoria já não o muda
let aEnviar = false;

export async function render(contentor) {
  raiz = contentor;
  utilizador = obterUtilizador() || {};
  ponto = null; mapa = null; marcador = null; destinoMexido = false; aEnviar = false;
  await carregarEstilos();
  carregando(contentor, 'A preparar o formulário…');
  try {
    [categorias, unidades] = await Promise.all([obterCategorias(), obterUnidades()]);
  } catch (erro) {
    if (raiz) erroCarregamento(contentor, erro, () => render(contentor));
    return;
  }
  if (!raiz) return;
  desenhar();
}

export function destruir() {
  raiz = null;
  mapa = null;
}

// Papel de quem regista → textos, botões e valores por omissão
function papel() {
  const p = utilizador.permissoes || {};
  if (p.protecao_civil) return 'pc';
  if (p.receber_queixas) return 'recetor';
  return 'chefe';
}

function canalPorOmissao() {
  const tipo = papel();
  if (tipo === 'pc') return 'protecao_civil';
  if (tipo === 'chefe') return 'interno';
  return utilizador.unidade?.sigla === 'GM' ? 'portal_queixa' : 'presencial';
}

// ---------------------------------------------------------------------------------
// Formulário
// ---------------------------------------------------------------------------------
function desenhar() {
  const tipo = papel();
  const recetor = tipo === 'recetor';
  const minhaSigla = utilizador.unidade?.sigla || '';
  const titulo = recetor ? 'Registar queixa' : 'Nova ocorrência';
  definirTitulo(titulo);

  // Categorias agrupadas (optgroup por "grupo")
  const grupos = [];
  for (const c of categorias) {
    let g = grupos.find((x) => x.nome === c.grupo);
    if (!g) { g = { nome: c.grupo, itens: [] }; grupos.push(g); }
    g.itens.push(c);
  }
  // Unidades de destino (agrupadas por divisão); a própria unidade recetora não faz sentido
  const opcoesDestino = opcoesUnidades(unidades, { excluir: recetor ? [utilizador.unidade?.id] : [] });
  const gruposDestino = [];
  for (const o of opcoesDestino) {
    let g = gruposDestino.find((x) => x.nome === o.grupo);
    if (!g) { g = { nome: o.grupo, opcoes: [] }; gruposDestino.push(g); }
    g.opcoes.push(o);
  }
  const textoSemDestino = recetor ? '— Fica na triagem (encaminhar mais tarde)'
    : tipo === 'pc' ? 'Serviço Municipal de Proteção Civil (SMPC)' : `A minha unidade (${minhaSigla})`;

  const subtitulo = recetor
    ? `Queixa registada no atendimento (${minhaSigla}). Fica na triagem ou segue já para a unidade responsável.`
    : tipo === 'pc'
      ? 'Ocorrência de Proteção Civil (PC-…). Pode ser encaminhada para a unidade que vai intervir.'
      : 'Ocorrência interna detetada pelos serviços. Fica na sua unidade ou segue para a unidade responsável.';

  raiz.innerHTML = html`
    <div class="oc-nova">
      <div class="cabecalho-pagina">
        <div>
          <h2 class="titulo-pagina">${titulo}</h2>
          <p class="texto-suave">${subtitulo}</p>
        </div>
        <div class="cabecalho-pagina-acoes">
          <a class="btn btn-secundario" href="#/ocorrencias">${icone('seta-esquerda', 16)}Voltar à lista</a>
        </div>
      </div>

      <form class="formulario grelha-principal oc-nova-form" novalidate>
        <div class="coluna-principal">
          <section class="cartao">
            <div class="cartao-cabecalho"><div>
              <h3 class="cartao-titulo"><span class="oc-passo">1</span>O que aconteceu?</h3>
              <p class="cartao-subtitulo">A categoria indica a unidade responsável segundo o organograma.</p>
            </div></div>
            <div class="form-grelha">
              <div class="campo" data-campo="categoria_id">
                <label class="campo-rotulo" for="nova-categoria">Categoria</label>
                <select class="controlo" id="nova-categoria" name="categoria_id">
                  <option value="">Selecione a categoria…</option>
                  ${grupos.map((g) => html`<optgroup label="${g.nome}">${g.itens.map((c) => html`<option value="${c.id}">${c.nome}</option>`)}</optgroup>`)}
                </select>
                <div class="oc-sugestao oculto" aria-live="polite"></div>
                <p class="campo-erro oculto"></p>
              </div>
              <div class="campo" data-campo="assunto">
                <label class="campo-rotulo" for="nova-assunto">Assunto <span class="obrigatorio" aria-hidden="true">*</span></label>
                <input class="controlo" id="nova-assunto" name="assunto" maxlength="200" required aria-required="true"
                  placeholder="Resumo numa frase — ex.: Cano de esgoto partido junto à escola" autocomplete="off">
                <p class="campo-erro oculto"></p>
              </div>
              <div class="campo" data-campo="descricao">
                <label class="campo-rotulo" for="nova-descricao">Descrição <span class="obrigatorio" aria-hidden="true">*</span></label>
                <textarea class="controlo" id="nova-descricao" name="descricao" rows="5" maxlength="4000" required aria-required="true"
                  placeholder="O que foi observado, desde quando, se há risco para pessoas ou bens…"></textarea>
                <p class="campo-erro oculto"></p>
              </div>
            </div>
          </section>

          <section class="cartao">
            <div class="cartao-cabecalho"><div>
              <h3 class="cartao-titulo"><span class="oc-passo">2</span>Onde?</h3>
              <p class="cartao-subtitulo">Morada e freguesia. Opcionalmente, clique no mapa para marcar o local exato.</p>
            </div></div>
            <div class="form-grelha">
              <div class="campo metade" data-campo="morada">
                <label class="campo-rotulo" for="nova-morada">Morada / local</label>
                <input class="controlo" id="nova-morada" name="morada" maxlength="300" placeholder="Ex.: Rua Almirante Cândido dos Reis, 45" autocomplete="off">
                <p class="campo-erro oculto"></p>
              </div>
              <div class="campo metade" data-campo="freguesia">
                <label class="campo-rotulo" for="nova-freguesia">Freguesia</label>
                <select class="controlo" id="nova-freguesia" name="freguesia">
                  <option value="">Selecione a freguesia…</option>
                  ${lista('freguesias').map((f) => html`<option value="${f.nome}" title="${f.nome}">${f.nome_curto || nomeCurtoFreguesia(f.nome)}${f.zona ? ` (zona ${f.zona})` : ''}</option>`)}
                </select>
                <p class="campo-erro oculto"></p>
              </div>
              <div class="campo">
                <div class="oc-mapa-escolha mapa"></div>
                <div class="oc-coordenadas texto-pequeno">
                  ${icone('mapa-pin', 14)}<span class="oc-coordenadas-texto">Nenhum ponto marcado — clique no mapa para indicar o local.</span>
                  <button type="button" class="link-botao oculto" data-limpar-ponto>Remover ponto</button>
                </div>
              </div>
            </div>
          </section>

          <section class="cartao">
            <div class="cartao-cabecalho"><div>
              <h3 class="cartao-titulo"><span class="oc-passo">3</span>${recetor ? 'Munícipe' : 'Quem comunicou (opcional)'}</h3>
              <p class="cartao-subtitulo">${recetor ? 'Dados para dar resposta à queixa.' : 'Preencha se a situação foi comunicada por alguém de fora dos serviços.'}</p>
            </div></div>
            <div class="form-grelha">
              <div class="campo metade" data-campo="canal">
                <label class="campo-rotulo" for="nova-canal">Canal de entrada</label>
                <select class="controlo" id="nova-canal" name="canal">
                  ${lista('canais').map((c) => html`<option value="${c.chave}">${c.rotulo}</option>`)}
                </select>
              </div>
              <div class="campo metade" data-campo="municipe_nome">
                <label class="campo-rotulo" for="nova-municipe">Nome do munícipe</label>
                <input class="controlo" id="nova-municipe" name="municipe_nome" maxlength="150" autocomplete="off" placeholder="Nome e apelido">
              </div>
              <div class="campo metade" data-campo="municipe_contacto">
                <label class="campo-rotulo" for="nova-contacto">Contacto</label>
                <input class="controlo" id="nova-contacto" name="municipe_contacto" maxlength="100" autocomplete="off" placeholder="Telemóvel ou e-mail">
                <p class="campo-erro oculto"></p>
              </div>
              <div class="campo metade oc-rgpd">
                <p class="texto-pequeno texto-suave">${icone('cadeado', 14)}<span><strong>RGPD:</strong> estes dados são usados apenas para responder ao munícipe sobre esta participação e não são partilhados.</span></p>
              </div>
            </div>
          </section>
        </div>

        <aside class="coluna-lateral">
          <section class="cartao oc-nova-envio">
            <div class="cartao-cabecalho"><div>
              <h3 class="cartao-titulo">${icone('enviar', 18)}${recetor ? 'Encaminhamento' : 'Registo'}</h3>
              <p class="cartao-subtitulo">${recetor ? 'Para onde segue a queixa e com que prioridade.' : 'Unidade responsável e prioridade.'}</p>
            </div></div>
            <div class="form-grelha">
              <div class="campo" data-campo="prioridade">
                <span class="campo-rotulo" id="nova-prioridade-rotulo">Prioridade</span>
                <div class="opcoes-radio cartoes oc-prioridades" role="radiogroup" aria-labelledby="nova-prioridade-rotulo">
                  ${lista('prioridades').map((x) => html`<label class="opcao-radio" style="--opcao-cor:${x.cor}"${x.descricao ? html` title="${x.descricao}"` : ''}>
                    <input type="radio" name="prioridade" value="${x.chave}"${x.chave === 'normal' ? html` checked` : ''}>
                    <span class="opcao-texto"><span class="opcao-rotulo">${x.chave === 'urgente' ? icone('raio', 13) : ''}${x.rotulo}</span></span>
                  </label>`)}
                </div>
              </div>
              <div class="campo" data-campo="unidade_destino_id">
                <label class="campo-rotulo" for="nova-destino">${recetor ? 'Encaminhar para' : 'Unidade responsável'}</label>
                <select class="controlo" id="nova-destino" name="unidade_destino_id">
                  <option value="">${textoSemDestino}</option>
                  ${gruposDestino.map((g) => html`<optgroup label="${g.nome}">${g.opcoes.map((o) => html`<option value="${o.valor}" title="${o.titulo || o.rotulo}">${o.rotulo}</option>`)}</optgroup>`)}
                </select>
                <p class="campo-ajuda oc-destino-ajuda">${recetor ? 'Escolha a unidade que vai tratar a queixa. A sugestão vem da categoria.' : 'Por omissão fica na sua unidade.'}</p>
                <p class="campo-erro oculto"></p>
              </div>
              <div class="campo" data-campo="mensagem">
                <label class="campo-rotulo" for="nova-mensagem">Mensagem para a unidade <span class="texto-fraco">(opcional)</span></label>
                <textarea class="controlo" id="nova-mensagem" name="mensagem" rows="2" maxlength="1000" placeholder="Ex.: Munícipe refere cheiro intenso; zona escolar."></textarea>
              </div>
            </div>
            <div class="oc-nova-erro banner banner-perigo oculto" role="alert"></div>
            <div class="oc-nova-botoes">
              ${recetor ? html`
                <button type="submit" class="btn btn-primario btn-grande largura-total" data-modo="encaminhar">${icone('enviar', 16)}Registar e encaminhar</button>
                <button type="button" class="btn btn-secundario largura-total" data-modo="registar">${icone('check', 16)}Registar (fica na triagem)</button>`
              : html`<button type="submit" class="btn btn-primario btn-grande largura-total" data-modo="criar">${icone('plus', 16)}Criar ocorrência</button>`}
              <a class="btn btn-fantasma largura-total" href="#/ocorrencias">Cancelar</a>
            </div>
          </section>
        </aside>
      </form>
    </div>`;

  raiz.querySelector('[name="canal"]').value = canalPorOmissao();
  ligarEventos();
  iniciarMapa();
}

function ligarEventos() {
  const form = raiz.querySelector('form');
  const $ = (s) => form.querySelector(s);

  $('[name="categoria_id"]').addEventListener('change', aplicarCategoria);
  $('[name="unidade_destino_id"]').addEventListener('change', () => { destinoMexido = true; limparErro('unidade_destino_id'); });
  $('[name="freguesia"]').addEventListener('change', (ev) => {
    // sem ponto marcado, o mapa vai até ao centro da freguesia escolhida
    const f = item('freguesias', ev.target.value);
    if (f && !ponto && mapa) mapa.setView([f.latitude, f.longitude], 14);
  });
  // ao escrever, o erro do campo desaparece
  form.addEventListener('input', (ev) => { if (ev.target.name) limparErro(ev.target.name); });
  $('[data-limpar-ponto]').addEventListener('click', () => definirPonto(null));

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const modo = ev.submitter?.dataset.modo || (papel() === 'recetor' ? 'encaminhar' : 'criar');
    submeter(modo);
  });
  form.querySelector('[data-modo="registar"]')?.addEventListener('click', () => submeter('registar'));
}

// A categoria escolhida sugere a unidade responsável e a prioridade
function aplicarCategoria() {
  const form = raiz.querySelector('form');
  const id = Number(form.querySelector('[name="categoria_id"]').value);
  const c = categorias.find((x) => x.id === id);
  const caixa = form.querySelector('.oc-sugestao');
  const recetor = papel() === 'recetor';

  if (!c) { caixa.classList.add('oculto'); caixa.innerHTML = ''; return; }

  if (c.prioridade_sugerida) {
    const radio = form.querySelector(`input[name="prioridade"][value="${CSS.escape(c.prioridade_sugerida)}"]`);
    if (radio) radio.checked = true;
  }

  const destino = form.querySelector('[name="unidade_destino_id"]');
  if (c.entidade_externa) {
    caixa.className = 'oc-sugestao aviso';
    caixa.innerHTML = html`${icone('alerta-triangulo', 16)}<span><strong>Competência de entidade externa: ${c.entidade_externa}.</strong>
      Registe a queixa e informe o munícipe do contacto adequado — depois pode arquivá-la com esse motivo.</span>`;
    if (!destinoMexido && recetor) destino.value = '';
  } else if (c.unidade_sugerida_id) {
    const u = unidades.find((x) => x.id === c.unidade_sugerida_id);
    caixa.className = 'oc-sugestao';
    caixa.innerHTML = html`${icone('check-circle', 16)}<span>Unidade responsável sugerida:</span>
      ${siglaUnidade(c.unidade_sugerida_sigla, unidades)}<span class="oc-sugestao-nome">${u?.nome || ''}</span>
      <span class="texto-fraco">· prioridade ${rotulo('prioridades', c.prioridade_sugerida).toLowerCase()}</span>`;
    // o "Encaminhar para" passa a ser a sugestão (exceto se a pessoa já escolheu outro)
    const existe = [...destino.options].some((o) => o.value === String(c.unidade_sugerida_id));
    if (!destinoMexido && existe) {
      destino.value = String(c.unidade_sugerida_id);
      limparErro('unidade_destino_id');
    }
  } else {
    caixa.className = 'oculto';
  }
  marcarSugestaoNoDestino(c);
}

// Acrescenta "★ sugerida" à opção sugerida no select de destino
function marcarSugestaoNoDestino(c) {
  const destino = raiz.querySelector('[name="unidade_destino_id"]');
  for (const o of destino.options) {
    o.textContent = o.textContent.replace(/\s+★ sugerida$/, '');
    if (c?.unidade_sugerida_id && o.value === String(c.unidade_sugerida_id)) o.textContent += '  ★ sugerida';
  }
}

// ---------------------------------------------------------------------------------
// Mapa (opcional): clique define o ponto
// ---------------------------------------------------------------------------------
async function iniciarMapa() {
  const elemento = raiz.querySelector('.oc-mapa-escolha');
  try {
    mapa = await criarMapa(elemento, { zoom: 13, aoClicar: (lat, lng) => definirPonto({ lat, lng }) });
  } catch {
    elemento.innerHTML = html`<div class="mapa-indisponivel">${icone('wifi-off', 18)}Mapa indisponível</div>`;
  }
}

function definirPonto(novo) {
  ponto = novo;
  marcador?.remove();
  marcador = null;
  const texto = raiz.querySelector('.oc-coordenadas-texto');
  const limpar = raiz.querySelector('[data-limpar-ponto]');
  if (ponto && mapa) {
    marcador = marcadorMapa(mapa, ponto.lat, ponto.lng, { cor: '#dc2626', raio: 9, titulo: 'Local da ocorrência' });
    texto.textContent = `Local marcado: lat. ${formatarNumero(ponto.lat, 5)} · long. ${formatarNumero(ponto.lng, 5)}`;
    limpar.classList.remove('oculto');
    // sem freguesia escolhida → sugere a freguesia cujo centro está mais perto
    const sel = raiz.querySelector('[name="freguesia"]');
    if (!sel.value) {
      const maisPerto = lista('freguesias')
        .map((f) => ({ f, d: (f.latitude - ponto.lat) ** 2 + (f.longitude - ponto.lng) ** 2 }))
        .sort((a, b) => a.d - b.d)[0];
      if (maisPerto) sel.value = maisPerto.f.nome;
    }
  } else {
    texto.textContent = 'Nenhum ponto marcado — clique no mapa para indicar o local.';
    limpar.classList.add('oculto');
  }
}

// ---------------------------------------------------------------------------------
// Validação e envio
// ---------------------------------------------------------------------------------
function mostrarErro(nome, mensagem) {
  const campo = raiz.querySelector(`[data-campo="${nome}"]`);
  if (!campo) return;
  campo.classList.add('com-erro');
  const p = campo.querySelector('.campo-erro');
  if (p) { p.textContent = mensagem; p.classList.remove('oculto'); }
}

function limparErro(nome) {
  const campo = raiz?.querySelector(`[data-campo="${nome}"]`);
  if (!campo) return;
  campo.classList.remove('com-erro');
  campo.querySelector('.campo-erro')?.classList.add('oculto');
}

function lerValores() {
  const form = raiz.querySelector('form');
  const v = (nome) => (form.querySelector(`[name="${nome}"]`)?.value || '').trim() || null;
  return {
    categoria_id: v('categoria_id') ? Number(v('categoria_id')) : null,
    assunto: v('assunto'),
    descricao: v('descricao'),
    morada: v('morada'),
    freguesia: v('freguesia'),
    latitude: ponto ? Number(ponto.lat.toFixed(6)) : null,
    longitude: ponto ? Number(ponto.lng.toFixed(6)) : null,
    prioridade: form.querySelector('input[name="prioridade"]:checked')?.value || 'normal',
    canal: v('canal'),
    municipe_nome: v('municipe_nome'),
    municipe_contacto: v('municipe_contacto'),
    unidade_destino_id: v('unidade_destino_id') ? Number(v('unidade_destino_id')) : null,
    mensagem: v('mensagem'),
  };
}

function validar(valores, modo) {
  const erros = [];
  if (!valores.assunto) erros.push(['assunto', 'Escreva o assunto (uma frase curta).']);
  if (!valores.descricao) erros.push(['descricao', 'Descreva a situação.']);
  if (modo === 'encaminhar' && !valores.unidade_destino_id) erros.push(['unidade_destino_id', 'Escolha a unidade para onde encaminhar (ou use «Registar»).']);
  const c = valores.municipe_contacto;
  if (c && !(/@.+\./.test(c) || (c.replace(/\D/g, '').length >= 9 && /^[\d\s+().-]+$/.test(c)))) {
    erros.push(['municipe_contacto', 'Indique um telefone (9 dígitos) ou um e-mail válido.']);
  }
  return erros;
}

async function submeter(modo) {
  if (aEnviar) return;
  const form = raiz.querySelector('form');
  const caixaErro = form.querySelector('.oc-nova-erro');
  caixaErro.classList.add('oculto');
  ['assunto', 'descricao', 'unidade_destino_id', 'municipe_contacto'].forEach(limparErro);

  const valores = lerValores();
  const erros = validar(valores, modo);
  if (erros.length) {
    erros.forEach(([nome, msg]) => mostrarErro(nome, msg));
    form.querySelector(`[data-campo="${erros[0][0]}"] .controlo`)?.focus();
    return;
  }

  // "Registar" (atendimento): fica na triagem, sem destino
  const corpo = { ...valores };
  if (modo === 'registar') { corpo.unidade_destino_id = null; corpo.mensagem = null; }
  Object.keys(corpo).forEach((k) => corpo[k] == null && delete corpo[k]);

  const botoes = form.querySelectorAll('.oc-nova-botoes .btn');
  const botao = form.querySelector(`[data-modo="${modo}"]`);
  aEnviar = true;
  botoes.forEach((b) => { b.disabled = true; });
  botao?.classList.add('a-carregar');
  try {
    const oc = await api('/ocorrencias', { metodo: 'POST', corpo });
    const recetor = papel() === 'recetor';
    const encaminhada = oc.estado === 'encaminhada' && oc.unidade_atual_sigla !== oc.unidade_origem_sigla;
    toast({
      tipo: 'sucesso',
      titulo: recetor ? `Queixa ${oc.numero} registada` : `Ocorrência ${oc.numero} criada`,
      mensagem: encaminhada ? `Encaminhada para ${oc.unidade_atual_sigla}. A chefia da unidade foi notificada.`
        : oc.estado === 'registada' ? 'Ficou na triagem, à espera de encaminhamento.' : `Está na unidade ${oc.unidade_atual_sigla}.`,
    });
    atualizarContadores();
    location.hash = `#/ocorrencias/${oc.id}`;
  } catch (erro) {
    if (!raiz) return;
    caixaErro.innerHTML = html`${icone('alerta-circulo', 16)}<span>${mensagemErro(erro)}</span>`;
    caixaErro.classList.remove('oculto');
    toast({ tipo: 'erro', titulo: 'Não foi possível registar', mensagem: mensagemErro(erro) });
  } finally {
    aEnviar = false;
    if (raiz) {
      botoes.forEach((b) => { b.disabled = false; });
      botao?.classList.remove('a-carregar');
    }
  }
}
