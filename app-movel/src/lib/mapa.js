// Mapa do concelho (separador "Mapa"): pedido à API e regras usadas pelo ecrã do mapa e pelo
// botão «Como chegar» (cartão do mapa e ecrã da tarefa).
//
// Quem tem o mapa (utilizador.permissoes.ver_mapa): as unidades que trabalham sobretudo na rua
// (fiscalização, urbanismo, obras e serviços urbanos, ambiente, veterinário, florestal, águas e
// saneamento do SMAS), as chefias que as gerem e a Proteção Civil.
//   GET /api/mapa → { ambito, ocorrencias, sem_localizacao, unidades, total }
//     ambito 'unidade'  → as ocorrências das unidades que a pessoa chefia e as tarefas em que está na equipa;
//     ambito 'concelho' → todas as ocorrências do concelho (Proteção Civil e visão global).
//   Só vêm as ocorrências COM coordenadas e só dados operacionais (nunca o munícipe nem a descrição;
//   da equipa só as contagens). pode_abrir = false → a ocorrência é tratada por outra unidade e a
//   pessoa não a pode abrir: o ecrã mostra "Tratada por <sigla>" em vez de «Abrir».
//   Quem não chefia nenhuma unidade (os trabalhadores de terreno) só tem no mapa as SUAS tarefas.
//
// Tal como tarefas.js, este ficheiro não usa React Native: as regras podem ser testadas em Node
// contra o servidor (filtros e textos, região do mapa, grupos e aspeto dos marcadores, lugar do
// cartão e dos botões por cima do mapa e endereços do «Como chegar»).
import { api } from './api';
import { cor, listar, rotulo } from './constantes';
import { plural } from './formatacao';
import { urlMapa } from './tarefas';
import { cores, espaco } from '../tema';

// ---------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------

/**
 * Ocorrências do mapa: só as abertas (a "resolvida" conta como aberta).
 * Com { fechadas: true } junta as encerradas/arquivadas nos últimos 30 dias.
 */
export const obterMapa = ({ fechadas = false } = {}) => api(`/api/mapa${fechadas ? '?fechadas=1' : ''}`);

// ---------------------------------------------------------------------------
// Âmbito e filtros (topo do ecrã)
// ---------------------------------------------------------------------------

export const TEXTOS_AMBITO = {
  unidade: 'As suas tarefas e as ocorrências das suas unidades',
  concelho: 'Todo o concelho — Proteção Civil',
};

/** Frase do âmbito ('unidade' | 'concelho') mostrada no topo do mapa. */
export function textoAmbito(ambito, permissoes = {}) {
  if (ambito !== 'concelho') return TEXTOS_AMBITO.unidade;
  // Visão global sem Proteção Civil (não acontece nos dados de demonstração, mas o texto fica certo)
  if (permissoes?.visao_global && !permissoes?.protecao_civil) return 'Todo o concelho — visão global';
  return TEXTOS_AMBITO.concelho;
}

/**
 * true se o mapa só pode ter as tarefas da própria pessoa: âmbito 'unidade' sem unidades geridas
 * (ex.: os trabalhadores de terreno). O servidor junta as ocorrências das unidades que a pessoa
 * chefia às tarefas em que ela está na equipa; sem unidades geridas, ficam só as tarefas.
 */
export function soAsMinhasTarefas(ambito, utilizador) {
  return ambito === 'unidade' && !(utilizador?.unidades_geridas?.length > 0);
}

/**
 * Nota por baixo da frase do âmbito (ou null): a mesma da consola para quem só vê as suas tarefas,
 * para a frase "…as ocorrências das suas unidades" não prometer o que o mapa não mostra.
 */
export function notaAmbito(ambito, utilizador) {
  return soAsMinhasTarefas(ambito, utilizador) ? 'Aparecem as ocorrências em que faz parte da equipa enviada ao local.' : null;
}

export const FILTROS_MAPA = [
  { valor: 'todas', rotulo: 'Todas' },
  { valor: 'minhas', rotulo: 'As minhas tarefas' },
  { valor: 'urgentes', rotulo: 'Urgentes' },
];

/** true se a pessoa é elemento ATIVO da equipa desta ocorrência (o servidor envia minha_tarefa). */
export const eMinhaTarefa = (oc) => Boolean(oc?.minha_tarefa);

/**
 * true se a prioridade é urgente: o filtro «Urgentes» e o contorno vermelho do marcador (o mesmo
 * "Urgente" da legenda). As de prioridade alta não contam — no resto da app são "Prioridade alta".
 */
export const eUrgente = (oc) => oc?.prioridade === 'urgente';

/** true se a prioridade é urgente ou alta (marcador maior e chip da prioridade no cartão). */
export const eUrgenteOuAlta = (oc) => oc?.prioridade === 'urgente' || oc?.prioridade === 'alta';

/** Aplica um dos FILTROS_MAPA (a ordem do servidor mantém-se: urgentes e altas primeiro). */
export function filtrarMapa(lista = [], filtro = 'todas') {
  if (filtro === 'minhas') return lista.filter(eMinhaTarefa);
  if (filtro === 'urgentes') return lista.filter(eUrgente);
  return lista;
}

/**
 * Textos do cartão "sem ocorrências" (conforme o filtro, o âmbito e se a pessoa só vê as suas
 * tarefas) → { icone, cor, titulo, mensagem }. Para quem só vê as suas tarefas, o texto é o da consola.
 */
export function textosMapaVazio(filtro, { ambito, soTarefas = false } = {}) {
  if (filtro === 'minhas') {
    return {
      icone: 'person-outline',
      cor: cores.primaria,
      titulo: 'Sem tarefas suas no mapa',
      mensagem: 'As ocorrências em que está na equipa aparecem aqui (as que têm localização).',
    };
  }
  if (filtro === 'urgentes') {
    return {
      icone: 'checkmark-circle-outline',
      cor: cores.sucesso,
      titulo: 'Sem ocorrências urgentes',
      mensagem: 'Não há ocorrências abertas com prioridade urgente.',
    };
  }
  let mensagem = 'As ocorrências abertas das suas unidades e as suas tarefas aparecem aqui quando têm localização.';
  if (ambito === 'concelho') mensagem = 'Não há ocorrências abertas com localização no concelho.';
  else if (soTarefas) {
    mensagem =
      'Não tem tarefas ativas com localização. Quando a chefia o(a) incluir numa equipa, a ocorrência aparece aqui.';
  }
  return { icone: 'map-outline', cor: cores.primaria, titulo: 'Sem ocorrências no mapa', mensagem };
}

/**
 * Explicação de "N sem localização" (toque na legenda). Quem não está na Proteção Civil encontra-as
 * nas suas listas; a Proteção Civil vê o concelho todo, mas muitas não são dela (nem as pode abrir).
 */
export function textoSemLocalizacao(n, ambito) {
  const uma = n === 1;
  const inicio = `${plural(n, 'ocorrência não tem', 'ocorrências não têm')} coordenadas e por isso não ${uma ? 'aparece' : 'aparecem'} no mapa.`;
  if (ambito === 'concelho') {
    return `${inicio} ${uma ? 'É tratada pela unidade responsável, que a vê' : 'São tratadas pelas unidades responsáveis, que as veem'} nas suas listas.`;
  }
  return `${inicio} Pode ${uma ? 'consultá-la' : 'consultá-las'} nas listas da app ou na consola.`;
}

// ---------------------------------------------------------------------------
// Região do mapa (formato do react-native-maps: centro + "deltas" em graus)
// ---------------------------------------------------------------------------

// O concelho do Montijo é descontínuo: a zona oeste (Montijo e Afonsoeiro, Atalaia e Alto
// Estanqueiro-Jardia, Sarilhos Grandes) e a zona este (Canha e Pegões), separadas por território
// de concelhos vizinhos.
export const ZONAS_CONCELHO = {
  oeste: { latMin: 38.66, latMax: 38.8, lngMin: -9.01, lngMax: -8.9 },
  este: { latMin: 38.64, latMax: 38.76, lngMin: -8.8, lngMax: -8.59 },
};

const MARGEM = 0.3; // 30 % de folga à volta das ocorrências (não ficam coladas à borda)
const DELTA_RUA = 0.012; // ≈ 1,3 km: vista de rua (uma só ocorrência ou «A minha localização»)

// Limites que contêm todos os limites da lista
function juntarLimites(lista) {
  return {
    latMin: Math.min(...lista.map((l) => l.latMin)),
    latMax: Math.max(...lista.map((l) => l.latMax)),
    lngMin: Math.min(...lista.map((l) => l.lngMin)),
    lngMax: Math.max(...lista.map((l) => l.lngMax)),
  };
}

// Região que mostra os limites, com uma margem (fração do tamanho) e um tamanho mínimo
function regiaoDosLimites({ latMin, latMax, lngMin, lngMax }, { margem = 0, deltaMinimo = 0 } = {}) {
  return {
    latitude: (latMin + latMax) / 2,
    longitude: (lngMin + lngMax) / 2,
    latitudeDelta: Math.max((latMax - latMin) * (1 + margem), deltaMinimo),
    longitudeDelta: Math.max((lngMax - lngMin) * (1 + margem), deltaMinimo),
  };
}

/** Região com o concelho inteiro (as duas zonas). */
export const REGIAO_CONCELHO = regiaoDosLimites(juntarLimites(Object.values(ZONAS_CONCELHO)), { margem: 0.05 });

/** true se a ocorrência (ou posição) tem latitude e longitude válidas. */
export function temCoordenadas(oc) {
  return (
    oc?.latitude != null &&
    oc?.longitude != null &&
    Number.isFinite(Number(oc.latitude)) &&
    Number.isFinite(Number(oc.longitude))
  );
}

/**
 * Região que mostra todos os pontos ({ latitude, longitude }) com folga; um só ponto (ou pontos
 * muito juntos) fica numa vista de rua (deltaMinimo). Devolve null se nenhum ponto tiver coordenadas.
 */
export function regiaoParaPontos(pontos = [], { deltaMinimo = DELTA_RUA } = {}) {
  const validos = pontos.filter(temCoordenadas);
  if (validos.length === 0) return null;
  const lats = validos.map((p) => Number(p.latitude));
  const lngs = validos.map((p) => Number(p.longitude));
  return regiaoDosLimites(
    { latMin: Math.min(...lats), latMax: Math.max(...lats), lngMin: Math.min(...lngs), lngMax: Math.max(...lngs) },
    { margem: MARGEM, deltaMinimo },
  );
}

/** Região inicial (e do botão «Ver tudo»): ajustada às ocorrências ou, sem nenhuma, o concelho inteiro. */
export function regiaoDasOcorrencias(ocorrencias = []) {
  return regiaoParaPontos(ocorrencias) ?? REGIAO_CONCELHO;
}

/** Vista de rua à volta de um ponto (ex.: «A minha localização»). */
export function regiaoEmTorno(ponto, delta = DELTA_RUA) {
  return {
    latitude: Number(ponto.latitude),
    longitude: Number(ponto.longitude),
    latitudeDelta: delta,
    longitudeDelta: delta,
  };
}

// ---------------------------------------------------------------------------
// Cartão e botões por cima do mapa (medidas em pontos, vindas do onLayout do ecrã)
// ---------------------------------------------------------------------------

const FRACAO_CARTAO = 0.55; // o cartão da ocorrência ocupa no máximo 55 % da área do mapa…
const CARTAO_MINIMO = 190; // …mas nunca menos do que isto (1.ª linha, um pouco do meio e os botões)
const ALTURA_BOTOES_MAPA = 48 + espaco.sm + 48; // os dois botões redondos, um por cima do outro

/**
 * Altura máxima do cartão da ocorrência escolhida (o meio do cartão faz scroll quando não cabe):
 * em telemóveis pequenos (ex.: iPhone SE) o cartão inteiro tapava a maior parte do mapa.
 * Sem a área medida devolve undefined (sem limite).
 */
export function alturaMaximaCartao(alturaArea) {
  if (!(alturaArea > 0)) return undefined;
  return Math.max(CARTAO_MINIMO, Math.round(alturaArea * FRACAO_CARTAO));
}

/**
 * "bottom" dos botões redondos («A minha localização» e «Ver tudo»): por cima do que está em baixo
 * (cartão + margem), à direita. Devolve null quando não cabem entre a legenda (em cima) e o cartão:
 * ficam escondidos enquanto esse cartão estiver aberto (nunca por cima da legenda ou do cabeçalho).
 * @param medidas { alturaArea, ocupadoEmCima (aviso + legenda), ocupadoEmBaixo (cartão + margem, ou 0) }
 */
export function posicaoBotoesMapa({ alturaArea, ocupadoEmCima = 0, ocupadoEmBaixo = 0 }) {
  const bottom = ocupadoEmBaixo + espaco.md;
  if (!(alturaArea > 0)) return bottom; // ainda sem medidas: fica onde ficava
  const topoBotoes = alturaArea - bottom - ALTURA_BOTOES_MAPA;
  return topoBotoes >= ocupadoEmCima + espaco.sm ? bottom : null;
}

/**
 * Centro do mapa para a ocorrência escolhida ficar a meio do espaço livre entre a legenda (em cima)
 * e o cartão (em baixo), sem mudar o zoom. A região visível ocupa a área toda (latitudeDelta = altura
 * da área); para tão pouca distância, a diferença da projeção de Mercator não se nota.
 * Sem a área medida, põe o marcador a 30 % do topo (como antes de haver medidas).
 * @param medidas { alturaArea, ocupadoEmCima (aviso + legenda), ocupadoEmBaixo (cartão + margem) }
 */
export function centroAcimaDoCartao(oc, regiao, { alturaArea, ocupadoEmCima = 0, ocupadoEmBaixo = 0 } = {}) {
  const latitude = Number(oc.latitude);
  const longitude = Number(oc.longitude);
  if (!(alturaArea > 0)) return { latitude: latitude - regiao.latitudeDelta * 0.2, longitude };
  // o marcador tem de ficar (ocupadoEmBaixo − ocupadoEmCima) / 2 pontos acima do centro da área
  const acimaDoCentro = (ocupadoEmBaixo - ocupadoEmCima) / 2;
  return { latitude: latitude - (regiao.latitudeDelta * acimaDoCentro) / alturaArea, longitude };
}

// ---------------------------------------------------------------------------
// Marcadores e legenda
// ---------------------------------------------------------------------------

/** Cor do marcador = cor do estado da ocorrência (as mesmas das listas e da consola). */
export const corMarcador = (oc, constantes) => cor(constantes, 'estados_ocorrencia', oc?.estado);

const DIAMETRO = { normal: 18, grande: 26 }; // grande = prioridade urgente ou alta
const ANEL = { largura: 3, folga: 2 }; // anel das MINHAS tarefas (folga branca entre o anel e o círculo)
const AUREOLA = 8; // auréola do marcador selecionado

/**
 * Aspeto do marcador de uma ocorrência (um círculo da cor do estado):
 *   urgente ou alta → maior · urgente → contorno vermelho (as outras: contorno branco)
 *   a minha tarefa  → anel azul-escuro à volta · selecionado → auréola da cor do estado
 * @returns {{ cor, diametro, contorno: { cor, largura }, anel: null | { cor, largura, folga },
 *             aureola, tamanho, zIndex }}  (tamanho = largura total do desenho, em pontos)
 */
export function aspetoMarcador(oc, { constantes, selecionado = false } = {}) {
  const urgente = eUrgente(oc);
  const diametro = eUrgenteOuAlta(oc) ? DIAMETRO.grande : DIAMETRO.normal;
  const anel = eMinhaTarefa(oc) ? { cor: cores.primariaEscura, ...ANEL } : null;
  const aureola = selecionado ? AUREOLA : 0;
  const comAnel = anel ? diametro + 2 * (anel.largura + anel.folga) : diametro;
  return {
    cor: corMarcador(oc, constantes),
    diametro,
    contorno: urgente ? { cor: cores.perigo, largura: 3 } : { cor: cores.superficie, largura: 2 },
    anel,
    aureola,
    tamanho: comAnel + 2 * aureola,
    // Por cima fica o selecionado, depois as minhas tarefas e depois urgente > alta > restantes
    zIndex: (selecionado ? 100 : 0) + (anel ? 10 : 0) + (urgente ? 3 : eUrgenteOuAlta(oc) ? 2 : 1),
  };
}

/**
 * Legenda: quantas ocorrências há em cada estado (só os estados presentes), pela ordem das
 * constantes (Registada, Encaminhada, Equipa enviada…). → [{ chave, rotulo, cor, n }]
 */
export function contarPorEstado(lista = [], constantes) {
  const contagens = new Map();
  for (const oc of lista) contagens.set(oc.estado, (contagens.get(oc.estado) ?? 0) + 1);
  const ordem = listar(constantes, 'estados_ocorrencia').map((e) => e.chave);
  const posicao = (chave) => (ordem.includes(chave) ? ordem.indexOf(chave) : ordem.length);
  return [...contagens.keys()]
    .sort((a, b) => posicao(a) - posicao(b))
    .map((chave) => ({
      chave,
      rotulo: rotulo(constantes, 'estados_ocorrencia', chave),
      cor: cor(constantes, 'estados_ocorrencia', chave),
      n: contagens.get(chave),
    }));
}

/**
 * Resumo da equipa ATIVA para o cartão: 'Equipa: 2 · 1 no local' ou 'Sem equipa enviada'.
 * Os mesmos textos e a mesma ordem do popup da consola (consola-pwa/js/paginas/mapa.js), para a mesma
 * ocorrência dizer o mesmo no PC e no telemóvel: a caminho · no local · concluiu · por iniciar.
 * (O servidor só envia contagens — nunca os nomes das pessoas.)
 */
export function resumoEquipa(equipa) {
  const total = Number(equipa?.total) || 0;
  if (total === 0) return 'Sem equipa enviada';
  const partes = [`Equipa: ${total}`];
  if (equipa.a_caminho) partes.push(`${equipa.a_caminho} a caminho`);
  if (equipa.no_local) partes.push(`${equipa.no_local} no local`);
  if (equipa.concluidos) partes.push(`${equipa.concluidos} ${Number(equipa.concluidos) === 1 ? 'concluiu' : 'concluíram'}`);
  if (equipa.notificados) partes.push(`${equipa.notificados} por iniciar`);
  return partes.join(' · ');
}

// ---------------------------------------------------------------------------
// Grupos de marcadores (ocorrências que, na vista atual, ficariam umas por cima das outras)
// ---------------------------------------------------------------------------
// Com o concelho inteiro à vista (ex.: Proteção Civil), as ocorrências da cidade ficavam todas
// empilhadas em poucos pontos do ecrã. Agora as que estão a menos de RAIO_GRUPO pontos juntam-se
// num grupo (círculo azul-escuro com o número); tocar no grupo aproxima o mapa até se separarem.

const RAIO_GRUPO = 40; // pontos: marcadores mais perto do que isto (no ecrã) juntam-se num grupo
// Com mais zoom do que isto (≈ 500 m de largura) nunca se agrupa: vê-se cada ocorrência
export const DELTA_SEM_GRUPOS = 0.006;

// Coordenada vertical da projeção dos mapas (Mercator), na mesma escala da longitude: assim
// latitude e longitude convertem-se em pontos do ecrã com o mesmo fator.
const yMercator = (latitude) => (Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360)) * 180) / Math.PI;

/**
 * Junta as ocorrências que, na vista atual, ficariam a menos de RAIO_GRUPO pontos umas das outras.
 * Percorre a lista pela ordem do servidor (urgentes e altas primeiro): cada ocorrência entra no
 * primeiro grupo cujo marcador esteja perto; senão começa um grupo novo, no seu lugar. Assim os
 * marcadores desenhados ficam sempre afastados uns dos outros e os grupos só dependem do zoom (não
 * mudam ao arrastar o mapa).
 * Sem região ou largura (antes de o mapa ser medido) ou com muito zoom: cada ocorrência sozinha.
 * @param regiao     região visível ({ latitude, longitude, latitudeDelta, longitudeDelta })
 * @param larguraDp  largura do mapa, em pontos
 * @returns [{ chave, latitude, longitude, ocorrencias }]  (com 1 ocorrência = marcador normal)
 */
export function agruparMarcadores(ocorrencias = [], regiao, larguraDp) {
  const validas = ocorrencias.filter(temCoordenadas);
  if (!regiao || !(larguraDp > 0) || !(regiao.longitudeDelta > DELTA_SEM_GRUPOS)) return validas.map((oc) => grupoDe([oc]));
  const pontosPorGrau = larguraDp / regiao.longitudeDelta;
  const grupos = [];
  for (const oc of validas) {
    const x = Number(oc.longitude) * pontosPorGrau;
    const y = yMercator(Number(oc.latitude)) * pontosPorGrau;
    const perto = grupos.find((g) => Math.hypot(g.x - x, g.y - y) < RAIO_GRUPO);
    if (perto) perto.ocorrencias.push(oc);
    else grupos.push({ x, y, ocorrencias: [oc] });
  }
  return grupos.map((g) => grupoDe(g.ocorrencias));
}

// Grupo desenhado no lugar da 1.ª ocorrência (a mais importante, pela ordem do servidor)
function grupoDe(ocorrencias) {
  const [primeira] = ocorrencias;
  return {
    chave: ocorrencias.length === 1 ? `oc-${primeira.id}` : `grupo-${primeira.id}-${ocorrencias.length}`,
    latitude: Number(primeira.latitude),
    longitude: Number(primeira.longitude),
    ocorrencias,
  };
}

/**
 * Aspeto de um grupo: círculo azul-escuro com o número de ocorrências; contorno vermelho se tiver
 * alguma urgente e anel (como nos marcadores) se tiver alguma tarefa minha.
 * @returns {{ texto, cor, corTexto, diametro, contorno, anel, tamanho, zIndex }}
 */
export function aspetoGrupo(grupo) {
  const n = grupo?.ocorrencias?.length ?? 0;
  const urgente = Boolean(grupo?.ocorrencias?.some(eUrgente));
  const anel = grupo?.ocorrencias?.some(eMinhaTarefa) ? { cor: cores.primariaEscura, ...ANEL } : null;
  const diametro = n < 10 ? 30 : 34;
  return {
    texto: n > 99 ? '99+' : String(n),
    cor: cores.primariaEscura,
    corTexto: cores.textoInverso,
    diametro,
    contorno: urgente ? { cor: cores.perigo, largura: 3 } : { cor: cores.superficie, largura: 2 },
    anel,
    tamanho: anel ? diametro + 2 * (anel.largura + anel.folga) : diametro,
    // por cima dos marcadores normais, por baixo do escolhido
    zIndex: (anel ? 10 : 0) + 5,
  };
}

/**
 * Região para onde o mapa vai ao tocar num grupo: mostra as ocorrências do grupo com folga. Pode
 * aproximar mais do que a vista de rua, até deixar de haver grupos (DELTA_SEM_GRUPOS), para que
 * ocorrências muito perto umas das outras também se separem.
 */
export function regiaoDoGrupo(grupo) {
  return regiaoParaPontos(grupo?.ocorrencias ?? [], { deltaMinimo: DELTA_SEM_GRUPOS * 0.8 });
}

// ---------------------------------------------------------------------------
// «Como chegar» (direções de carro na app de mapas do telemóvel)
// ---------------------------------------------------------------------------

const destino = (oc) => `${Number(oc.latitude)},${Number(oc.longitude)}`;

/**
 * Endereço do «Como chegar» até à ocorrência.
 *   plataforma 'ios'     → Mapas da Apple: http://maps.apple.com/?daddr=38.7071,-8.9749&dirflg=d
 *   'android' (e outras) → Google Maps:    https://www.google.com/maps/dir/?api=1&destination=38.7071,-8.9749&travelmode=driving
 * Sem coordenadas, pesquisa a morada no Google Maps (o mesmo endereço do «Abrir no mapa» — urlMapa).
 * @returns {string|null} null se não houver coordenadas nem morada
 */
export function urlComoChegar(oc, plataforma = 'android') {
  if (!temCoordenadas(oc)) return urlMapa(oc);
  if (plataforma === 'ios') return `http://maps.apple.com/?daddr=${destino(oc)}&dirflg=d`;
  return `https://www.google.com/maps/dir/?api=1&destination=${destino(oc)}&travelmode=driving`;
}

/**
 * Aplicações oferecidas no «Como chegar» → [{ rotulo, url }]
 *   iPhone com coordenadas: a pessoa escolhe (Mapas da Apple ou Google Maps);
 *   Android, ou sem coordenadas: só o Google Maps (abre a app, se estiver instalada, ou o browser).
 */
export function opcoesComoChegar(oc, plataforma = 'android') {
  if (plataforma === 'ios' && temCoordenadas(oc)) {
    return [
      { rotulo: 'Mapas da Apple', url: urlComoChegar(oc, 'ios') },
      { rotulo: 'Google Maps', url: urlComoChegar(oc, 'android') },
    ];
  }
  const url = urlComoChegar(oc, 'android');
  return url ? [{ rotulo: 'Google Maps', url }] : [];
}
