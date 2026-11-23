// =====================================================================================
// paginas/perfil.js — O meu perfil (#/perfil) — todos os perfis
// -------------------------------------------------------------------------------------
// • Os meus dados (nome, n.º, cargo, carreira, unidade, perfil, telefone, e-mail) e o que o
//   perfil pode fazer na consola (permissões calculadas pelo servidor; as das extensões
//   desligadas neste servidor não aparecem);
// • Alterar a senha (POST /api/auth/senha — os erros do servidor aparecem no formulário);
// • Sessão (persistente ou só neste separador, tempo real / atualização automática) e "Terminar sessão";
// • Módulos ativos neste servidor: o núcleo e as extensões E1–E6 ligadas ou desligadas (CMM_MODULOS);
// • Notificações do sistema (estado, pedir autorização, notificação de teste);
// • Instalar a aplicação (PWA) e "Sobre este projeto" (PAP, curso TGPSI, simulação).
// =====================================================================================
import { api } from '../api.js';
import { obterUtilizador, atualizarUtilizador, sessaoPersistente, limparSessao } from '../sessao.js';
import { item, lista, moduloAtivo } from '../constantes.js';
import * as tempoReal from '../tempo-real.js';
import {
  html, icone, avatar, chip, etiqueta, sigla, toast, aoSairDaPagina, estadoNotificacoes,
  pedirPermissaoNotificacoes, notificacaoSistema, podeInstalar, instalar, estaInstalada, aoMudarInstalacao,
} from '../ui.js';
import { garantirEstilos } from './equipa-comum.js';

let raiz = null;
let utilizador = {};
let unidades = [];

// Permissões mostradas no perfil (o servidor é que decide; aqui só se explica).
// extensao: só aparece com essa extensão ligada neste servidor.
const PERMISSOES = [
  { chave: 'chefiar', texto: () => (moduloAtivo('assiduidade') ? 'Chefiar equipas e gerir a assiduidade' : 'Chefiar equipas') },
  { chave: 'receber_queixas', texto: 'Receber e encaminhar queixas de munícipes' },
  { chave: 'criar_ocorrencias', texto: 'Registar ocorrências' },
  { chave: 'ver_obras', texto: 'Consultar as obras do concelho', extensao: 'obras' },
  { chave: 'gerir_obras', texto: 'Gerir obras e agendar vistorias', extensao: 'obras' },
  { chave: 'ver_mapa', texto: 'Mapa do concelho (onde estão as ocorrências e como chegar)', extensao: 'mapa' },
  { chave: 'protecao_civil', texto: 'Sala de Operações da Proteção Civil', extensao: 'protecao_civil' },
  { chave: 'pc_validar', texto: 'Validar e emitir avisos à população', extensao: 'protecao_civil' },
  { chave: 'visao_global', texto: 'Visão municipal (todas as unidades)' },
];

export async function render(contentor) {
  raiz = contentor;
  utilizador = obterUtilizador() || {};
  await garantirEstilos();
  if (raiz !== contentor) return;

  contentor.innerHTML = html`
    <div class="cabecalho-pagina">
      <div>
        <h2 class="titulo-pagina">O meu perfil</h2>
        <p class="texto-suave">Os seus dados na consola, a senha de acesso e as preferências deste computador.</p>
      </div>
    </div>
    <div class="grelha-principal">
      <div class="coluna-principal">
        <section class="cartao pf-dados"></section>
        <section class="cartao">
          <div class="cartao-cabecalho"><div><h3 class="cartao-titulo">${icone('chave', 18)}Alterar senha</h3>
            <p class="cartao-subtitulo">A senha é guardada no servidor de forma cifrada (scrypt com sal) — nunca em texto simples.</p></div></div>
          <form class="pf-form" novalidate>
            ${campoSenha('pf-atual', 'senha_atual', 'Senha atual', 'current-password')}
            ${campoSenha('pf-nova', 'senha_nova', 'Nova senha', 'new-password')}
            ${campoSenha('pf-confirmar', 'confirmar', 'Confirmar nova senha', 'new-password')}
            <p class="campo-ajuda">Mínimo de 6 caracteres. Ao alterar a senha, as outras sessões abertas (por exemplo, no telemóvel) são terminadas.</p>
            <div class="pf-form-acoes">
              <button type="submit" class="btn btn-primario">${icone('cadeado', 16)}Alterar senha</button>
              <span class="pf-mensagem" role="status" aria-live="polite"></span>
            </div>
          </form>
        </section>
        <section class="cartao pf-sobre">
          <div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('educacao', 18)}Sobre este projeto</h3></div>
          <p><strong>Projeto escolar — PAP</strong> (Prova de Aptidão Profissional) do Curso Profissional
            <strong>Técnico de Gestão e Programação de Sistemas Informáticos</strong> (TGPSI).</p>
          <p>Simulação da consola interna da Câmara Municipal do Montijo. As pessoas e os casos são fictícios;
            a estrutura orgânica é a real, segundo o <strong>Regulamento n.º 308/2024</strong> (unidades orgânicas flexíveis
            do Município do Montijo) e, nos SMAS, o Regulamento n.º 1018/2024.</p>
          <ul>
            <li>Servidor: Node.js, Express, SQLite e WebSocket (tempo real)</li>
            <li>Consola: aplicação web instalável (PWA) em HTML, CSS e JavaScript</li>
            <li>Telemóvel: aplicação React Native (Expo) para o trabalho no terreno</li>
          </ul>
          <p class="pf-aviso">Não é um sistema oficial do Município do Montijo. Os avisos de Proteção Civil são sempre «EXERCÍCIO».</p>
        </section>
      </div>
      <aside class="coluna-lateral">
        <section class="cartao pf-sessao"></section>
        <section class="cartao pf-modulos"></section>
        <section class="cartao pf-notificacoes"></section>
        <section class="cartao pf-app"></section>
      </aside>
    </div>`;

  ligarFormulario();
  contentor.addEventListener('click', aoClicar);
  desenharDados();
  desenharSessao();
  desenharModulos();
  desenharNotificacoes();
  desenharApp();
  aoSairDaPagina(aoMudarInstalacao(() => desenharApp()));
  aoSairDaPagina(tempoReal.on('estado', () => desenharSessao()));

  // Dados frescos do servidor (cargo, unidades geridas...) e nomes das unidades
  const [eu, us] = await Promise.allSettled([api('/auth/eu'), api('/unidades')]);
  if (!raiz) return;
  if (eu.status === 'fulfilled' && eu.value?.utilizador) {
    utilizador = eu.value.utilizador;
    atualizarUtilizador(utilizador);
  }
  if (us.status === 'fulfilled') unidades = us.value?.unidades || [];
  desenharDados();
}

export function destruir() {
  raiz = null;
}

function campoSenha(id, nome, rotulo, autocomplete) {
  return html`<div class="campo" data-campo="${nome}">
    <label class="campo-rotulo" for="${id}">${rotulo}</label>
    <div class="campo-senha">
      <input id="${id}" name="${nome}" class="controlo" type="password" autocomplete="${autocomplete}" required>
      <button type="button" class="btn-icone mostrar-senha" aria-label="Mostrar senha" title="Mostrar senha">${icone('olho', 18)}</button>
    </div>
    <p class="campo-erro oculto"></p>
  </div>`;
}

// =====================================================================================
// Os meus dados
// =====================================================================================

function desenharDados() {
  const caixa = raiz?.querySelector('.pf-dados');
  if (!caixa) return;
  const u = utilizador;
  const p = u.permissoes || {};
  const nivel = item('perfis', u.perfil)?.nivel ?? u.nivel;
  const porId = new Map(unidades.map((x) => [Number(x.id), x]));
  const geridas = (u.unidades_geridas || []).map((id) => porId.get(Number(id))).filter(Boolean);
  const topoDiferente = u.unidade_topo && u.unidade && u.unidade_topo.id !== u.unidade.id;
  const descNivel = { 1: 'dirigente / direção', 2: 'chefia intermédia', 3: 'execução' }[nivel] || '';

  caixa.innerHTML = html`
    <div class="pf-cabecalho">
      ${avatar(u.nome, { tamanho: 64 })}
      <div>
        <h3 class="pf-nome">${u.nome || '—'}</h3>
        <p class="pf-cargo">${u.cargo || ''}</p>
        <div class="pf-etiquetas">
          ${u.unidade ? sigla(u.unidade.sigla, '#0e4f86') : ''}
          ${etiqueta(u.perfil_rotulo || u.perfil || '', { icone: 'user-check' })}
          ${u.trabalho_terreno ? etiqueta('Trabalho no terreno', { icone: 'navegacao', cor: '#0d9488' }) : ''}
        </div>
      </div>
    </div>
    <dl class="info-grelha">
      <div class="info-item"><dt>N.º mecanográfico</dt><dd class="mono">${u.numero_mecanografico || '—'}</dd></div>
      <div class="info-item"><dt>Carreira</dt><dd>${u.carreira || '—'}</dd></div>
      <div class="info-item"><dt>Perfil na consola</dt><dd>${u.perfil_rotulo || '—'}${nivel ? html` <span class="texto-suave">· nível ${nivel}${descNivel ? ` (${descNivel})` : ''}</span>` : ''}</dd></div>
      <div class="info-item"><dt>Telefone</dt><dd>${u.telefone || '—'}</dd></div>
      <div class="info-item"><dt>E-mail (fictício)</dt><dd>${u.email || '—'}</dd></div>
      <div class="info-item"><dt>Unidade orgânica</dt><dd>${u.unidade ? `${u.unidade.sigla} — ${u.unidade.nome}` : '—'}</dd></div>
      ${topoDiferente ? html`<div class="info-item"><dt>Integrada em</dt><dd>${u.unidade_topo.sigla} — ${u.unidade_topo.nome}</dd></div>` : ''}
      ${geridas.length ? html`<div class="info-item"><dt>Unidades que chefia</dt><dd>${geridas.map((g) => g.sigla).join(' · ')}</dd></div>` : ''}
    </dl>
    <hr class="separador">
    <p class="eq-legenda-titulo">O que pode fazer nesta consola</p>
    <ul class="pf-permissoes">
      ${PERMISSOES.filter((x) => !x.extensao || moduloAtivo(x.extensao)).map((x) => {
        const v = p[x.chave];
        const sim = Array.isArray(v) ? v.length > 0 : Boolean(v);
        return html`<li class="${sim ? 'sim' : 'nao'}">${icone(sim ? 'check-circle' : 'x-circle', 16)}<span>${typeof x.texto === 'function' ? x.texto() : x.texto}</span></li>`;
      })}
    </ul>`;
}

// =====================================================================================
// Alterar senha
// =====================================================================================

function ligarFormulario() {
  const form = raiz.querySelector('.pf-form');
  form.querySelectorAll('.mostrar-senha').forEach((b) => b.addEventListener('click', () => {
    const input = b.previousElementSibling;
    const mostrar = input.type === 'password';
    input.type = mostrar ? 'text' : 'password';
    b.innerHTML = icone(mostrar ? 'olho-fechado' : 'olho', 18);
    b.setAttribute('aria-label', mostrar ? 'Esconder senha' : 'Mostrar senha');
  }));
  form.addEventListener('input', (ev) => marcarErro(ev.target.name, null));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const valores = Object.fromEntries(new FormData(form));
    const mensagem = form.querySelector('.pf-mensagem');
    mensagem.textContent = '';
    mensagem.className = 'pf-mensagem';

    // Validação no browser (o servidor volta a validar tudo)
    let erro = false;
    if (!valores.senha_atual) { marcarErro('senha_atual', 'Indique a senha atual.'); erro = true; }
    if (!valores.senha_nova || valores.senha_nova.length < 6) { marcarErro('senha_nova', 'A nova senha deve ter pelo menos 6 caracteres.'); erro = true; }
    else if (valores.senha_nova === valores.senha_atual) { marcarErro('senha_nova', 'A nova senha tem de ser diferente da atual.'); erro = true; }
    if (valores.senha_nova && valores.confirmar !== valores.senha_nova) { marcarErro('confirmar', 'As senhas não coincidem.'); erro = true; }
    if (erro) { form.querySelector('.com-erro input')?.focus(); return; }

    const botao = form.querySelector('[type="submit"]');
    botao.disabled = true;
    botao.classList.add('a-carregar');
    try {
      await api('/auth/senha', { metodo: 'POST', corpo: { senha_atual: valores.senha_atual, senha_nova: valores.senha_nova } });
      form.reset();
      mensagem.textContent = 'Senha alterada. As outras sessões foram terminadas.';
      mensagem.classList.add('sucesso');
      toast({ tipo: 'sucesso', titulo: 'Senha alterada', mensagem: 'Use a nova senha da próxima vez que entrar.' });
    } catch (e) {
      const texto = e.mensagem || e.message || 'Não foi possível alterar a senha.';
      if (/atual/i.test(texto)) marcarErro('senha_atual', texto);
      else if (/nova senha/i.test(texto)) marcarErro('senha_nova', texto);
      mensagem.textContent = texto;
      mensagem.classList.add('erro');
    } finally {
      botao.disabled = false;
      botao.classList.remove('a-carregar');
    }
  });
}

function marcarErro(nome, texto) {
  const campo = raiz?.querySelector(`.pf-form [data-campo="${nome}"]`);
  if (!campo) return;
  campo.classList.toggle('com-erro', Boolean(texto));
  const p = campo.querySelector('.campo-erro');
  p.textContent = texto || '';
  p.classList.toggle('oculto', !texto);
}

// =====================================================================================
// Sessão, notificações do sistema e instalação
// =====================================================================================

// Como a consola está a receber as novidades (tempo-real.js → modoAtual)
const CHIPS_TEMPO_REAL = {
  tempo_real: () => chip('Ligado', '#16a34a'),
  automatico: () => chip('Atualização automática', '#ca8a04', { titulo: 'Sem tempo real: a consola pergunta ao servidor de 15 em 15 segundos' }),
  a_ligar: () => chip('A ligar…', '#94a3b8'),
};

function desenharSessao() {
  const caixa = raiz?.querySelector('.pf-sessao');
  if (!caixa) return;
  const persistente = sessaoPersistente();
  const chipTempoReal = (CHIPS_TEMPO_REAL[tempoReal.modoAtual()] || (() => chip('Sem ligação', '#94a3b8')))();
  caixa.innerHTML = html`
    <div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('cadeado', 18)}Sessão</h3></div>
    <div class="pf-estado-linha"><span>Guardada</span>${persistente
      ? chip('Neste computador', '#0e4f86', { titulo: 'Escolheu «Manter sessão iniciada neste computador»' })
      : chip('Só neste separador', '#64748b', { titulo: 'Termina ao fechar o separador ou o browser' })}</div>
    <div class="pf-estado-linha"><span>Tempo real</span>${chipTempoReal}</div>
    <div class="pf-estado-linha"><span>Validade</span><span class="texto-pequeno">12 horas (depois, volte a entrar)</span></div>
    <p class="pf-texto mt-2">${persistente
      ? 'A sessão fica guardada neste computador até a terminar. Não use esta opção em computadores partilhados.'
      : 'Cada separador pode ter uma pessoa diferente — útil para demonstrar o fluxo entre unidades lado a lado.'}</p>
    <div class="pf-botoes"><button type="button" class="btn btn-secundario btn-pequeno" data-acao="sair">${icone('sair', 15)}Terminar sessão</button></div>`;
}

// Módulos ativos neste servidor: o núcleo (sempre) e as extensões E1–E6 (constantes.extensoes/modulos)
function desenharModulos() {
  const caixa = raiz?.querySelector('.pf-modulos');
  if (!caixa) return;
  caixa.innerHTML = html`
    <div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('grelha', 18)}Módulos ativos neste servidor</h3></div>
    <div class="pf-estado-linha"><span title="Registar, encaminhar, atribuir a equipa, atualizar o estado e consultar">Núcleo — ocorrências</span>${chip('Sempre ligado', '#0e4f86')}</div>
    ${lista('extensoes').map((x) => html`<div class="pf-estado-linha"><span title="${x.descricao || ''}">${x.codigo} · ${x.rotulo}</span>${moduloAtivo(x.chave)
      ? chip('Ligado', '#16a34a') : chip('Desligado', '#94a3b8')}</div>`)}
    <p class="pf-texto mt-2 mb-0">As extensões escolhem-se no servidor (variável CMM_MODULOS). Desligar uma extensão não apaga dados: só deixa de aparecer.</p>`;
}

function desenharNotificacoes() {
  const caixa = raiz?.querySelector('.pf-notificacoes');
  if (!caixa) return;
  const estado = estadoNotificacoes();
  const chips = {
    granted: chip('Ativas', '#16a34a'),
    denied: chip('Bloqueadas', '#dc2626'),
    default: chip('Por autorizar', '#ca8a04'),
    indisponivel: chip('Indisponíveis', '#94a3b8'),
  };
  const textos = {
    granted: 'Quando a consola está em segundo plano, as tarefas e os avisos aparecem como notificações do Windows. Clicar abre a página certa.',
    denied: 'O browser bloqueou as notificações desta consola. Para as ativar, clique no cadeado da barra de endereço → Notificações → Permitir, e recarregue a página.',
    default: 'Autorize as notificações para ser avisado(a) de novas tarefas e avisos de Proteção Civil mesmo com a consola minimizada.',
    indisponivel: 'Este browser não suporta notificações do sistema.',
  };
  caixa.innerHTML = html`
    <div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('sino', 18)}Notificações do sistema</h3>${chips[estado] || ''}</div>
    <p class="pf-texto mb-0">${textos[estado] || ''}</p>
    <div class="pf-botoes">
      ${estado === 'default' ? html`<button type="button" class="btn btn-primario btn-pequeno" data-acao="permitir">${icone('sino', 15)}Permitir notificações</button>` : ''}
      ${estado === 'granted' ? html`<button type="button" class="btn btn-secundario btn-pequeno" data-acao="testar">${icone('enviar', 15)}Enviar notificação de teste</button>` : ''}
    </div>`;
}

function desenharApp() {
  const caixa = raiz?.querySelector('.pf-app');
  if (!caixa) return;
  const instalada = estaInstalada();
  const pode = podeInstalar();
  const sw = 'serviceWorker' in navigator ? (navigator.serviceWorker.controller ? 'Ativo' : 'A iniciar') : 'Indisponível';
  caixa.innerHTML = html`
    <div class="cartao-cabecalho"><h3 class="cartao-titulo">${icone('instalar', 18)}Aplicação</h3>
      ${instalada ? chip('Instalada', '#16a34a') : pode ? chip('Pode instalar', '#0e4f86') : ''}</div>
    <p class="pf-texto mb-0">${instalada
      ? 'A consola está a funcionar como aplicação instalada, numa janela própria.'
      : pode
        ? 'Instale a consola como aplicação do Windows: abre numa janela própria, com ícone no menu Iniciar.'
        : 'Para instalar, use o ícone de instalação na barra de endereço do Chrome/Edge (ou o menu ⋮ → «Instalar Consola CMM»).'}</p>
    <div class="pf-estado-linha mt-2"><span>Funcionamento sem rede (service worker)</span><span class="texto-pequeno">${sw}</span></div>
    ${pode && !instalada ? html`<div class="pf-botoes"><button type="button" class="btn btn-primario btn-pequeno" data-acao="instalar">${icone('instalar', 15)}Instalar aplicação</button></div>` : ''}`;
}

async function aoClicar(ev) {
  const b = ev.target.closest('[data-acao]');
  if (!b) return;
  const acao = b.dataset.acao;
  if (acao === 'permitir') {
    const r = await pedirPermissaoNotificacoes();
    toast(r === 'granted'
      ? { tipo: 'sucesso', mensagem: 'Notificações do sistema ativadas.' }
      : { tipo: 'aviso', mensagem: 'As notificações não foram autorizadas.' });
    desenharNotificacoes();
  } else if (acao === 'testar') {
    const ok = await notificacaoSistema('Consola CMM — notificação de teste', {
      corpo: 'As notificações do sistema estão a funcionar. Clique para voltar ao perfil.', url: '/#/perfil', etiqueta: 'cmm-teste',
    });
    toast(ok
      ? { tipo: 'sucesso', mensagem: 'Notificação de teste enviada — veja o canto do ecrã.' }
      : { tipo: 'erro', mensagem: 'Não foi possível mostrar a notificação (verifique as definições do Windows/browser).' });
  } else if (acao === 'instalar') {
    const r = await instalar();
    if (r === 'accepted') toast({ tipo: 'sucesso', mensagem: 'Aplicação instalada.' });
    desenharApp();
  } else if (acao === 'sair') {
    // antes do pedido: o fecho da ligação pelo servidor (4001) não é uma sessão expirada (ver layout.js)
    tempoReal.desligar();
    try { await api('/auth/sair', { metodo: 'POST' }); } catch { /* mesmo sem servidor, sai localmente */ }
    limparSessao();
    location.hash = '#/login';
    toast({ mensagem: 'Sessão terminada.', tipo: 'sucesso', duracao: 3000 });
  }
}
