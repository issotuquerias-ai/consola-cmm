// =====================================================================================
// sw.js — service worker da Consola CMM
// -------------------------------------------------------------------------------------
// Para que serve:
//  • torna a consola INSTALÁVEL (o Chrome/Edge exige um service worker com 'fetch');
//  • guarda a "casca" da aplicação (HTML, CSS, JS, ícones) para abrir mesmo sem rede;
//  • mostra notificações do sistema e trata do clique nelas.
// Estratégias:
//  • /api/, /uploads/ e /ws → sempre rede (dados reais nunca vêm da cache);
//  • navegação (abrir a página) → rede primeiro, se falhar usa o index.html guardado
//    (só se guardam respostas "ok": uma página de erro 500/404 nunca substitui a casca);
//  • restantes ficheiros (GET) → "stale-while-revalidate": responde já com a cópia
//    guardada e atualiza-a em segundo plano (na visita seguinte já vem a versão nova).
// IMPORTANTE: mudar o número da versão quando os ficheiros mudam (limpa as caches antigas).
// Quando uma versão nova fica ativa, a página mostra "Nova versão disponível — Recarregar"
// (pwa.js → app.js), para os módulos antigos e novos não se misturarem.
// Versão: v10 — núcleo e extensões: menu «Ocorrências» + «Extensões» (só os módulos ligados no
//               servidor — CMM_MODULOS), plano B do tempo real («Atualização automática») e o
//               «Percurso da ocorrência» no detalhe
// Versão: v11 — novo aspeto (Direção B «Operacional moderno»): menu escuro, «Fluxo das ocorrências» no
//               painel, estados por cor, percurso redesenhado, lista em cartões no telemóvel e contrastes ≥ 4,5:1
// =====================================================================================

const CACHE = 'cmm-consola-v11';

// TODOS os ficheiros estáticos da consola (ao acrescentar um ficheiro novo, juntá-lo aqui
// e subir a versão da CACHE). Os módulos das páginas e os CSS de cada área também, para a
// consola abrir qualquer página sem rede.
const CASCA = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  // estilos
  '/css/estilos.css',
  '/css/paginas/equipa.css',
  '/css/paginas/mapa.css',
  '/css/paginas/obras.css',
  '/css/paginas/ocorrencias.css',
  '/css/paginas/protecao-civil.css',
  // núcleo
  '/js/app.js',
  '/js/api.js',
  '/js/sessao.js',
  '/js/constantes.js',
  '/js/router.js',
  '/js/tempo-real.js',
  '/js/ui.js',
  '/js/html.js',
  '/js/icones.js',
  '/js/layout.js',
  '/js/pwa.js',
  // páginas
  '/js/paginas/login.js',
  '/js/paginas/painel.js',
  '/js/paginas/ocorrencias-comum.js',
  '/js/paginas/ocorrencias.js',
  '/js/paginas/ocorrencia-detalhe.js',
  '/js/paginas/ocorrencia-nova.js',
  '/js/paginas/equipa-comum.js',
  '/js/paginas/equipa.js',
  '/js/paginas/minha-assiduidade.js',
  '/js/paginas/mapa.js',
  '/js/paginas/obras-comum.js',
  '/js/paginas/obras.js',
  '/js/paginas/obra-detalhe.js',
  '/js/paginas/protecao-civil.js',
  '/js/paginas/pc/comum.js',
  '/js/paginas/pc/avisos.js',
  '/js/paginas/pc/decisoes.js',
  '/js/paginas/pc/externos.js',
  '/js/paginas/pc/mapa.js',
  '/js/paginas/pc/registo.js',
  '/js/paginas/alertas.js',
  '/js/paginas/visao-municipal.js',
  '/js/paginas/notificacoes.js',
  '/js/paginas/perfil.js',
  // ícones
  '/icons/emblema.svg',
  '/icons/favicon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  // mapa (Leaflet)
  '/vendor/leaflet/leaflet.js',
  '/vendor/leaflet/leaflet.css',
  '/vendor/leaflet/images/marker-icon.png',
  '/vendor/leaflet/images/marker-icon-2x.png',
  '/vendor/leaflet/images/marker-shadow.png',
  '/vendor/leaflet/images/layers.png',
  '/vendor/leaflet/images/layers-2x.png',
];

// Instalação: guardar a casca. Cada ficheiro é guardado individualmente para que um
// ficheiro em falta não impeça a instalação do service worker.
self.addEventListener('install', (evento) => {
  evento.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.allSettled(CASCA.map((url) => cache.add(new Request(url, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

// Ativação: apagar caches de versões antigas e controlar já as páginas abertas
self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    const nomes = await caches.keys();
    await Promise.all(nomes.filter((n) => n.startsWith('cmm-consola-') && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  if (pedido.method !== 'GET') return;                       // POST/PUT/DELETE vão sempre à rede
  const url = new URL(pedido.url);
  if (url.origin !== self.location.origin) return;           // mosaicos do mapa (OSM), etc.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/') || url.pathname.startsWith('/ws')) return;

  // Abrir a página: rede primeiro; sem rede, a cópia do index.html
  if (pedido.mode === 'navigate') {
    evento.respondWith((async () => {
      try {
        const resposta = await fetch(pedido);
        // Só uma resposta "ok" e do próprio servidor (não redirecionada) pode ser a nova casca
        if (resposta.ok && resposta.type === 'basic' && !resposta.redirected) {
          const cache = await caches.open(CACHE);
          evento.waitUntil(cache.put('/index.html', resposta.clone()));
        }
        return resposta;
      } catch {
        return (await caches.match('/index.html')) || (await caches.match('/')) || Response.error();
      }
    })());
    return;
  }

  // Restantes ficheiros: stale-while-revalidate
  evento.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const guardada = await cache.match(pedido);
    const daRede = fetch(pedido).then((resposta) => {
      if (resposta.ok) cache.put(pedido, resposta.clone());
      return resposta;
    }).catch(() => null);
    if (guardada) {
      evento.waitUntil(daRede);
      return guardada;
    }
    return (await daRede) || Response.error();
  })());
});

// Clique numa notificação do sistema: focar uma janela da consola e abrir o destino
self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  const destino = new URL(evento.notification.data?.url || '/#/notificacoes', self.location.origin).href;
  evento.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const janela = janelas.find((c) => new URL(c.url).origin === self.location.origin);
    if (janela) {
      await janela.focus();
      janela.postMessage({ tipo: 'navegar', url: destino });   // a página muda o hash (pwa.js)
      return;
    }
    await self.clients.openWindow(destino);
  })());
});
