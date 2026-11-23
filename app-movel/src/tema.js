// Tema visual da app "CMM Terreno".
// As cores são as mesmas da consola do PC (variáveis CSS em consola-pwa/css/estilos.css),
// para que as duas aplicações pareçam o mesmo sistema. Todos os ecrãs e componentes
// devem usar estes valores em vez de escrever cores e tamanhos "à mão".

export const cores = {
  primaria: '#0e4f86',
  primariaEscura: '#0a2f52',
  primariaClara: '#e8f1fa',
  acento: '#0f8b8d',
  acentoClaro: '#3fc1b5',
  fundo: '#f3f5f8',
  superficie: '#ffffff',
  borda: '#dfe5ec',
  texto: '#1b2733',
  textoSuave: '#5f6f81',
  textoInverso: '#ffffff',
  sucesso: '#16a34a',
  aviso: '#ca8a04',
  perigo: '#dc2626',
  pc: '#e8590c', // Proteção Civil (laranja)
  desativado: '#a7b3c0',
  // «Percurso da ocorrência» (ecrã da tarefa) — as mesmas cores da "Direção B" da consola
  espera: '#b45309', // pastilha «Em espera» (âmbar escuro: o texto branco lê-se bem)
  esperaTexto: '#92400e', // «previsão 12/10»
  arquivada: '#334155', // fim alternativo «Arquivada» (cinzento-ardósia)
  etapaVazia: '#e6ebf0', // marca das etapas por fazer
  tracoVazio: '#e2e7ed', // traço até uma etapa por fazer
  tracejado: '#c3ccd7', // etapas que não aconteceram (cinzento tracejado)
  sobreposicao: 'rgba(10, 47, 82, 0.45)', // fundo escurecido dos modais
};

// Escala de espaçamentos (múltiplos de 4 px)
export const espaco = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
};

// Cantos arredondados (12 px é o padrão dos cartões)
export const raio = {
  sm: 8,
  md: 12,
  lg: 16,
  pilula: 999,
};

// Tamanhos de letra
export const fonte = {
  pequena: 12,
  normal: 15,
  media: 17,
  grande: 20,
  titulo: 24,
  enorme: 30,
};

// Pesos de letra (o React Native usa strings)
export const peso = {
  normal: '400',
  medio: '600',
  forte: '700',
};

// Altura mínima de qualquer zona tocável (recomendação de acessibilidade: 48 px)
export const ALVO_TOQUE = 48;

// Sombras: o React Native 0.86 (nova arquitetura) aceita "boxShadow" como no CSS,
// em Android e iOS. nivel 1 = cartões, 2 = elementos flutuantes, 3 = modais.
export function sombra(nivel = 1) {
  if (nivel <= 0) return {};
  if (nivel === 1) return { boxShadow: '0px 1px 3px rgba(16, 24, 40, 0.10)' };
  if (nivel === 2) return { boxShadow: '0px 4px 12px rgba(16, 24, 40, 0.14)' };
  return { boxShadow: '0px -6px 24px rgba(16, 24, 40, 0.20)' };
}

// Junta transparência a uma cor hexadecimal (#rrggbb). Usado nos "chips" com fundo tingido.
// Ex.: tingir('#dc2626', 0.12) → '#dc26261f'
export function tingir(cor, opacidade = 0.12) {
  if (typeof cor !== 'string' || !/^#[0-9a-f]{6}$/i.test(cor)) return cor;
  const alfa = Math.round(Math.min(Math.max(opacidade, 0), 1) * 255)
    .toString(16)
    .padStart(2, '0');
  return cor + alfa;
}

// Escurece uma cor hexadecimal (#rrggbb), misturando-a com preto (como o color-mix do CSS da consola).
// Usado na etapa atual do percurso: a cor do estado, um pouco mais escura, para o texto se ler bem.
// Ex.: escurecer('#ea580c', 0.2) → 80 % da cor + 20 % de preto
export function escurecer(cor, quanto = 0.2) {
  if (typeof cor !== 'string' || !/^#[0-9a-f]{6}$/i.test(cor)) return cor;
  const fator = 1 - Math.min(Math.max(quanto, 0), 1);
  const canal = (i) =>
    Math.round(parseInt(cor.slice(i, i + 2), 16) * fator)
      .toString(16)
      .padStart(2, '0');
  return `#${canal(1)}${canal(3)}${canal(5)}`;
}

// Escolhe texto escuro ou claro conforme a luminosidade do fundo
// (ex.: o aviso amarelo precisa de texto escuro para se ler).
export function corTextoSobre(corFundo) {
  if (typeof corFundo !== 'string' || !/^#[0-9a-f]{6}$/i.test(corFundo)) return cores.textoInverso;
  const r = parseInt(corFundo.slice(1, 3), 16);
  const g = parseInt(corFundo.slice(3, 5), 16);
  const b = parseInt(corFundo.slice(5, 7), 16);
  const luminosidade = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminosidade > 0.62 ? cores.texto : cores.textoInverso;
}

// Estilos de texto reutilizáveis
export const texto = {
  titulo: { fontSize: fonte.titulo, fontWeight: peso.forte, color: cores.texto },
  subtitulo: { fontSize: fonte.media, fontWeight: peso.medio, color: cores.texto },
  corpo: { fontSize: fonte.normal, color: cores.texto, lineHeight: 21 },
  suave: { fontSize: fonte.normal, color: cores.textoSuave },
  pequeno: { fontSize: fonte.pequena, color: cores.textoSuave },
  seccao: {
    fontSize: fonte.pequena,
    fontWeight: peso.forte,
    color: cores.textoSuave,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
};

const tema = { cores, espaco, raio, fonte, peso, sombra, tingir, escurecer, corTextoSobre, texto, ALVO_TOQUE };
export default tema;
