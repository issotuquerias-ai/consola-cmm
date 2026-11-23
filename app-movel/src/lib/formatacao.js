// Formatação de datas, horas, números e textos em pt-PT.
//
// O servidor envia datas como texto em hora local de Portugal:
//   'AAAA-MM-DD HH:MM:SS' (data e hora) · 'AAAA-MM-DD' (só data) · 'HH:MM' (só hora)
// Não usamos new Date('2026-10-09 14:05:00') porque esse formato não é garantido em todos
// os motores de JavaScript; fazemos a leitura "à mão" (paraData).

const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];
const DIAS_SEMANA = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];

const doisDigitos = (n) => String(n).padStart(2, '0');

// Converte o texto do servidor (ou um Date) num objeto Date. Devolve null se for inválido.
export function paraData(valor) {
  if (!valor) return null;
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor;
  const partes = String(valor).match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (!partes) return null;
  const [, a, m, d, h = '0', min = '0', s = '0'] = partes;
  return new Date(Number(a), Number(m) - 1, Number(d), Number(h), Number(min), Number(s));
}

// '2026-10-09 14:05:00' → '14:05'  (aceita também 'HH:MM')
export function hora(valor) {
  if (!valor) return '';
  if (/^\d{2}:\d{2}/.test(String(valor))) return String(valor).slice(0, 5);
  const data = paraData(valor);
  return data ? `${doisDigitos(data.getHours())}:${doisDigitos(data.getMinutes())}` : '';
}

// '2026-10-09' → '09/10/2026'
export function dataCompleta(valor) {
  const d = paraData(valor);
  return d ? `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)}/${d.getFullYear()}` : '';
}

// '2026-10-09' → '09/10'
export function dataCurta(valor) {
  const d = paraData(valor);
  return d ? `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)}` : '';
}

// '2026-10-09 14:05:00' → '09/10 14:05'
export function dataHora(valor) {
  const d = paraData(valor);
  return d ? `${dataCurta(d)} ${hora(d)}` : '';
}

// '2026-10-09 14:05:00' → '09/10/2026 14:05'
export function dataHoraCompleta(valor) {
  const d = paraData(valor);
  return d ? `${dataCompleta(d)} ${hora(d)}` : '';
}

// Date → 'quinta-feira, 9 de outubro'
export function dataPorExtenso(valor = new Date()) {
  const d = paraData(valor);
  if (!d) return '';
  return `${DIAS_SEMANA[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`;
}

// Tempo relativo: 'agora mesmo', 'há 5 min', 'há 2 h', 'ontem às 14:05', '09/10 14:05'
export function tempoRelativo(valor, agora = new Date()) {
  const d = paraData(valor);
  if (!d) return '';
  const segundos = Math.round((agora.getTime() - d.getTime()) / 1000);
  if (segundos < 0) {
    // data no futuro (ex.: vistoria agendada)
    return mesmoDia(d, agora) ? `hoje às ${hora(d)}` : dataHora(d);
  }
  if (segundos < 60) return 'agora mesmo';
  const minutos = Math.floor(segundos / 60);
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24 && mesmoDia(d, agora)) return `há ${horas} h`;
  const ontem = new Date(agora);
  ontem.setDate(agora.getDate() - 1);
  if (mesmoDia(d, ontem)) return `ontem às ${hora(d)}`;
  return dataHora(d);
}

// Tempo relativo para usar a meio de uma frase: 'há 5 min', 'ontem às 14:05', 'em 09/10 14:05'
// (ex.: `Registada ${tempoNaFrase(data)}` → "Registada há 5 min" ou "Registada em 09/10 14:05")
export function tempoNaFrase(valor, agora = new Date()) {
  const texto = tempoRelativo(valor, agora);
  return /^\d/.test(texto) ? `em ${texto}` : texto;
}

function mesmoDia(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// Data de hoje no formato do servidor: 'AAAA-MM-DD'
export function hojeISO(agora = new Date()) {
  return `${agora.getFullYear()}-${doisDigitos(agora.getMonth() + 1)}-${doisDigitos(agora.getDate())}`;
}

// Soma dias a uma data 'AAAA-MM-DD' (ou Date). Devolve 'AAAA-MM-DD'.
export function somarDias(valor, dias) {
  const d = paraData(valor) ?? new Date();
  const resultado = new Date(d.getFullYear(), d.getMonth(), d.getDate() + dias);
  return hojeISO(resultado);
}

// Data e hora daqui a N horas, no formato aceite pelo servidor: 'AAAA-MM-DD HH:MM'
// (ex.: validade de um aviso de Proteção Civil: daquiAHoras(24))
export function daquiAHoras(horas, agora = new Date()) {
  const d = new Date(agora.getTime() + horas * 3600 * 1000);
  return `${hojeISO(d)} ${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
}

// Opções rápidas para "previsão de conclusão" (ecrã da tarefa → Informar estado)
// → [{ valor: '2026-10-09', rotulo: 'Hoje' }, { rotulo: 'Amanhã' }, { rotulo: '+3 dias' }, { rotulo: '+1 semana' }]
export function opcoesPrevisao(agora = new Date()) {
  const hoje = hojeISO(agora);
  return [
    { valor: hoje, rotulo: 'Hoje' },
    { valor: somarDias(hoje, 1), rotulo: 'Amanhã' },
    { valor: somarDias(hoje, 3), rotulo: '+3 dias' },
    { valor: somarDias(hoje, 7), rotulo: '+1 semana' },
  ];
}

// Cumprimento conforme a hora: 'Bom dia' (até às 12h59), 'Boa tarde' (até às 19h59), 'Boa noite'
export function saudacao(agora = new Date()) {
  const h = agora.getHours();
  if (h >= 6 && h < 13) return 'Bom dia';
  if (h >= 13 && h < 20) return 'Boa tarde';
  return 'Boa noite';
}

// 'Ana Costa Ribeiro' → 'Ana'
export function primeiroNome(nome) {
  return (
    String(nome ?? '')
      .trim()
      .split(/\s+/)[0] ?? ''
  );
}

// 'Ana Costa Ribeiro' → 'AR' (para avatares)
export function iniciais(nome) {
  const partes = String(nome ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (partes.length === 0) return '?';
  const primeira = partes[0][0];
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : '';
  return (primeira + ultima).toUpperCase();
}

// Número com separador de milhares pt-PT: 845000.5 → '845 000,50' (casas = 2)
export function numero(valor, casas = 0) {
  const n = Number(valor);
  if (!Number.isFinite(n)) return '';
  const [inteira, decimal] = Math.abs(n).toFixed(casas).split('.');
  const comEspacos = inteira.replace(/\B(?=(\d{3})+(?!\d))/g, ' '); // espaço inseparável
  return `${n < 0 ? '-' : ''}${comEspacos}${decimal ? `,${decimal}` : ''}`;
}

// Moeda: 845000 → '845 000,00 €'
export function moeda(valor) {
  const texto = numero(valor, 2);
  return texto ? `${texto} €` : '';
}

// Percentagem: 62 → '62 %'
export function percentagem(valor) {
  const n = Number(valor);
  return Number.isFinite(n) ? `${Math.round(n)} %` : '';
}

// Ligação "tel:" para o Linking — SÓ para o 112. Os outros números da simulação são fictícios
// ('Ext. 5011 (fictícia)', 'Tlm. 9xx xxx 111 (fictício)'): nunca se marca um número desses
// (os botões "Telefonar" usam src/lib/telefone.js, que mostra um aviso).
export function linkTelefone(telefone) {
  const digitos = String(telefone ?? '').replace(/[^\d]/g, '');
  return digitos === '112' ? 'tel:112' : null;
}

// Coordenadas para juntar a uma mensagem: { latitude: 38.706812, longitude: -8.973941 } →
// '(GPS: 38.70681, -8.97394)'  (5 casas decimais ≈ 1 m; ponto decimal, como nos mapas)
export function textoGps(posicao) {
  const lat = Number(posicao?.latitude);
  const lng = Number(posicao?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '';
  return `(GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)})`;
}

// Plural simples: plural(1, 'tarefa', 'tarefas') → '1 tarefa'
export function plural(n, singular, pluralTexto) {
  return `${n} ${n === 1 ? singular : pluralTexto}`;
}

// Texto para pesquisas: minúsculas e sem acentos ('Proteção' → 'protecao').
// (Feito "à mão" para não depender do String.normalize em todos os telemóveis.)
const SEM_ACENTOS = {
  á: 'a',
  à: 'a',
  â: 'a',
  ã: 'a',
  ä: 'a',
  é: 'e',
  è: 'e',
  ê: 'e',
  ë: 'e',
  í: 'i',
  ì: 'i',
  î: 'i',
  ï: 'i',
  ó: 'o',
  ò: 'o',
  ô: 'o',
  õ: 'o',
  ö: 'o',
  ú: 'u',
  ù: 'u',
  û: 'u',
  ü: 'u',
  ç: 'c',
  ñ: 'n',
};
export function normalizarTexto(texto) {
  return String(texto ?? '')
    .toLowerCase()
    .replace(/[áàâãäéèêëíìîïóòôõöúùûüçñ]/g, (letra) => SEM_ACENTOS[letra])
    .trim();
}

// true se todas as palavras da pesquisa aparecem em algum dos textos
export function correspondePesquisa(pesquisa, ...textos) {
  const termos = normalizarTexto(pesquisa).split(/\s+/).filter(Boolean);
  if (termos.length === 0) return true;
  const alvo = normalizarTexto(textos.filter(Boolean).join(' '));
  return termos.every((termo) => alvo.includes(termo));
}
