// =====================================================================================
// paginas/login.js — ecrã de entrada (#/login)
// -------------------------------------------------------------------------------------
// Fluxo pedido pelo aluno: 1) escolher a UNIDADE ORGÂNICA → 2) escolher a ABA do perfil
// (Chefe de Divisão / Chefe de Unidade / Trabalhador...) → escolher o NOME na lista → SENHA.
// A estrutura (unidades, abas e pessoas) vem de GET /api/login/estrutura (rota pública).
// O passo 2 fica no endereço (#/login?unidade=8) para o botão "Retroceder" do browser voltar
// à lista de unidades.
// Foco: cada passo põe o foco no primeiro campo útil (pesquisa → nome → senha), mas nunca o
// tira a quem já começou a usar a página (focarSeLivre); com as setas ← → muda-se de aba e o
// foco fica na aba.
// Ao entrar, as constantes voltam a ser pedidas: o servidor pode ter sido reiniciado com outros
// módulos (CMM_MODULOS) desde que a página foi aberta, e o menu depende deles.
// =====================================================================================
import { api } from '../api.js';
import { guardarSessao } from '../sessao.js';
import { item, carregarConstantes } from '../constantes.js';
import {
  html, icone, sigla, etiqueta, estadoVazio, erroCarregamento, carregando,
  podeInstalar, instalar, aoMudarInstalacao, pedirPermissaoNotificacoes, aoSairDaPagina,
} from '../ui.js';
import { navegar, destinoAposLogin } from '../router.js';

// Senhas de demonstração por perfil (spec 00 §4) — mostradas na dica "Senhas de demonstração"
const SENHAS_DEMO = {
  chefe_divisao: 'chefe123', coordenador_gabinete: 'chefe123', direcao_smas: 'chefe123',
  chefe_unidade: 'unidade123', encarregado_smas: 'unidade123',
  trabalhador: 'trab123', tecnico_pc: 'trab123',
  presidente: 'presidente123', vereador: 'vereador123', coordenador_pc: 'coord123',
};
const PERFIS_PC = ['presidente', 'vereador', 'coordenador_pc', 'tecnico_pc'];
const CHAVE_ULTIMO = 'cmm.ultimo_login';      // { unidade_id, perfil, funcionario_id } — só para pré-selecionar

let estrutura = null;       // cache da estrutura (não muda durante a sessão)
let raiz = null;            // contentor da página
let entradaAtual = null;    // unidade escolhida no passo 2
let abaAtual = null;        // perfil (aba) escolhido

const semAcentos = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function lerUltimo() {
  try { return JSON.parse(localStorage.getItem(CHAVE_ULTIMO)) || {}; } catch { return {}; }
}

function ehProtecaoCivil(entrada) {
  return entrada?.sigla === 'SMPC' || (entrada?.abas || []).some((a) => PERFIS_PC.includes(a.perfil));
}

function todasEntradas() {
  return (estrutura?.grupos || []).flatMap((g) => g.entradas || []);
}

// Foco automático num passo acabado de desenhar. Vai um instante depois, e só se o foco ainda
// estiver "livre" (no <body>): se entretanto a pessoa já clicou numa aba, escolheu o nome ou
// começou a escrever a senha, fica onde ela o pôs. (Antes, um foco atrasado podia chegar a meio
// da senha: as teclas seguintes iam para a lista dos nomes e o servidor recebia uma senha
// incompleta — ou até outra pessoa, pela pesquisa por letras da lista.)
function focarSeLivre(campo) {
  setTimeout(() => {
    const ativo = document.activeElement;
    if (!campo?.isConnected || (ativo && ativo !== document.body)) return;
    campo.focus({ preventScroll: true });
  }, 30);
}

// =====================================================================================
// Página
// =====================================================================================

export async function render(contentor, params) {
  raiz = contentor;
  contentor.innerHTML = html`
    <div class="login">
      <aside class="login-marca">
        <div class="lm-topo">
          <img src="/icons/emblema.svg" alt="Emblema da Consola CMM" width="52" height="52">
          <div class="lm-topo-texto"><strong>Consola CMM</strong><span>Simulação · Município do Montijo</span></div>
        </div>
        <div class="lm-centro">
          <span class="lm-sobretitulo">Consola interna dos serviços</span>
          <h1 class="lm-titulo">Consola de Serviços Municipais</h1>
          <p class="lm-subtitulo">Da queixa do munícipe à equipa no terreno — tudo acompanhado num só lugar.</p>
          <ul class="lm-pontos">
            <li><span class="lm-ponto-icone">${icone('caixa', 20)}</span>
              <span><strong>Queixas e ocorrências</strong><span>Do Portal da Queixa à unidade responsável e à equipa enviada.</span></span></li>
            <li><span class="lm-ponto-icone">${icone('users', 20)}</span>
              <span><strong>Equipas e assiduidade</strong><span>Quem está ao serviço, no terreno, de férias ou ausente.</span></span></li>
            <li><span class="lm-ponto-icone">${icone('escudo-alerta', 20)}</span>
              <span><strong>Proteção Civil</strong><span>Avisos à população e sala de operações municipal.</span></span></li>
          </ul>
        </div>
        <div class="lm-rodape">
          <span class="tag-simulacao">${icone('info', 14)}Projeto escolar — simulação</span>
          <p>Pessoas e dados fictícios. Estrutura orgânica real (Regulamento n.º 308/2024 — Unidades Flexíveis do Município do Montijo).</p>
        </div>
        <svg class="lm-ondas" viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 60 q 50 -34 100 0 t 100 0 t 100 0 t 100 0 t 100 0 t 100 0" />
          <path d="M0 92 q 50 -24 100 0 t 100 0 t 100 0 t 100 0 t 100 0 t 100 0" />
        </svg>
      </aside>
      <section class="login-area">
        <div class="login-conteudo"></div>
        <footer class="login-rodape">
          <p>Projeto escolar (PAP) — simulação. Não é um sistema oficial do Município do Montijo.</p>
          <button type="button" class="btn btn-secundario btn-pequeno botao-instalar oculto">${icone('instalar', 16)}Instalar aplicação</button>
        </footer>
      </section>
    </div>`;

  // Botão "Instalar aplicação" (só aparece quando o browser o permite)
  const botaoInstalar = contentor.querySelector('.botao-instalar');
  const atualizarInstalar = () => botaoInstalar.classList.toggle('oculto', !podeInstalar());
  atualizarInstalar();
  aoSairDaPagina(aoMudarInstalacao(atualizarInstalar));
  botaoInstalar.addEventListener('click', () => instalar());

  if (await carregarEstrutura()) mostrarPasso(params?.query?.unidade);
}

// Mudança só da query (#/login ↔ #/login?unidade=8): troca o passo sem redesenhar o painel esquerdo
export function aoMudarParametros(params) {
  if (!estrutura) return render(raiz, params);
  mostrarPasso(params?.query?.unidade);
}

export function destruir() {
  raiz = null;
  entradaAtual = null;
}

// Pede a estrutura ao servidor (uma vez). Devolve true se ficou disponível.
async function carregarEstrutura() {
  if (estrutura) return true;
  const area = raiz.querySelector('.login-conteudo');
  carregando(area, 'A carregar as unidades orgânicas…');
  try {
    estrutura = await api('/login/estrutura');
    return true;
  } catch (erro) {
    // O erro aparece dentro do painel da direita (o painel da esquerda continua visível)
    erroCarregamento(area, erro, async () => {
      if (await carregarEstrutura()) mostrarPasso(new URLSearchParams(location.hash.split('?')[1] || '').get('unidade'));
    });
    return false;
  }
}

function mostrarPasso(unidadeId) {
  if (!raiz || !estrutura) return;
  const entrada = unidadeId ? todasEntradas().find((e) => String(e.unidade_id) === String(unidadeId)) : null;
  window.scrollTo(0, 0);
  if (entrada) desenharPasso2(entrada);
  else desenharPasso1();
}

// =====================================================================================
// Passo 1 — escolher a unidade orgânica
// =====================================================================================

function htmlCartaoUnidade(e) {
  const pessoas = (e.abas || []).reduce((n, a) => n + (a.pessoas?.length || 0), 0);
  const pc = ehProtecaoCivil(e);
  const niveis = (e.abas || []).length;
  return html`<button type="button" class="cartao-unidade${pc ? ' pc' : ''}" data-unidade="${e.unidade_id}" style="--unidade-cor:${/^#[0-9a-f]{3,8}$/i.test(e.cor || '') ? e.cor : '#0e4f86'}">
    <span class="cu-topo">
      ${sigla(e.sigla, e.cor || '#0e4f86')}
      <span class="cu-etiquetas">
        ${pc ? etiqueta('Proteção Civil', { icone: 'escudo-alerta', cor: '#e8590c' }) : ''}
        ${!pc && niveis >= 3 ? etiqueta(`${niveis} perfis`, { icone: 'users' }) : ''}
      </span>
    </span>
    <span class="cu-nome">${e.nome}</span>
    ${e.descricao ? html`<span class="cu-descricao">${e.descricao}</span>` : ''}
    <span class="cu-rodape">
      <span class="cu-pessoas">${icone('user', 14)}${pessoas} ${pessoas === 1 ? 'trabalhador' : 'trabalhadores'}</span>
      <span class="cu-seta">${icone('seta-direita', 16)}</span>
    </span>
  </button>`;
}

function desenharPasso1() {
  entradaAtual = null;
  const area = raiz.querySelector('.login-conteudo');
  const grupos = estrutura.grupos || [];
  area.innerHTML = html`
    <div class="login-passo passo-1">
      <div class="login-cabecalho">
        <p class="login-etapa"><span class="etapa-numero">1</span>Passo 1 de 2</p>
        <h2 class="login-titulo">Selecione a sua unidade orgânica</h2>
        <p class="login-texto">Escolha o serviço onde trabalha. A seguir, indique o seu perfil, o seu nome e a sua senha.</p>
      </div>
      <label class="pesquisa login-pesquisa">
        ${icone('pesquisa', 18)}
        <input type="search" class="controlo" placeholder="Pesquisar por sigla, unidade ou nome do trabalhador…" aria-label="Pesquisar unidade orgânica" autocomplete="off">
      </label>
      <div class="login-grupos">
        ${grupos.map((g) => html`<section class="login-grupo" data-grupo="${g.id}">
          <h3 class="login-grupo-titulo">${g.titulo}<span class="login-grupo-contagem">${(g.entradas || []).length}</span></h3>
          <div class="grelha-unidades">${(g.entradas || []).map(htmlCartaoUnidade)}</div>
        </section>`)}
      </div>
      <div class="login-sem-resultados oculto">${estadoVazio({ icone: 'pesquisa', titulo: 'Nenhuma unidade encontrada', texto: 'Experimente pesquisar pela sigla (ex.: SMAS, DPTU) ou pelo seu nome.' })}</div>
    </div>`;

  area.querySelectorAll('.cartao-unidade').forEach((c) => c.addEventListener('click', () => {
    navegar(`#/login?unidade=${c.dataset.unidade}`);
  }));

  // Pesquisa: sigla, nome, descrição, subunidades e nomes das pessoas
  const entradas = todasEntradas();
  const pesquisa = area.querySelector('.login-pesquisa input');
  pesquisa.addEventListener('input', () => {
    const termo = semAcentos(pesquisa.value.trim());
    let visiveis = 0;
    area.querySelectorAll('.login-grupo').forEach((sec) => {
      let noGrupo = 0;
      sec.querySelectorAll('.cartao-unidade').forEach((cartao) => {
        const e = entradas.find((x) => String(x.unidade_id) === cartao.dataset.unidade);
        const texto = semAcentos([
          e.sigla, e.nome, e.descricao,
          ...(e.subunidades || []).flatMap((s) => [s.sigla, s.nome]),
          ...(e.abas || []).flatMap((a) => (a.pessoas || []).map((p) => p.nome)),
        ].join(' '));
        const mostra = !termo || texto.includes(termo);
        cartao.classList.toggle('oculto', !mostra);
        if (mostra) noGrupo++;
      });
      sec.classList.toggle('oculto', noGrupo === 0);
      visiveis += noGrupo;
    });
    area.querySelector('.login-sem-resultados').classList.toggle('oculto', visiveis > 0);
  });
  // Enter na pesquisa com um único resultado → abre essa unidade
  pesquisa.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    const visiveis = [...area.querySelectorAll('.cartao-unidade:not(.oculto)')].filter((c) => !c.closest('.login-grupo.oculto'));
    if (visiveis.length === 1) visiveis[0].click();
  });
  focarSeLivre(pesquisa);
}

// =====================================================================================
// Passo 2 — aba (perfil), trabalhador(a) e senha
// =====================================================================================

function desenharPasso2(entrada) {
  entradaAtual = entrada;
  const pc = ehProtecaoCivil(entrada);
  const ultimo = lerUltimo();
  const abasEntrada = entrada.abas || [];
  abaAtual = (String(ultimo.unidade_id) === String(entrada.unidade_id) && abasEntrada.find((a) => a.perfil === ultimo.perfil)?.perfil)
    || abasEntrada[0]?.perfil || null;

  const area = raiz.querySelector('.login-conteudo');
  area.innerHTML = html`
    <div class="login-passo passo-2${pc ? ' pc' : ''}">
      <a href="#/login" class="link-voltar">${icone('seta-esquerda', 16)}Escolher outra unidade</a>
      <p class="login-etapa"><span class="etapa-numero">2</span>Passo 2 de 2</p>
      <div class="unidade-cabecalho">
        ${sigla(entrada.sigla, entrada.cor || '#0e4f86', { grande: true })}
        <div class="unidade-cabecalho-texto">
          <h2 class="login-titulo">${entrada.nome}</h2>
          ${entrada.descricao ? html`<p class="login-texto">${entrada.descricao}</p>` : ''}
        </div>
      </div>
      ${(entrada.subunidades || []).length ? html`<div class="subunidades">
        <span class="subunidades-rotulo">Inclui</span>
        ${entrada.subunidades.map((s) => html`<span class="subunidade" title="${s.sigla} — ${s.nome}"><strong>${s.sigla}</strong>${
          entrada.subunidades.length <= 4 ? html`<span class="subunidade-nome">${s.nome}</span>` : ''}</span>`)}
      </div>` : ''}
      ${pc ? html`<p class="aviso-pc">${icone('escudo-alerta', 16)}<span>Perfis com os cargos previstos na Lei de Bases da Proteção Civil e na Lei n.º 65/2007. Todas as ações neste serviço são <strong>EXERCÍCIO</strong>.</span></p>` : ''}
      <div class="abas-login colunas-${Math.min(abasEntrada.length, 4)}" role="tablist" aria-label="Perfil de acesso">
        ${abasEntrada.map((a) => html`<button type="button" role="tab" class="aba-login" data-perfil="${a.perfil}" aria-selected="${a.perfil === abaAtual}" tabindex="${a.perfil === abaAtual ? 0 : -1}">
          <span class="aba-login-rotulo">${a.rotulo}</span>
          ${pc && a.descricao ? html`<span class="aba-login-sub">${a.descricao}</span>` : ''}
        </button>`)}
      </div>
      <form class="form-login" novalidate></form>
      <details class="dica-demo">
        <summary>${icone('chave', 15)}Senhas de demonstração</summary>
        <ul>${abasEntrada.map((a) => html`<li><span>${a.rotulo}</span><code>${SENHAS_DEMO[a.perfil] || '—'}</code></li>`)}</ul>
        <p>Contas fictícias criadas para a demonstração do projeto.</p>
      </details>
    </div>`;

  const barra = area.querySelector('.abas-login');
  barra.addEventListener('click', (ev) => {
    const b = ev.target.closest('.aba-login');
    if (b) selecionarAba(b.dataset.perfil, true);
  });
  // Setas ← → para mudar de aba (acessibilidade)
  barra.addEventListener('keydown', (ev) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(ev.key)) return;
    const lista = abasEntrada.map((a) => a.perfil);
    const i = lista.indexOf(abaAtual);
    const novo = lista[(i + (ev.key === 'ArrowRight' ? 1 : -1) + lista.length) % lista.length];
    selecionarAba(novo, false);
    barra.querySelector(`[data-perfil="${novo}"]`)?.focus();
  });

  focarSeLivre(desenharFormulario());
}

// Mudar de aba: com o rato (focarCampo) o foco segue já para o formulário; com as setas fica
// na aba, para a seta seguinte continuar a mudar de aba (e não a pessoa escolhida na lista).
function selecionarAba(perfil, focarCampo) {
  if (!perfil || perfil === abaAtual) return;
  abaAtual = perfil;
  raiz.querySelectorAll('.aba-login').forEach((b) => {
    const ativa = b.dataset.perfil === perfil;
    b.setAttribute('aria-selected', String(ativa));
    b.tabIndex = ativa ? 0 : -1;
  });
  const campo = desenharFormulario();
  if (focarCampo) campo?.focus();
}

// Desenha o formulário da aba escolhida e devolve o campo onde a pessoa continua (quem chama
// é que decide se lhe dá o foco: ver desenharPasso2 e selecionarAba).
function desenharFormulario() {
  const form = raiz.querySelector('.form-login');
  const aba = (entradaAtual.abas || []).find((a) => a.perfil === abaAtual);
  if (!aba) {
    form.innerHTML = estadoVazio({ icone: 'users', titulo: 'Sem perfis disponíveis', compacto: true });
    return null;
  }
  const pc = ehProtecaoCivil(entradaAtual);
  const pessoas = aba.pessoas || [];
  const ultimo = lerUltimo();
  const preSelecionado = pessoas.length === 1 ? pessoas[0].id
    : (pessoas.find((p) => String(p.id) === String(ultimo.funcionario_id))?.id ?? '');

  // Agrupar por unidade (optgroup) quando há pessoas de várias unidades/serviços
  const siglas = [...new Set(pessoas.map((p) => p.unidade_sigla).filter(Boolean))];
  const opcao = (p) => html`<option value="${p.id}"${String(p.id) === String(preSelecionado) ? ' selected' : ''}>${p.nome} — ${p.cargo || ''} (n.º ${p.numero_mecanografico})</option>`;
  const opcoes = siglas.length > 1
    ? siglas.map((s) => html`<optgroup label="${s}">${pessoas.filter((p) => p.unidade_sigla === s).map(opcao)}</optgroup>`)
    : pessoas.map(opcao);
  // Descrição do nível (na Proteção Civil o cargo legal já aparece na própria aba — não repetir)
  const descricaoPerfil = item('perfis', aba.perfil)?.descricao || aba.descricao || '';
  const descricaoNivel = pc && descricaoPerfil === aba.descricao ? '' : descricaoPerfil;

  form.innerHTML = html`
    ${descricaoNivel ? html`<p class="aba-descricao">${icone('info', 16)}<span>${descricaoNivel}</span></p>` : ''}
    <div class="campo">
      <label class="campo-rotulo" for="login-colaborador">Nome</label>
      <select class="controlo" id="login-colaborador" name="funcionario_id" ${pessoas.length ? '' : 'disabled'}>
        <option value="">${pessoas.length ? 'Selecione o seu nome…' : 'Sem trabalhadores neste perfil'}</option>
        ${opcoes}
      </select>
      <p class="campo-erro oculto"></p>
    </div>
    <div class="campo">
      <label class="campo-rotulo" for="login-senha">Senha</label>
      <div class="campo-senha">
        <input class="controlo" type="password" id="login-senha" name="senha" autocomplete="current-password" placeholder="A sua senha pessoal">
        <button type="button" class="btn-icone mostrar-senha" aria-label="Mostrar senha" title="Mostrar senha">${icone('olho', 18)}</button>
      </div>
      <p class="campo-erro oculto"></p>
    </div>
    <label class="caixa-verificacao">
      <input type="checkbox" name="manter">
      <span>Manter sessão iniciada neste computador</span>
    </label>
    <div class="login-erro oculto" role="alert"></div>
    <button type="submit" class="btn ${pc ? 'btn-pc' : 'btn-primario'} btn-grande largura-total botao-entrar">${icone('entrar', 18)}<span>Entrar</span></button>`;

  const senha = form.querySelector('#login-senha');
  const botaoVer = form.querySelector('.mostrar-senha');
  botaoVer.addEventListener('click', () => {
    const mostrar = senha.type === 'password';
    senha.type = mostrar ? 'text' : 'password';
    botaoVer.innerHTML = icone(mostrar ? 'olho-fechado' : 'olho', 18);
    botaoVer.setAttribute('aria-label', mostrar ? 'Esconder senha' : 'Mostrar senha');
    senha.focus();
  });
  form.onsubmit = (ev) => { ev.preventDefault(); entrar(form); };
  form.querySelectorAll('select, input').forEach((c) => c.addEventListener('input', () => limparErros(form)));

  // Campo seguinte: o nome, se ainda não está escolhido; senão a senha
  return preSelecionado ? senha : form.querySelector('select');
}

function limparErros(form) {
  form.querySelectorAll('.campo-erro').forEach((e) => { e.classList.add('oculto'); e.textContent = ''; });
  form.querySelectorAll('.campo').forEach((c) => c.classList.remove('com-erro'));
  form.querySelector('.login-erro').classList.add('oculto');
}

function erroCampo(form, nome, mensagem) {
  const campo = form.querySelector(`[name="${nome}"]`).closest('.campo');
  campo.classList.add('com-erro');
  const p = campo.querySelector('.campo-erro');
  p.textContent = mensagem;
  p.classList.remove('oculto');
}

async function entrar(form) {
  limparErros(form);
  const funcionarioId = Number(form.funcionario_id.value);
  const senha = form.senha.value;
  const manter = form.manter.checked;
  if (!funcionarioId) { erroCampo(form, 'funcionario_id', 'Selecione o seu nome na lista.'); form.funcionario_id.focus(); return; }
  if (!senha) { erroCampo(form, 'senha', 'Escreva a sua senha.'); form.senha.focus(); return; }

  const botao = form.querySelector('.botao-entrar');
  botao.disabled = true;
  botao.classList.add('a-carregar');
  botao.querySelector('span').textContent = 'A entrar…';
  try {
    const r = await api('/auth/login', {
      metodo: 'POST',
      corpo: { funcionario_id: funcionarioId, perfil: abaAtual, senha, dispositivo: 'pwa' },
    });
    try {
      localStorage.setItem(CHAVE_ULTIMO, JSON.stringify({ unidade_id: entradaAtual.unidade_id, perfil: abaAtual, funcionario_id: funcionarioId }));
    } catch { /* ignorar */ }
    await carregarConstantes({ forcar: true }).catch(() => {});   // módulos ligados neste servidor
    guardarSessao(r.token, r.utilizador, manter);
    pedirPermissaoNotificacoes();       // para as notificações do Windows (o pedido aproveita o clique em "Entrar")
    navegar(destinoAposLogin(), { substituir: true });
  } catch (erro) {
    const caixa = form.querySelector('.login-erro');
    caixa.innerHTML = html`${icone('alerta-circulo', 16)}<span>${erro.mensagem || 'Não foi possível entrar.'}</span>`;
    caixa.classList.remove('oculto');
    if (erro.estado === 401) { form.senha.select(); form.senha.focus(); }
    botao.disabled = false;
    botao.classList.remove('a-carregar');
    botao.querySelector('span').textContent = 'Entrar';
  }
}
