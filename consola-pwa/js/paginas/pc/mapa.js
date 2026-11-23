// =====================================================================================
// paginas/pc/mapa.js — mapa do concelho na Sala de Operações (Leaflet)
// -------------------------------------------------------------------------------------
// O concelho do Montijo é DESCONTÍNUO: território Oeste (cidade, junto ao Tejo) e território
// Este (Canha e Pegões), separados por terras de Alcochete e Palmela. Cada freguesia aparece
// no seu centro, com a cor do aviso mais grave que a abrange (cinzento-verde = sem avisos).
// A legenda ao lado repete a informação (útil sem internet, quando não há mosaicos do mapa).
// situacaoPorFreguesia() e htmlPopupFreguesia() também servem a camada "Avisos à população"
// do Mapa do concelho (paginas/mapa.js).
// =====================================================================================
import { html, icone, criarMapa, LIMITES_CONCELHO, esc } from '../../ui.js';
import { freguesias, abrangeFreguesia, nivelMaisAlto, corNivel, nomeNivel, rotuloRisco } from './comum.js';

const COR_SEM_AVISO = '#16a34a';

// Centros aproximados dos dois territórios (rótulos no mapa)
const ZONAS = [
  { nome: 'Território Oeste', lat: 38.772, lng: -8.962 },
  { nome: 'Território Este', lat: 38.716, lng: -8.75 },
];

/** Avisos ativos que abrangem cada freguesia → [{ freguesia, avisos, nivel }] */
export function situacaoPorFreguesia(ativos = []) {
  return freguesias().map((f) => {
    const avisos = ativos.filter((a) => abrangeFreguesia(a, f.nome));
    return { freguesia: f, avisos, nivel: nivelMaisAlto(avisos) };
  });
}

/** Popup de uma freguesia (um elemento de situacaoPorFreguesia): avisos em vigor + marca EXERCÍCIO */
export function htmlPopupFreguesia(s) {
  const f = s.freguesia;
  return html`<strong class="pc-popup-titulo">${f.nome}</strong><span class="texto-suave">Território ${f.zona}</span>
    ${s.avisos.length ? html`<ul class="pc-popup-lista">${s.avisos.map((a) => html`<li><span class="pc-popup-ponto" style="background:${corNivel(a.nivel)}"></span>${a.codigo || ''} · ${nomeNivel(a.nivel)} — ${a.titulo}<br><span class="texto-suave">${rotuloRisco(a.tipo_risco)}</span></li>`)}</ul>` : html`<p class="mt-2 mb-0">Sem avisos à população em vigor.</p>`}
    <p class="mt-2 mb-0 texto-suave">EXERCÍCIO</p>`;
}

/**
 * Cria o mapa dentro de "elemento" e devolve { atualizar(ativos) }.
 * Se o Leaflet não carregar, o mapa fica com uma mensagem e a legenda continua a funcionar.
 */
export async function montarMapa(elemento) {
  let L, mapa, grupo;
  try {
    mapa = await criarMapa(elemento, { limites: LIMITES_CONCELHO });
    L = window.L;
    grupo = L.layerGroup().addTo(mapa);
    for (const z of ZONAS) {
      L.marker([z.lat, z.lng], {
        interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'pc-mapa-zona', html: esc(z.nome), iconSize: null }),
      }).addTo(mapa);
    }
  } catch {
    elemento.innerHTML = html`<div class="mapa-indisponivel">${icone('wifi-off', 18)}Mapa indisponível</div>`;
  }

  return {
    atualizar(ativos) {
      if (!grupo) return;
      grupo.clearLayers();
      for (const s of situacaoPorFreguesia(ativos)) {
        const f = s.freguesia;
        const corPonto = s.nivel ? corNivel(s.nivel) : COR_SEM_AVISO;
        const titulo = `${f.nome_curto || f.nome} — ${s.nivel ? `aviso ${s.nivel}${s.avisos.length > 1 ? ` (${s.avisos.length} avisos)` : ''}` : 'sem avisos'}`;
        // halo por baixo do ponto quando há aviso (destaca a freguesia)
        if (s.nivel) {
          L.circleMarker([f.latitude, f.longitude], { radius: 20, stroke: false, fillColor: corPonto, fillOpacity: 0.22, interactive: false }).addTo(grupo);
        }
        const m = L.circleMarker([f.latitude, f.longitude], {
          radius: s.nivel ? 10 : 7, color: '#ffffff', weight: 2, fillColor: corPonto, fillOpacity: 0.95,
        }).addTo(grupo);
        m.bindTooltip(esc(titulo));
        m.bindPopup(String(htmlPopupFreguesia(s)));
      }
    },
  };
}

/** Legenda (lista das 5 freguesias com a cor e os avisos que as abrangem) */
export function htmlLegendaMapa(ativos = []) {
  const linhas = situacaoPorFreguesia(ativos);
  return html`<div class="pc-mapa-legenda">${['Oeste', 'Este'].map((zona) => html`
    <div class="pc-legenda-zona">
      <p class="pc-legenda-zona-titulo">Território ${zona}</p>
      <ul>${linhas.filter((s) => s.freguesia.zona === zona).map((s) => html`<li title="${s.freguesia.nome}">
        <span class="pc-legenda-ponto" style="background:${s.nivel ? corNivel(s.nivel) : COR_SEM_AVISO}"></span>
        <span class="pc-legenda-nome">${s.freguesia.nome_curto || s.freguesia.nome}</span>
        <span class="pc-legenda-estado"${s.nivel ? html` style="--nivel-cor:${corNivel(s.nivel)}"` : ''}>${s.nivel ? `${nomeNivel(s.nivel)}${s.avisos.length > 1 ? ` ×${s.avisos.length}` : ''}` : 'Sem avisos'}</span>
      </li>`)}</ul>
    </div>`)}</div>`;
}
