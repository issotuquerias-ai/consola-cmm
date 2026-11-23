// =====================================================================================
// paginas/pc/comum.js — ajudas partilhadas pelas secções da Sala de Operações (Proteção Civil)
// -------------------------------------------------------------------------------------
// • Quem pode fazer o quê (texto mostrado nas ações desativadas) e a matriz de competências.
//   ATENÇÃO: isto serve apenas para EXPLICAR no ecrã; quem decide é sempre o servidor
//   (servidor/src/constantes.js → PERMISSOES_PC e servicos/protecao-civil.js).
// • Freguesias, níveis de aviso, ícones por risco/parâmetro, datas para <input>.
// • Marca "EXERCÍCIO" (tudo o que é Proteção Civil nesta consola é uma simulação).
// =====================================================================================
import { html, icone, chip, paraData } from '../../ui.js';
import { rotulo, cor, item, lista, nomeCurtoFreguesia } from '../../constantes.js';
import { obterUtilizador, temPermissao } from '../../sessao.js';

export const TODO_CONCELHO = 'Todo o concelho';
export const PESO_NIVEL = { azul: 1, amarelo: 2, laranja: 3, vermelho: 4 };
export const NIVEIS = ['azul', 'amarelo', 'laranja', 'vermelho'];

// ---------- Utilizador e permissões ----------
export const utilizador = () => obterUtilizador() || {};
export const permissoes = () => utilizador().permissoes || {};
export const pode = (flag) => temPermissao(flag);
export const podeNivel = (nivel) => (permissoes().pc_niveis || []).includes(nivel);

// Quem tem a competência de cada permissão (spec 05 — "Matriz de permissões PC").
export const QUEM_PODE = {
  pc_validar: 'Presidente da Câmara, Vereador(a) com o pelouro ou Coordenador(a) Municipal de Proteção Civil',
  pc_terminar_alertas: 'Presidente da Câmara, Vereador(a) com o pelouro ou Coordenador(a) Municipal de Proteção Civil',
  pc_niveis: 'Presidente da Câmara, Vereador(a) com o pelouro ou Coordenador(a) Municipal (em urgência)',
  pc_situacao_alerta: 'Presidente da Câmara (autoridade municipal de proteção civil)',
  pc_pmepc: 'Presidente da Câmara, ouvida a Comissão Municipal de Proteção Civil',
  pc_cmpc: 'Presidente da Câmara (ou Vereador(a) em substituição)',
  pc_ccom: 'Presidente da Câmara ou Coordenador(a) Municipal de Proteção Civil',
  pc_epm_max: 'Presidente da Câmara (níveis 0 a 4) ou Coordenador(a) Municipal por delegação (até ao nível 2)',
};

/** Base legal de um tipo de decisão (constantes.tipos_evento_pc) */
export const baseLegal = (tipoEvento) => item('tipos_evento_pc', tipoEvento)?.base_legal || '';
/** Permissão exigida por um tipo de decisão */
export const permissaoDe = (tipoEvento) => item('tipos_evento_pc', tipoEvento)?.permissao || '';

// Como cada cargo emite o aviso (DL 2/2019, art. 5.º: a CMPC emite; em urgência, o Coordenador Municipal)
export const EMISSOR_POR_PERFIL = {
  presidente: 'Presidente da Câmara Municipal — Autoridade municipal de proteção civil (pela CMPC)',
  vereador: 'Vereador(a) com o pelouro da Proteção Civil — competência delegada',
  coordenador_pc: 'Coordenador(a) Municipal de Proteção Civil — urgência (DL n.º 2/2019, art. 5.º, n.º 2)',
  tecnico_pc: 'A designar na validação (Coordenador(a) Municipal, Vereador(a) ou Presidente)',
};

/**
 * Matriz de competências mostrada no separador "Cargos e competências".
 * Valores: true (✔), false (—) ou um texto curto (ex.: 'até ao nível 2').
 */
export const MATRIZ_PC = [
  { acao: 'Preparar avisos à população (rascunho)', base: 'Lei n.º 65/2007, art. 10.º',
    valores: { presidente: true, vereador: true, coordenador_pc: true, tecnico_pc: true } },
  { acao: 'Validar e emitir avisos (azul a vermelho)', base: 'DL n.º 2/2019, art. 5.º',
    valores: { presidente: true, vereador: 'delegação', coordenador_pc: 'urgência', tecnico_pc: false } },
  { acao: 'Terminar avisos (fim de situação)', base: 'DL n.º 2/2019, art. 5.º',
    valores: { presidente: true, vereador: true, coordenador_pc: true, tecnico_pc: false } },
  { acao: 'Declarar / cessar a situação de alerta', evento: 'declarar_situacao_alerta',
    valores: { presidente: true, vereador: false, coordenador_pc: false, tecnico_pc: false } },
  { acao: 'Ativar / desativar o PMEPC', evento: 'ativar_pmepc',
    valores: { presidente: 'ouvida a CMPC', vereador: false, coordenador_pc: false, tecnico_pc: false } },
  { acao: 'Convocar a Comissão Municipal (CMPC)', evento: 'convocar_cmpc',
    valores: { presidente: true, vereador: 'substituição', coordenador_pc: false, tecnico_pc: false } },
  { acao: 'Ativar / desativar o CCOM', evento: 'ativar_ccom',
    valores: { presidente: true, vereador: false, coordenador_pc: true, tecnico_pc: false } },
  { acao: 'Estado de Prontidão Municipal (EPM)', evento: 'alterar_epm',
    valores: { presidente: 'níveis 0–4', vereador: false, coordenador_pc: 'até ao nível 2', tecnico_pc: false } },
  { acao: 'Comunicado de ponto de situação (Modelo 6)', evento: 'ponto_situacao',
    valores: { presidente: true, vereador: true, coordenador_pc: true, tecnico_pc: false } },
  { acao: 'Entradas externas simuladas (IPMA, PIR, EPE)', base: 'Exercício — dados de fontes externas',
    valores: { presidente: true, vereador: true, coordenador_pc: true, tecnico_pc: true } },
];
export const PERFIS_PC = ['presidente', 'vereador', 'coordenador_pc', 'tecnico_pc'];

// ---------- Marca de exercício ----------
export function tagExercicio({ mini = false } = {}) {
  return html`<span class="tag-exercicio${mini ? ' pc-tag-mini' : ''}" title="Simulação — nada disto é real">Exercício</span>`;
}

// ---------- Níveis de aviso ----------
export const corNivel = (nivel) => cor('niveis_alerta', nivel);
export const nomeNivel = (nivel) => String(nivel || '').toUpperCase();

/** Nível mais grave de uma lista de avisos (ou null) */
export function nivelMaisAlto(alertas = []) {
  let melhor = null;
  for (const a of alertas) if (!melhor || (PESO_NIVEL[a.nivel] || 0) > (PESO_NIVEL[melhor] || 0)) melhor = a.nivel;
  return melhor;
}

/** Chip sólido do nível ("Laranja") */
export function chipNivelPc(nivel, opcoes = {}) {
  const r = item('niveis_alerta', nivel)?.rotulo || nivel;
  return chip(String(r).split(' — ')[0], corNivel(nivel), { solido: true, ...opcoes });
}

// ---------- Freguesias ----------
export const freguesias = () => lista('freguesias');

/** ['Canha', 'União das Freguesias de Pegões'] → 'Canha, Pegões' */
export function textoFreguesias(nomes = []) {
  if (!nomes?.length) return '—';
  return nomes.map((n) => (n === TODO_CONCELHO ? TODO_CONCELHO : nomeCurtoFreguesia(n))).join(', ');
}

/** O aviso abrange esta freguesia? (nome oficial) */
export function abrangeFreguesia(alerta, nome) {
  const lista = alerta?.freguesias || [];
  if (lista.includes(TODO_CONCELHO)) return true;
  const curto = nomeCurtoFreguesia(nome);
  return lista.some((f) => f === nome || f === curto || nomeCurtoFreguesia(f) === curto);
}

// ---------- Ícones ----------
const ICONE_RISCO = {
  cheia: 'ondas', meteorologia: 'vento', incendio_rural: 'chama', incendio_urbano: 'chama', onda_calor: 'termometro',
  vaga_frio: 'termometro', sismo: 'atividade', tsunami: 'ondas', materias_perigosas: 'alerta-triangulo',
  acidente_rodoviario: 'camiao', acidente_ferroviario: 'percurso', colapso_estrutura: 'predio',
  falha_infraestrutura: 'construcao', evento_multidao: 'users', outro: 'alerta-circulo',
};
export const iconeRisco = (risco) => ICONE_RISCO[risco] || 'alerta-triangulo';

const ICONE_PARAMETRO = {
  precipitacao: 'chuva', vento: 'vento', trovoada: 'raio', tempo_quente: 'termometro', tempo_frio: 'termometro',
  nevoeiro: 'olho-fechado', agitacao_maritima: 'ondas', neve: 'chuva',
};
export const iconeParametro = (p) => ICONE_PARAMETRO[p] || 'chuva';

export const rotuloRisco = (r) => rotulo('riscos', r);
export const rotuloTipoAviso = (t) => item('tipos_aviso', t)?.rotulo || (t === 'acao' ? 'Aviso de ação' : 'Aviso preventivo');

// ---------- Datas ----------
const dois = (n) => String(n).padStart(2, '0');

/** Date → 'AAAA-MM-DDTHH:MM' (valor de um <input type="datetime-local">) */
export function paraInputDataHora(d) {
  const x = paraData(d);
  if (!x) return '';
  return `${x.getFullYear()}-${dois(x.getMonth() + 1)}-${dois(x.getDate())}T${dois(x.getHours())}:${dois(x.getMinutes())}`;
}

/** Agora + n horas, arredondado à hora seguinte */
export function daquiA(horas) {
  const d = new Date(Date.now() + horas * 3600000);
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}

/** '10/10 14:05' (sem o ano) */
export function dataHoraCurta(valor) {
  const d = paraData(valor);
  if (!d) return '—';
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)} ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

// ---------- Ajudas de interface ----------
/** Linha "Competência de: X · base legal" mostrada quando o utilizador não pode fazer a ação */
export function semCompetencia(flag, base) {
  return html`<p class="pc-sem-competencia">${icone('cadeado', 14)}<span>Competência de: <strong>${QUEM_PODE[flag] || '—'}</strong>${base ? html` · ${base}` : ''}</span></p>`;
}

/** Bloco de informação discreto (usado dentro dos modais) */
export function notaInfo(texto, { icone: ic = 'info', classe = '' } = {}) {
  return html`<div class="pc-nota ${classe}">${icone(ic, 16)}<div>${texto}</div></div>`;
}
