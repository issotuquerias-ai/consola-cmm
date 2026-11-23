// Tarefas e ocorrências: pedidos à API e pequenas regras usadas pelos ecrãs
// (Tarefas, Tarefa, Unidade, Enviar equipa).
//
// Porque é que isto está aqui e não dentro dos ecrãs?
//   - os ecrãs ficam mais curtos (só tratam do aspeto e dos toques);
//   - os mesmos pedidos são usados em vários sítios (ex.: a caixa da Unidade e a lista de Tarefas);
//   - estas funções podem ser testadas fora do telemóvel (testes em Node contra o servidor).
// Todas as ações devolvem o DETALHE atualizado da ocorrência (spec 02 §6.4), por isso o ecrã
// só tem de fazer setDetalhe(resposta) — não precisa de voltar a pedir os dados.
import { api } from './api';
import { nomeCurtoFreguesia } from './constantes';

const caminho = (id) => `/api/ocorrencias/${id}`;

// Tira do corpo os campos vazios (o servidor trata a ausência como "não indicado")
function semVazios(corpo) {
  return Object.fromEntries(Object.entries(corpo).filter(([, v]) => v !== undefined && v !== null && v !== ''));
}

const post = (id, acao, corpo = {}, opcoes = {}) =>
  api(`${caminho(id)}/${acao}`, { metodo: 'POST', corpo: semVazios(corpo), ...opcoes });

// ---------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------

/** As minhas tarefas (sou elemento ativo da equipa). → { ocorrencias, contagens } */
export const listarTarefas = () => api('/api/ocorrencias?vista=tarefas');

/** Caixa de entrada das unidades que chefio. → { ocorrencias, contagens } */
export const listarCaixa = () => api('/api/ocorrencias?vista=caixa');

/** Detalhe (também regista que abri a tarefa: a chefia passa a ver "viu a tarefa há 5 min"). */
export const obterOcorrencia = (id) => api(caminho(id));

/** Membros de uma unidade (e subunidades) com a situação de hoje. → { data, membros } */
export const membrosDaUnidade = (unidadeId) => api(`/api/unidades/${unidadeId}/membros`);

/** Todas as unidades orgânicas (para "Encaminhar"). → { unidades } */
export const listarUnidades = () => api('/api/unidades');

// ---------------------------------------------------------------------------
// Ações no terreno (elementos da equipa)
// ---------------------------------------------------------------------------

/** "Estou a caminho" / "Cheguei ao local" / "Concluir trabalho" */
export const registarProgresso = (id, estado, { mensagem, resultado_vistoria: resultado } = {}) =>
  post(id, 'progresso', { estado, mensagem, resultado_vistoria: resultado });

/** "Informar estado": em_curso | em_espera, mensagem obrigatória, previsão opcional ('AAAA-MM-DD') */
export const informarEstado = (id, { estado, mensagem, previsao_conclusao: previsao }) =>
  post(id, 'estado', { estado, mensagem, previsao_conclusao: previsao });

export const adicionarNota = (id, mensagem) => post(id, 'notas', { mensagem });

/** Tamanho máximo de uma fotografia aceite pelo servidor (8 MB depois de descodificada). */
export const MAX_FOTO_BYTES = 8 * 1024 * 1024;

/** Número de bytes que um texto base64 representa (sem o descodificar). */
export function bytesBase64(base64) {
  const texto = String(base64 ?? '').replace(/\s/g, '');
  if (!texto) return 0;
  const enchimento = texto.endsWith('==') ? 2 : texto.endsWith('=') ? 1 : 0;
  return Math.floor((texto.length * 3) / 4) - enchimento;
}

/**
 * Envia uma fotografia (base64 vindo do expo-image-picker) como "data URL".
 * Tempo limite maior (60 s): uma fotografia pode ter alguns MB e o Wi-Fi pode ser lento.
 */
export function enviarFotografia(id, { base64, mimeType, legenda }) {
  const tipo = /^image\//.test(mimeType ?? '') ? mimeType : 'image/jpeg';
  return post(id, 'anexos', { imagem: `data:${tipo};base64,${base64}`, legenda }, { tempoLimite: 60000 });
}

// ---------------------------------------------------------------------------
// Ações da chefia
// ---------------------------------------------------------------------------

export const enviarEquipa = (id, funcionarioIds, instrucoes) =>
  post(id, 'equipa', { funcionario_ids: funcionarioIds, instrucoes });

export const removerMembro = (id, funcionarioId) =>
  api(`${caminho(id)}/equipa/${funcionarioId}`, { metodo: 'DELETE' });

export const encaminhar = (id, unidadeId, mensagem) => post(id, 'encaminhar', { unidade_id: unidadeId, mensagem });
export const marcarResolvida = (id, mensagem) => post(id, 'resolver', { mensagem });
export const encerrar = (id, { resposta_municipe: resposta, mensagem }) =>
  post(id, 'encerrar', { resposta_municipe: resposta, mensagem });
export const devolver = (id, motivo) => post(id, 'devolver', { motivo });
export const arquivar = (id, motivo) => post(id, 'arquivar', { motivo });
export const reabrir = (id, motivo) => post(id, 'reabrir', { motivo });

// ---------------------------------------------------------------------------
// Regras para os ecrãs
// ---------------------------------------------------------------------------

// Botão principal de quem está no terreno, conforme o MEU estado na equipa
export const PASSOS_TERRENO = {
  notificado: { estado: 'a_caminho', titulo: 'Estou a caminho', icone: 'navigate', variante: 'primario' },
  a_caminho: { estado: 'no_local', titulo: 'Cheguei ao local', icone: 'location', variante: 'primario' },
  no_local: { estado: 'concluido', titulo: 'Concluir trabalho', icone: 'checkmark-done', variante: 'sucesso' },
};

/** Próximo passo do utilizador nesta ocorrência (ou null se não for elemento ativo da equipa). */
export function proximoPasso(detalhe) {
  if (!detalhe?.acoes_permitidas?.includes('progresso')) return null;
  return PASSOS_TERRENO[detalhe.minha_participacao?.estado] ?? null;
}

const FECHADAS = ['resolvida', 'encerrada', 'arquivada'];

/** true se a tarefa já não precisa de mim (concluí a minha parte ou a ocorrência foi resolvida). */
export function tarefaConcluida(oc) {
  return oc?.minha_participacao?.estado === 'concluido' || FECHADAS.includes(oc?.estado);
}

/** Separa a lista de tarefas em { ativas, concluidas } (separadores do ecrã Tarefas). */
export function separarTarefas(lista = []) {
  const ativas = [];
  const concluidas = [];
  for (const oc of lista) (tarefaConcluida(oc) ? concluidas : ativas).push(oc);
  return { ativas, concluidas };
}

// Filtros da caixa de entrada do chefe (separador Unidade)
export const FILTROS_CAIXA = [
  { valor: 'todas', rotulo: 'Todas', estados: null },
  { valor: 'por_atribuir', rotulo: 'Por atribuir', estados: ['registada', 'encaminhada'] },
  { valor: 'em_trabalho', rotulo: 'Com equipa', estados: ['atribuida', 'em_curso'] },
  { valor: 'em_espera', rotulo: 'Em espera', estados: ['em_espera'] },
  { valor: 'resolvidas', rotulo: 'Por encerrar', estados: ['resolvida'] },
];

export function filtrarCaixa(lista = [], filtro = 'todas') {
  const estados = FILTROS_CAIXA.find((f) => f.valor === filtro)?.estados;
  return estados ? lista.filter((oc) => estados.includes(oc.estado)) : lista;
}

/**
 * Endereço do Google Maps para "Abrir no mapa" (abre a app Google Maps se existir, senão o browser).
 * Usa as coordenadas quando existem; senão pesquisa pela morada.
 */
export function urlMapa(oc) {
  const lat = Number(oc?.latitude);
  const lng = Number(oc?.longitude);
  if (oc?.latitude != null && oc?.longitude != null && Number.isFinite(lat) && Number.isFinite(lng)) {
    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }
  const endereco = [oc?.morada, nomeCurtoFreguesia(oc?.freguesia), 'Montijo'].filter(Boolean).join(', ');
  return oc?.morada ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(endereco)}` : null;
}

/**
 * Opções para a lista "Encaminhar para…", agrupadas pela unidade de topo
 * (ex.: grupo "SMAS — Serviços Municipalizados…" com DTRAS, SMCRADARU…; os gabinetes
 * sem subunidades ficam juntos em "Gabinetes e serviços").
 * @param {object[]} unidades  lista de GET /api/unidades
 * @param {{ excluir?: number[] }} opcoes  ids a não mostrar (ex.: a unidade atual)
 * @returns {{ valor, rotulo, descricao, grupo }[]}
 */
export function opcoesUnidades(unidades = [], { excluir = [] } = {}) {
  const filhas = new Map();
  for (const u of unidades) {
    if (u.unidade_mae_id == null) continue;
    if (!filhas.has(u.unidade_mae_id)) filhas.set(u.unidade_mae_id, []);
    filhas.get(u.unidade_mae_id).push(u);
  }
  const porId = new Map(unidades.map((u) => [u.id, u]));
  const raizes = unidades.filter((u) => u.unidade_mae_id == null || !porId.has(u.unidade_mae_id));

  const grupos = new Map(); // nome do grupo → opções (o Map guarda a ordem de inserção)
  const juntar = (grupo, opcao) => {
    if (!grupos.has(grupo)) grupos.set(grupo, []);
    grupos.get(grupo).push(opcao);
  };
  // Percorre a árvore: a unidade e depois as suas subunidades
  const visitar = (u, grupo, mae) => {
    if (!excluir.includes(u.id)) {
      juntar(grupo, {
        valor: u.id,
        rotulo: `${u.sigla} — ${u.nome}`,
        descricao: mae ? `Integrada em ${mae.sigla}` : (u.descricao ?? undefined),
        grupo,
      });
    }
    for (const f of filhas.get(u.id) ?? []) visitar(f, grupo, u);
  };
  for (const raiz of raizes) {
    const temFilhas = (filhas.get(raiz.id) ?? []).length > 0;
    visitar(raiz, temFilhas ? `${raiz.sigla} — ${raiz.nome}` : 'Gabinetes e serviços', null);
  }
  return [...grupos.values()].flat();
}
