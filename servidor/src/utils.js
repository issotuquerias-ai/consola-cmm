// =====================================================================
// Funções utilitárias usadas em todo o servidor:
//  - datas e horas no formato da base de dados (hora local de Lisboa);
//  - a classe ErroHttp (erro com código HTTP e mensagem em português);
//  - pequenas validações dos dados recebidos nos pedidos.
// =====================================================================

// Acrescenta um zero à esquerda (7 → '07').
function doisDigitos(n) {
  return String(n).padStart(2, '0');
}

// Converte um objeto Date em 'AAAA-MM-DD HH:MM:SS' (hora local).
export function dataHoraDe(d) {
  return `${dataDe(d)} ${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}:${doisDigitos(d.getSeconds())}`;
}

// Converte um objeto Date em 'AAAA-MM-DD' (hora local).
export function dataDe(d) {
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
}

// ---------------------------------------------------------------------
// Relógio do servidor. Por omissão é a hora do computador. Para testes (ou para
// ensaiar a demonstração noutro dia) a variável de ambiente CMM_AGORA fixa o
// momento de arranque — ex.: CMM_AGORA="2026-10-14 10:30" — e o relógio anda a
// partir daí. Todas as datas do servidor passam por agoraDate().
// ---------------------------------------------------------------------
let relogioSimulado = { valor: undefined, desvioMs: 0 };

/** Momento atual (objeto Date), respeitando CMM_AGORA quando está definida. */
export function agoraDate() {
  const fixo = process.env.CMM_AGORA || undefined;
  if (fixo !== relogioSimulado.valor) {
    const inicio = fixo ? lerDataHora(fixo) : null;
    relogioSimulado = { valor: fixo, desvioMs: inicio ? inicio.getTime() - Date.now() : 0 };
  }
  return new Date(Date.now() + relogioSimulado.desvioMs);
}

// Data e hora atuais: 'AAAA-MM-DD HH:MM:SS'.
export function agora() {
  return dataHoraDe(agoraDate());
}

// Data de hoje: 'AAAA-MM-DD'.
export function hoje() {
  return dataDe(agoraDate());
}

// Hora atual: 'HH:MM'.
export function horaAtual() {
  const d = agoraDate();
  return `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
}

// Lê 'AAAA-MM-DD' ou 'AAAA-MM-DD HH:MM[:SS]' para um Date local.
export function lerDataHora(texto) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(texto ?? ''));
  if (!m) return null;
  const [, a, mes, d, h = '0', min = '0', s = '0'] = m;
  return new Date(Number(a), Number(mes) - 1, Number(d), Number(h), Number(min), Number(s));
}

// 'AAAA-MM-DD' ± n dias. Usa o meio-dia para não ser afetado pela mudança de hora.
export function somarDias(data, n) {
  const d = lerDataHora(String(data).slice(0, 10));
  d.setHours(12);
  d.setDate(d.getDate() + Number(n));
  return dataDe(d);
}

// Calendário: fins de semana e feriados nacionais + feriado municipal do Montijo (São Pedro, 29/06).
const FERIADOS_FIXOS = ['01-01', '04-25', '05-01', '06-10', '06-29', '08-15', '10-05', '11-01', '12-01', '12-08', '12-25'];

// Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher) → 'AAAA-MM-DD'.
function domingoDePascoa(ano) {
  const a = ano % 19; const b = Math.floor(ano / 100); const c = ano % 100;
  const d = Math.floor(b / 4); const e = b % 4; const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3); const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4); const k = c % 4; const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31); const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${doisDigitos(mes)}-${doisDigitos(dia)}`;
}

// true em sábados, domingos e feriados (Sexta-feira Santa e Corpo de Deus incluídos).
export function diaNaoUtil(data) {
  const dia = String(data).slice(0, 10);
  const diaSemana = lerDataHora(dia).getDay();
  if (diaSemana === 0 || diaSemana === 6) return true;
  if (FERIADOS_FIXOS.includes(dia.slice(5))) return true;
  const pascoa = domingoDePascoa(Number(dia.slice(0, 4)));
  return dia === somarDias(pascoa, -2) || dia === somarDias(pascoa, 60);
}

// 'AAAA-MM-DD' ± n dias ÚTEIS (sábados, domingos e feriados não contam).
// Ex.: prazo de justificação = somarDiasUteis(dataDaFalta, PRAZO_JUSTIFICACAO_DIAS_UTEIS).
// naoUtil permite outro calendário (ex.: só fins de semana).
export function somarDiasUteis(data, n, naoUtil = diaNaoUtil) {
  const passo = n < 0 ? -1 : 1;
  let atual = String(data).slice(0, 10);
  let faltam = Math.abs(Number(n));
  while (faltam > 0) {
    atual = somarDias(atual, passo);
    if (!naoUtil(atual)) faltam--;
  }
  return atual;
}

// 'AAAA-MM-DD HH:MM:SS' + n minutos.
export function somarMinutos(dataHora, n) {
  const d = lerDataHora(dataHora);
  d.setMinutes(d.getMinutes() + Number(n));
  return dataHoraDe(d);
}

// true se o texto for uma data real no formato 'AAAA-MM-DD' (rejeita, por exemplo, 2026-02-31).
export function dataValida(texto) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(texto ?? ''))) return false;
  return dataDe(lerDataHora(texto)) === texto;
}

// 'AAAA-MM-DD...' → '12/10' (usado nas mensagens das notificações).
export function dataCurta(data) {
  const [, m, d] = String(data).slice(0, 10).split('-');
  return `${d}/${m}`;
}

// 'AAAA-MM-DD HH:MM...' → '12/10/2026 às 10:30' (ou só a data, se não houver hora).
export function dataLegivel(dataHora) {
  const [a, m, d] = String(dataHora).slice(0, 10).split('-');
  const hora = String(dataHora).slice(11, 16);
  return hora ? `${d}/${m}/${a} às ${hora}` : `${d}/${m}/${a}`;
}

// Erro com código HTTP: o middleware de erros do server.js transforma-o em
// res.status(estado).json({ erro: mensagem }).
export class ErroHttp extends Error {
  constructor(estado, mensagem) {
    super(mensagem);
    this.name = 'ErroHttp';
    this.estado = estado;
  }
}

// Valor considerado "vazio" num formulário.
function vazio(valor) {
  return valor === undefined || valor === null || (typeof valor === 'string' && valor.trim() === '');
}

/**
 * Lança ErroHttp(400) com o primeiro campo obrigatório que faltar.
 * "mensagens" (opcional) dá um texto legível a cada campo — ex.:
 * { funcionario_id: 'Selecione o seu nome.' }; sem ele a mensagem é genérica.
 */
export function exigirCampos(obj, campos, mensagens = {}) {
  for (const campo of campos) {
    if (vazio(obj?.[campo])) {
      throw new ErroHttp(400, Object.hasOwn(mensagens, campo) ? mensagens[campo] : `O campo «${campo}» é obrigatório.`);
    }
  }
}

/**
 * true se "valor" for uma das chaves da enumeração (ex.: ehChave(PRIORIDADES, 'alta')).
 * Usa Object.hasOwn: ENUM['constructor'] ou ENUM['toString'] existem em qualquer
 * objeto (herdados), por isso ENUM[valor] não chega para validar o que vem do pedido.
 */
export function ehChave(enumeracao, valor) {
  return (typeof valor === 'string' || typeof valor === 'number') && Object.hasOwn(enumeracao, valor);
}

/** '1 falta' / '3 faltas': escolhe o singular ou o plural conforme o número. */
export function pluralizar(n, singular, plural) {
  return `${n} ${n === 1 ? singular : plural}`;
}

// Texto aparado (sem espaços nas pontas) ou null; corta no tamanho máximo.
export function texto(valor, max = 2000) {
  if (vazio(valor)) return null;
  return String(valor).trim().slice(0, max);
}

// Número inteiro ou null (aceita '12' vindo da URL).
export function inteiro(valor) {
  if (vazio(valor) || typeof valor === 'boolean') return null;
  const n = Number(valor);
  return Number.isInteger(n) ? n : null;
}

// Número decimal ou null (coordenadas, valores em euros).
export function decimal(valor) {
  if (vazio(valor) || typeof valor === 'boolean') return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

// Remove acentos: 'João Simões' → 'Joao Simoes'.
export function semAcentos(valor) {
  return String(valor).normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// Nome curto (primeiro + último nome): 'Ana Costa Ribeiro' → 'Ana Ribeiro'.
export function nomeCurto(nome) {
  const partes = String(nome ?? '').trim().split(/\s+/);
  return partes.length > 1 ? `${partes[0]} ${partes[partes.length - 1]}` : partes[0] ?? '';
}
