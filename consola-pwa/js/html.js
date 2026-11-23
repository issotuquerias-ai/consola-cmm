// =====================================================================================
// html.js — HTML seguro (proteção contra XSS)
// -------------------------------------------------------------------------------------
// Regra do projeto: TODO o texto que vem da API ou do utilizador passa por esc() antes de
// ser colocado em innerHTML (ou é colocado com textContent).
//
// Para facilitar, existe também o "template" html`...` que escapa AUTOMATICAMENTE todos os
// valores interpolados:
//     contentor.innerHTML = html`<h2>${oc.assunto}</h2><p>${oc.descricao}</p>`;
// Os componentes de ui.js (chip, icone, barraProgresso, ...) devolvem "HtmlSeguro": um String
// especial que o html`` sabe que já é HTML de confiança e não volta a escapar.
// As páginas devem importar estas funções a partir de ui.js (que as reexporta).
// =====================================================================================

// String marcada como "HTML de confiança" (gerado por nós, não pelo utilizador).
// Estende String, por isso funciona em concatenações, template literals e innerHTML.
export class HtmlSeguro extends String {}

// Marca um texto como HTML de confiança. Usar só com HTML construído pelo próprio código!
export function seguro(texto) {
  return new HtmlSeguro(texto == null ? '' : String(texto));
}

const SUBSTITUICOES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

// Escapa os 5 caracteres especiais de HTML. null/undefined → ''.
export function esc(valor) {
  if (valor == null) return '';
  return String(valor).replace(/[&<>"']/g, (c) => SUBSTITUICOES[c]);
}

// Converte um valor interpolado em HTML: HtmlSeguro passa tal como está, arrays são juntos,
// null/undefined/false desaparecem e tudo o resto é escapado.
function paraHtml(valor) {
  if (valor == null || valor === false) return '';
  if (valor instanceof HtmlSeguro) return valor.toString();
  if (Array.isArray(valor)) return valor.map(paraHtml).join('');
  return esc(valor);
}

// true se o valor ocupa um atributo inteiro: ...="${valor}" (ou entre plicas).
function valorDeAtributo(antes, depois) {
  const m = /=\s*(["'])$/.exec(antes);
  return Boolean(m) && depois.startsWith(m[1]);
}

// Template "tagged": html`<b>${nome}</b>` → HtmlSeguro com os valores escapados.
// Um booleano que é o valor inteiro de um atributo é escrito como texto:
// aria-selected="${ativo}" → aria-selected="true" / "false" (e não "").
// Fora dos atributos, false continua a não mostrar nada: ${erro && html`...`}.
export function html(partes, ...valores) {
  let resultado = partes[0];
  for (let i = 0; i < valores.length; i++) {
    const valor = valores[i];
    const texto = typeof valor === 'boolean' && valorDeAtributo(partes[i], partes[i + 1])
      ? String(valor)
      : paraHtml(valor);
    resultado += texto + partes[i + 1];
  }
  return new HtmlSeguro(resultado);
}
