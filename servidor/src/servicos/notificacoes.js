// =====================================================================
// Notificações: grava uma linha por destinatário na tabela notificacoes e
// envia-a logo por WebSocket a quem estiver ligado (PWA e app móvel).
// Também tem as consultas usadas pela rota /api/notificacoes. As notificações
// das extensões desligadas (CMM_MODULOS) ficam guardadas mas não são mostradas.
// =====================================================================
import { umaLinha, todasLinhas, executar, transacao, marcadores } from '../bd/ligacao.js';
import { agora } from '../utils.js';
import { MODULOS } from '../config.js';
import { enviarPara, enviarParaTodos } from './tempo-real.js';

// Tipos de notificação de cada extensão. Com a extensão desligada não aparecem na lista nem no
// número de não lidas (ficam na base de dados e voltam a aparecer se a extensão for ligada).
const TIPOS_DAS_EXTENSOES = { obras: ['obra'], assiduidade: ['assiduidade'], protecao_civil: ['alerta', 'protecao_civil'] };
const TIPOS_ESCONDIDOS = Object.entries(TIPOS_DAS_EXTENSOES).filter(([nome]) => !MODULOS[nome]).flatMap(([, tipos]) => tipos);
// Pedaço de SQL constante (os tipos seguem nos parâmetros).
const SEM_ESCONDIDOS = TIPOS_ESCONDIDOS.length ? ` AND tipo NOT IN (${marcadores(TIPOS_ESCONDIDOS.length)})` : '';

/**
 * Cria notificações para várias pessoas e envia-as em tempo real.
 * @param {number|number[]} funcionarioIds destinatários (duplicados e nulos são ignorados)
 * @param {{tipo:string, titulo:string, mensagem?:string|null, ref_tipo?:string|null,
 *          ref_id?:number|null, urgente?:number|boolean}} dados
 * @param {{quando?:string}} [opcoes] quando: data/hora a gravar (usado pela semente)
 * @returns {object[]} as linhas inseridas
 */
export function notificar(funcionarioIds,
  { tipo, titulo, mensagem = null, ref_tipo = null, ref_id = null, urgente = 0 }, opcoes = {}) {
  const lista = Array.isArray(funcionarioIds) ? funcionarioIds : [funcionarioIds];
  const ids = [...new Set(lista.filter((id) => id !== null && id !== undefined).map(Number))];
  if (!ids.length) return [];

  const criadaEm = opcoes.quando ?? agora();
  const linhas = transacao(() => ids.map((funcionarioId) => {
    const { lastInsertRowid } = executar(
      `INSERT INTO notificacoes (funcionario_id, tipo, titulo, mensagem, ref_tipo, ref_id, urgente, lida, criada_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      funcionarioId, tipo, titulo, mensagem, ref_tipo, ref_id, urgente ? 1 : 0, criadaEm
    );
    return umaLinha('SELECT * FROM notificacoes WHERE id = ?', lastInsertRowid);
  }));

  // Só depois de gravadas é que são enviadas em tempo real.
  for (const linha of linhas) {
    enviarPara(linha.funcionario_id, { tipo: 'notificacao', notificacao: linha });
  }
  return linhas;
}

// Avisa todos os clientes de que um recurso mudou (para atualizarem o ecrã).
// recurso: 'ocorrencia' | 'obra' | 'alerta' | 'pc'  (a assiduidade usa avisarAtualizacaoPara)
export function avisarAtualizacao(recurso, id = null) {
  enviarParaTodos({ tipo: 'atualizacao', recurso, id });
}

// O mesmo aviso, mas só para algumas pessoas (ex.: a assiduidade de alguém só
// interessa ao próprio e às suas chefias — não é enviada a todo o município).
export function avisarAtualizacaoPara(funcionarioIds, recurso, id = null) {
  const ids = [...new Set((Array.isArray(funcionarioIds) ? funcionarioIds : [funcionarioIds]).filter(Boolean))];
  if (ids.length) enviarPara(ids, { tipo: 'atualizacao', recurso, id });
}

// Lista as notificações de uma pessoa (mais recentes primeiro).
export function listarNotificacoes(funcionarioId, { naoLidas = false, limite = 50 } = {}) {
  const sql = naoLidas
    ? `SELECT * FROM notificacoes WHERE funcionario_id = ? AND lida = 0${SEM_ESCONDIDOS} ORDER BY criada_em DESC, id DESC LIMIT ?`
    : `SELECT * FROM notificacoes WHERE funcionario_id = ?${SEM_ESCONDIDOS} ORDER BY criada_em DESC, id DESC LIMIT ?`;
  return todasLinhas(sql, funcionarioId, ...TIPOS_ESCONDIDOS, limite);
}

// Número de notificações por ler.
export function contarNaoLidas(funcionarioId) {
  return umaLinha(`SELECT COUNT(*) AS n FROM notificacoes WHERE funcionario_id = ? AND lida = 0${SEM_ESCONDIDOS}`,
    funcionarioId, ...TIPOS_ESCONDIDOS).n;
}

// Marca uma notificação como lida (só se pertencer à pessoa). Devolve true se existia.
export function marcarLida(funcionarioId, notificacaoId) {
  const existe = umaLinha('SELECT id FROM notificacoes WHERE id = ? AND funcionario_id = ?', notificacaoId, funcionarioId);
  if (!existe) return false;
  executar('UPDATE notificacoes SET lida = 1 WHERE id = ?', notificacaoId);
  return true;
}

// Marca todas as notificações (visíveis) da pessoa como lidas.
export function marcarTodasLidas(funcionarioId) {
  executar(`UPDATE notificacoes SET lida = 1 WHERE funcionario_id = ? AND lida = 0${SEM_ESCONDIDOS}`, funcionarioId, ...TIPOS_ESCONDIDOS);
}
