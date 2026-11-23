// Comunicação com o servidor (API REST em JSON).
//
// Uso nos ecrãs:
//   const dados = await api('/api/ocorrencias?vista=tarefas');
//   await api(`/api/ocorrencias/${id}/progresso`, { metodo: 'POST', corpo: { estado: 'a_caminho' } });
//
// O endereço do servidor e o token da sessão são guardados aqui (configurarApi), pelo
// SessaoProvider (sessao.js), para que qualquer ecrã possa chamar api() sem os passar.
// Em caso de erro é lançado um ErroApi com a mensagem do servidor ({ erro: '...' }) em pt-PT.

const TEMPO_LIMITE_MS = 12000; // 12 s: depois disto consideramos que o servidor não responde

// Estado do módulo (definido pela sessão)
const estado = {
  urlServidor: null,
  token: null,
  aoSessaoInvalida: null, // função chamada quando o servidor responde 401 a um pedido com token
};

// Erro com o código HTTP. estado = 0 quando não houve resposta (sem rede, servidor desligado...).
export class ErroApi extends Error {
  constructor(mensagem, estadoHttp = 0, dados = null) {
    super(mensagem);
    this.name = 'ErroApi';
    this.estado = estadoHttp;
    this.dados = dados;
  }

  // true quando a falha foi de ligação (não chegou resposta do servidor)
  get semLigacao() {
    return this.estado === 0;
  }
}

// Atualiza só os campos indicados (ex.: configurarApi({ token: null }))
export function configurarApi(alteracoes) {
  Object.assign(estado, alteracoes);
}

export function obterUrlAtual() {
  return estado.urlServidor;
}

// Endereço completo de um recurso do servidor (ex.: fotografias em /uploads/...)
export function urlAbsoluta(caminho) {
  if (!caminho) return null;
  if (/^https?:\/\//i.test(caminho)) return caminho;
  return `${estado.urlServidor ?? ''}${caminho.startsWith('/') ? '' : '/'}${caminho}`;
}

// true se o erro é um 404 (rota ainda não implementada no servidor, ou registo inexistente)
export function eNaoEncontrado(erro) {
  return erro instanceof ErroApi && erro.estado === 404;
}

// true se o servidor respondeu 404 «Este módulo está desligado neste servidor.» (extensão desligada
// com CMM_MODULOS — por exemplo, o servidor foi reiniciado noutro modo e as constantes ainda são as antigas)
export function eModuloDesligado(erro) {
  return eNaoEncontrado(erro) && /módulo está desligado/i.test(erro.message ?? '');
}

/**
 * Faz um pedido à API.
 * @param {string} caminho   começa por '/api/...'
 * @param {object} opcoes    { metodo='GET', corpo, semToken=false, urlServidor, tempoLimite }
 * @returns a resposta JSON já convertida em objeto (ou null se vier vazia)
 */
export async function api(caminho, opcoes = {}) {
  const {
    metodo = 'GET',
    corpo,
    semToken = false,
    urlServidor = estado.urlServidor,
    tempoLimite = TEMPO_LIMITE_MS,
  } = opcoes;

  if (!urlServidor) throw new ErroApi('O endereço do servidor ainda não está configurado.', 0);

  const cabecalhos = { Accept: 'application/json' };
  if (corpo !== undefined) cabecalhos['Content-Type'] = 'application/json';
  const comToken = !semToken && Boolean(estado.token);
  if (comToken) cabecalhos.Authorization = `Bearer ${estado.token}`;

  // AbortController: cancela o pedido se o servidor demorar demasiado
  const controlo = new AbortController();
  const temporizador = setTimeout(() => controlo.abort(), tempoLimite);

  let resposta;
  try {
    resposta = await fetch(urlServidor + caminho, {
      method: metodo,
      headers: cabecalhos,
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
      signal: controlo.signal,
    });
  } catch (erro) {
    // (Os ecrãs já mostram o título "Sem ligação ao servidor"; a mensagem explica o que verificar.)
    const endereco = urlServidor.replace(/^https?:\/\//i, '');
    if (erro?.name === 'AbortError') {
      throw new ErroApi(
        `O servidor (${endereco}) não respondeu a tempo. Confirme que o computador está ligado e na mesma rede Wi-Fi.`,
        0,
      );
    }
    throw new ErroApi(
      `Não foi possível contactar o servidor (${endereco}). Confirme que o computador está ligado e na mesma rede Wi-Fi.`,
      0,
    );
  } finally {
    clearTimeout(temporizador);
  }

  // Lê a resposta (pode vir vazia, ex.: 204)
  const textoResposta = await resposta.text();
  let dados = null;
  if (textoResposta) {
    try {
      dados = JSON.parse(textoResposta);
    } catch {
      dados = null; // não era JSON (ex.: página HTML de erro)
    }
  }

  if (!resposta.ok) {
    // 401 num pedido autenticado = sessão expirada/terminada → a sessão é limpa e volta ao login.
    // (No login, um 401 significa "Senha incorreta" e não mexe na sessão.)
    if (resposta.status === 401 && comToken && estado.aoSessaoInvalida) {
      estado.aoSessaoInvalida();
    }
    const mensagem = dados?.erro ?? mensagemPorEstado(resposta.status);
    throw new ErroApi(mensagem, resposta.status, dados);
  }

  return dados;
}

// Mensagens de recurso quando o servidor não mandou { erro }
function mensagemPorEstado(codigo) {
  if (codigo === 401) return 'Sessão inválida ou expirada.';
  if (codigo === 403) return 'Não tem permissão para esta operação.';
  if (codigo === 404) {
    return 'O recurso pedido não existe no servidor (pode ter sido removido ou ainda não estar disponível).';
  }
  if (codigo === 409) return 'Esta ação não é possível no estado atual.';
  if (codigo === 413) return 'O pedido é demasiado grande (ex.: fotografia com mais de 8 MB).';
  if (codigo === 429) return 'Demasiadas tentativas. Aguarde um minuto.';
  if (codigo >= 500) return 'Ocorreu um erro no servidor. Tente novamente dentro de momentos.';
  return `Erro inesperado (${codigo}).`;
}

// Testa um endereço (usado no ecrã "Servidor" e no arranque): pede as constantes públicas.
// Devolve { ok, ms, mensagem, constantes }
export async function testarLigacao(urlServidor) {
  const inicio = Date.now();
  try {
    const constantes = await api('/api/constantes', { urlServidor, semToken: true, tempoLimite: 6000 });
    const ms = Date.now() - inicio;
    return { ok: true, ms, mensagem: `Ligação estabelecida (${ms} ms).`, constantes };
  } catch (erro) {
    return { ok: false, ms: Date.now() - inicio, mensagem: erro.message, constantes: null };
  }
}
