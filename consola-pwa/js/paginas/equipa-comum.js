// =====================================================================================
// paginas/equipa-comum.js — ajudas partilhadas pelas páginas de equipa e assiduidade
// (e também por notificações, perfil, alertas e visão municipal)
// -------------------------------------------------------------------------------------
// • garantirEstilos(): carrega css/paginas/equipa.css uma única vez (<link> idempotente);
// • datas: somarDiasIso, somarMeses, mesAtual, nomeMes, diaSemana, letraDiaSemana, dataCurtaDia;
// • assiduidade: infoEstado, chipAssiduidade, opcoesEstados (select agrupado), duracao;
// • Proteção Civil: iconeRisco (ícone para cada tipo de risco).
// =====================================================================================
import { el, chip, chipEstado, paraData, dataIso, formatarData } from '../ui.js';
import { item, lista, rotulo } from '../constantes.js';

// ---------- Estilos da área (um único <link>, à espera que carregue para evitar "saltos") ----------
let promessaEstilos = null;

export function garantirEstilos() {
  if (promessaEstilos) return promessaEstilos;
  if (document.querySelector('link[data-estilos="equipa"]')) {
    promessaEstilos = Promise.resolve();
    return promessaEstilos;
  }
  promessaEstilos = new Promise((resolver) => {
    const link = el('link', { rel: 'stylesheet', href: '/css/paginas/equipa.css', 'data-estilos': 'equipa' });
    // Sem o CSS a página continua a funcionar: nunca ficamos à espera mais de 1,5 s
    link.addEventListener('load', () => resolver());
    link.addEventListener('error', () => resolver());
    setTimeout(resolver, 1500);
    document.head.append(link);
  });
  return promessaEstilos;
}

// ---------- Datas ----------
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const LETRAS_DIAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];   // domingo, segunda, ..., sábado

/** 'AAAA-MM-DD' ± n dias */
export function somarDiasIso(iso, n) {
  const d = paraData(iso) || new Date();
  d.setDate(d.getDate() + n);
  return dataIso(d);
}

/** 'AAAA-MM' ± n meses */
export function somarMeses(mes, n) {
  const [a, m] = String(mes).split('-').map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export const mesAtual = () => dataIso().slice(0, 7);
export const hojeIso = () => dataIso();

/** '2026-10' → 'outubro de 2026' */
export function nomeMes(mes) {
  const [a, m] = String(mes).split('-').map(Number);
  return `${MESES[m - 1] || ''} de ${a}`;
}

/** 'quinta-feira' */
export const diaSemana = (iso) => DIAS[paraData(iso)?.getDay() ?? 0];
/** 'Q' (letra do dia da semana para o mapa mensal) */
export const letraDiaSemana = (iso) => LETRAS_DIAS[paraData(iso)?.getDay() ?? 0];
/** 'qui., 08/10' */
export function dataCurtaDia(iso) {
  const d = paraData(iso);
  return d ? `${DIAS_CURTOS[d.getDay()]}., ${formatarData(d).slice(0, 5)}` : '—';
}
/** 'quinta-feira, 08/10/2026' */
export const dataComDia = (iso) => `${diaSemana(iso)}, ${formatarData(iso)}`;
export const ehFimDeSemana = (iso) => [0, 6].includes(paraData(iso)?.getDay());

/** Minutos entre duas horas 'HH:MM' (null se faltar alguma) */
export function minutosEntre(inicio, fim) {
  if (!inicio || !fim) return null;
  const [h1, m1] = inicio.split(':').map(Number);
  const [h2, m2] = fim.split(':').map(Number);
  const r = (h2 * 60 + m2) - (h1 * 60 + m1);
  return r >= 0 ? r : null;
}

/** 534 → '8 h 54 min' */
export function duracao(minutos) {
  if (minutos == null) return '—';
  const h = Math.floor(minutos / 60);
  const m = Math.round(minutos % 60);
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, '0')} min` : `${h} h`;
}

// ---------- Estados de assiduidade (constantes do servidor) ----------
export const GRUPOS_CONTA = {
  presenca: 'Presença',
  ausencia_justificada: 'Ausência justificada',
  ausencia_injustificada: 'Ausência injustificada',
  folga: 'Folga / descanso',
};

/** { rotulo, cor, letra, conta_como } de um estado (com valores de recurso) */
export function infoEstado(estado) {
  return item('estados_assiduidade', estado) || { rotulo: estado || '—', cor: '#94a3b8', letra: '?', conta_como: null };
}

export const contaComo = (estado) => infoEstado(estado).conta_como;

// Rótulos curtos para as células do calendário (o rótulo completo fica no title)
const ROTULOS_CURTOS = {
  presente: 'Ao serviço', servico_externo: 'Serv. externo', teletrabalho: 'Teletrabalho', piquete: 'Piquete',
  formacao: 'Formação', ferias: 'Férias', baixa_medica: 'Doença', assistencia_familia: 'Assist. familiar',
  acidente_servico: 'Acid. serviço', licenca_parental: 'Lic. parental', falta_justificada: 'Falta just.',
  falta_injustificada: 'Falta injust.', dispensa: 'Dispensa', folga: 'Folga',
};

/** 'servico_externo' → 'Serv. externo' (estados novos: a parte antes de « / ») */
export function rotuloCurtoEstado(estado) {
  return ROTULOS_CURTOS[estado] || String(infoEstado(estado).rotulo).split(' / ')[0];
}

/** Estados de um dado tipo de contagem: estadosQueContam('presenca') → ['presente', ...] */
export function estadosQueContam(tipo) {
  return lista('estados_assiduidade').filter((e) => e.conta_como === tipo).map((e) => e.chave);
}

/** Chip de um estado de assiduidade; pendente=true → "Justificação pendente" tracejado */
export function chipAssiduidade(estado, { pendente = false, pequeno = false } = {}) {
  if (pendente) {
    const s = item('situacoes_assiduidade', 'justificacao_pendente');
    return chip(s?.rotulo || 'Justificação pendente', s?.cor || '#f97316', { classe: 'tracejado', pequeno, titulo: 'A aguardar a decisão da chefia' });
  }
  if (!estado) {
    return chip('Sem registo', '#94a3b8', { pequeno });
  }
  return chipEstado('estados_assiduidade', estado, { pequeno });
}

/** Opções do <select> de estados, agrupadas (Presença / Ausência justificada / ...) */
export function opcoesEstados() {
  return lista('estados_assiduidade').map((e) => ({
    valor: e.chave,
    rotulo: `${e.letra} — ${e.rotulo}`,
    grupo: GRUPOS_CONTA[e.conta_como] || 'Outros',
  }));
}

// ---------- Proteção Civil ----------
const ICONES_RISCO = {
  cheia: 'ondas', meteorologia: 'vento', incendio_rural: 'chama', incendio_urbano: 'chama', onda_calor: 'termometro',
  vaga_frio: 'termometro', sismo: 'atividade', tsunami: 'ondas', materias_perigosas: 'alerta-triangulo',
  acidente_rodoviario: 'camiao', acidente_ferroviario: 'autocarro', colapso_estrutura: 'predio',
  falha_infraestrutura: 'construcao', evento_multidao: 'users', outro: 'alerta-circulo',
};
export const iconeRisco = (risco) => ICONES_RISCO[risco] || 'alerta-triangulo';
export const rotuloRisco = (risco) => rotulo('riscos', risco) || 'Risco';
