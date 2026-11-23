// =====================================================================================
// app.js — arranque da consola (é o único <script> do index.html)
// -------------------------------------------------------------------------------------
// Passos:
//  1. regista o service worker e começa a escutar o "instalar aplicação" (pwa.js);
//  2. carrega as constantes do servidor (estados, cores, rótulos, módulos ligados...) — com cópia offline;
//  3. se já houver sessão guardada, confirma-a com GET /api/auth/eu e liga o tempo real
//     (ou, se o servidor não tiver tempo real, o plano B — ver tempo-real.js);
//  4. define as rotas e arranca o router (que mostra o login ou a página pedida).
// As páginas são carregadas só quando são abertas (import() dinâmico) — arranque mais rápido.
// As rotas das extensões têm "extensao" (o nome do módulo): com ele desligado neste servidor
// (CMM_MODULOS) comportam-se como uma rota sem permissão (router.js).
// =====================================================================================
import { api } from './api.js';
import { obterToken, temSessao, atualizarUtilizador } from './sessao.js';
import { carregarConstantes } from './constantes.js';
import { definirRotas, iniciarRouter } from './router.js';
import { ligarEventosTempoReal } from './layout.js';
import * as tempoReal from './tempo-real.js';
import { registarServiceWorker, iniciarInstalacao } from './pwa.js';
import { toast } from './ui.js';

// Tabela de rotas (a ordem importa: '/ocorrencias/nova' antes de '/ocorrencias/:id')
const ROTAS = [
  { caminho: '/login', publica: true, titulo: 'Entrar', modulo: () => import('./paginas/login.js') },
  { caminho: '/painel', titulo: 'Painel', modulo: () => import('./paginas/painel.js') },
  { caminho: '/ocorrencias', titulo: 'Ocorrências', modulo: () => import('./paginas/ocorrencias.js') },
  { caminho: '/ocorrencias/nova', titulo: 'Nova ocorrência', permissao: 'criar_ocorrencias', modulo: () => import('./paginas/ocorrencia-nova.js') },
  { caminho: '/ocorrencias/:id', titulo: 'Ocorrência', modulo: () => import('./paginas/ocorrencia-detalhe.js') },
  // Extensões (extensao = nome do módulo no servidor: só abrem com ele ligado)
  { caminho: '/equipa', titulo: 'Equipa e assiduidade', permissao: 'chefiar', extensao: 'assiduidade', modulo: () => import('./paginas/equipa.js') },
  { caminho: '/assiduidade', titulo: 'A minha assiduidade', extensao: 'assiduidade', modulo: () => import('./paginas/minha-assiduidade.js') },
  { caminho: '/mapa', titulo: 'Mapa do concelho', permissao: 'ver_mapa', extensao: 'mapa', modulo: () => import('./paginas/mapa.js') },
  { caminho: '/obras', titulo: 'Obras do concelho', permissao: 'ver_obras', extensao: 'obras', modulo: () => import('./paginas/obras.js') },
  { caminho: '/obras/:id', titulo: 'Obra', permissao: 'ver_obras', extensao: 'obras', modulo: () => import('./paginas/obra-detalhe.js') },
  { caminho: '/protecao-civil', titulo: 'Proteção Civil — Sala de Operações', permissao: 'protecao_civil', extensao: 'protecao_civil', modulo: () => import('./paginas/protecao-civil.js') },
  { caminho: '/alertas', titulo: 'Alertas — avisos à população', extensao: 'protecao_civil', modulo: () => import('./paginas/alertas.js') },
  { caminho: '/visao-municipal', titulo: 'Visão municipal', permissao: 'visao_global', modulo: () => import('./paginas/visao-municipal.js') },
  { caminho: '/notificacoes', titulo: 'Notificações', modulo: () => import('./paginas/notificacoes.js') },
  { caminho: '/perfil', titulo: 'Perfil', modulo: () => import('./paginas/perfil.js') },
];

async function arrancar() {
  registarServiceWorker();
  iniciarInstalacao();
  ligarEventosTempoReal();

  // Sessão iniciada/terminada (login.js, layout.js, api.js) → ligar/desligar o tempo real
  window.addEventListener('cmm:sessao', (ev) => {
    if (ev.detail.tipo === 'iniciada') tempoReal.ligar(obterToken());
    else tempoReal.desligar();
  });
  window.addEventListener('cmm:sessao-expirada', () => {
    toast({ titulo: 'Sessão terminada', mensagem: 'A sua sessão expirou.', tipo: 'aviso' });
  });
  // Ficou ativa uma versão nova da consola (sw.js): recarregar para usar os ficheiros novos.
  // Não recarrega sozinha para não perder um formulário a meio.
  window.addEventListener('cmm:nova-versao', () => {
    toast({
      titulo: 'Nova versão disponível',
      mensagem: 'A consola foi atualizada. Recarregue a página para usar a versão nova.',
      tipo: 'info', urgente: true,
      acao: { texto: 'Recarregar', aoClicar: () => location.reload() },
    });
  });
  // O servidor recusou o token no WebSocket: confirmar com a API (um 401 leva ao login)
  tempoReal.on('sessao_invalida', () => { api('/auth/eu').catch(() => {}); });
  // O servidor voltou com outras extensões ligadas (CMM_MODULOS): o menu e as permissões só
  // ficam certos depois de recarregar a página.
  tempoReal.on('modulos', () => {
    toast({
      titulo: 'O servidor mudou de configuração',
      mensagem: 'Foi reiniciado com outros módulos ligados. Recarregue a página para atualizar o menu.',
      tipo: 'info', urgente: true,
      acao: { texto: 'Recarregar', aoClicar: () => location.reload() },
    });
  });

  try {
    await carregarConstantes();
  } catch {
    // Sem servidor e sem cópia guardada: a consola abre na mesma; o login mostra o erro.
  }

  if (temSessao()) {
    try {
      const r = await api('/auth/eu');
      if (r?.utilizador) atualizarUtilizador(r.utilizador);
    } catch {
      // 401 → api.js já limpou a sessão; sem ligação → continuamos com os dados guardados
    }
    if (temSessao()) tempoReal.ligar(obterToken());
  }

  definirRotas(ROTAS);
  iniciarRouter();
}

arrancar();
