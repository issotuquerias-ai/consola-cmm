// =====================================================================================
// pwa.js — funcionalidades de "aplicação instalável" (PWA)
// -------------------------------------------------------------------------------------
// • Regista o service worker (sw.js) — necessário para a consola ser instalável e para
//   mostrar notificações do sistema.
// • Guarda o evento 'beforeinstallprompt' para mostrarmos o NOSSO botão "Instalar aplicação"
//   (em vez da pequena sugestão do browser).
// • Notificações do sistema (Windows) através do service worker.
// • Versão nova do service worker ativa (não na 1.ª instalação) → evento window
//   'cmm:nova-versao' (app.js mostra o aviso "Nova versão disponível — Recarregar").
// As páginas acedem a isto através de ui.js (que reexporta estas funções).
//
// API:
//   registarServiceWorker()            iniciarInstalacao()   (chamadas uma vez por app.js)
//   podeInstalar() → boolean           instalar() → Promise<'accepted'|'dismissed'|null>
//   estaInstalada() → boolean          aoMudarInstalacao(fn) → função para cancelar
//   estadoNotificacoes() → 'granted'|'denied'|'default'|'indisponivel'
//   pedirPermissaoNotificacoes() → Promise<estado>
//   notificacaoSistema(titulo, { corpo, url, urgente, etiqueta }) → Promise<boolean>
// =====================================================================================

let eventoInstalacao = null;          // o evento guardado (só pode ser usado uma vez)
const ouvintesInstalacao = new Set();

function avisarOuvintes() {
  for (const fn of ouvintesInstalacao) {
    try { fn({ podeInstalar: podeInstalar(), instalada: estaInstalada() }); } catch (e) { console.error(e); }
  }
}

export function registarServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // Já havia um service worker a controlar a página? Se não, é a 1.ª instalação e a mudança
  // de controlador que se segue (clients.claim) não é uma "versão nova".
  const tinhaControlador = Boolean(navigator.serviceWorker.controller);
  let avisado = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!tinhaControlador || avisado) return;
    avisado = true;
    // app.js mostra "Nova versão disponível — Recarregar" (os módulos já carregados são os antigos)
    window.dispatchEvent(new CustomEvent('cmm:nova-versao'));
  });
  navigator.serviceWorker.register('/sw.js')
    .then((registo) => {
      // Uma consola aberta o dia todo também deve receber as atualizações: verificar de 30 em 30 min
      setInterval(() => { registo.update().catch(() => {}); }, 30 * 60 * 1000);
    })
    .catch((e) => console.warn('Service worker não registado:', e.message));
  // O service worker pede para navegar quando se clica numa notificação do sistema
  navigator.serviceWorker.addEventListener('message', (ev) => {
    if (ev.data?.tipo === 'navegar' && ev.data.url) {
      const hash = new URL(ev.data.url, location.origin).hash;
      if (hash) location.hash = hash;
    }
  });
}

export function iniciarInstalacao() {
  window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();               // não mostrar a sugestão automática do browser
    eventoInstalacao = ev;
    avisarOuvintes();
  });
  window.addEventListener('appinstalled', () => {
    eventoInstalacao = null;
    avisarOuvintes();
  });
  window.matchMedia('(display-mode: standalone)').addEventListener?.('change', avisarOuvintes);
}

// A consola está a correr como aplicação instalada (janela própria)?
export function estaInstalada() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

export function podeInstalar() {
  return Boolean(eventoInstalacao) && !estaInstalada();
}

// Mostra o diálogo de instalação do browser
export async function instalar() {
  if (!eventoInstalacao) return null;
  const ev = eventoInstalacao;
  eventoInstalacao = null;             // o evento só pode ser usado uma vez
  ev.prompt();
  const { outcome } = await ev.userChoice;
  avisarOuvintes();
  return outcome;
}

// Regista uma função chamada sempre que o estado de instalação muda. Devolve "cancelar".
export function aoMudarInstalacao(fn) {
  ouvintesInstalacao.add(fn);
  return () => ouvintesInstalacao.delete(fn);
}

// ---------- Notificações do sistema ----------

export function estadoNotificacoes() {
  if (!('Notification' in window)) return 'indisponivel';
  return Notification.permission;
}

export async function pedirPermissaoNotificacoes() {
  if (!('Notification' in window)) return 'indisponivel';
  if (Notification.permission !== 'default') return Notification.permission;
  try { return await Notification.requestPermission(); } catch { return Notification.permission; }
}

/**
 * Mostra uma notificação do Windows/sistema (através do service worker).
 * url = destino ao clicar (ex.: '/#/ocorrencias/42'); urgente → fica até ser fechada.
 */
export async function notificacaoSistema(titulo, { corpo = '', url = '/#/notificacoes', urgente = false, etiqueta } = {}) {
  if (estadoNotificacoes() !== 'granted' || !('serviceWorker' in navigator)) return false;
  try {
    const registo = await navigator.serviceWorker.ready;
    await registo.showNotification(titulo, {
      body: corpo,
      icon: '/icons/icon-192.png',
      badge: '/icons/favicon.png',
      tag: etiqueta,
      requireInteraction: Boolean(urgente),
      data: { url },
    });
    return true;
  } catch (e) {
    console.warn('Não foi possível mostrar a notificação:', e.message);
    return false;
  }
}
