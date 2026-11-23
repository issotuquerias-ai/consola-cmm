// =====================================================================
// Serviço de obras: regras que ligam as vistorias (ocorrências do tipo
// "vistoria") ao estado das obras, e o registo do histórico de cada obra.
// As rotas /api/obras usam estas funções; o motor de ocorrências chama
// aplicarResultadoVistoria UMA vez, quando a vistoria fica resolvida (toda a equipa
// concluiu; se os resultados forem diferentes prevalece o mais grave).
// =====================================================================
import { umaLinha, todasLinhas, executar } from '../bd/ligacao.js';
import { RESULTADOS_VISTORIA, ESTADOS_OBRA } from '../constantes.js';
import { agora, hoje, ErroHttp } from '../utils.js';

// Grupos de estados em que a obra já terminou (concluída, em garantia ou arquivada).
const GRUPOS_TERMINADOS = ['concluida', 'arquivada'];

/** true se a obra ainda não terminou e a data de fim prevista já passou. */
export function obraAtrasada(obra, dataHoje = hoje()) {
  const grupo = ESTADOS_OBRA[obra.estado]?.grupo;
  return !GRUPOS_TERMINADOS.includes(grupo) && Boolean(obra.data_fim_prevista) && obra.data_fim_prevista < dataHoje;
}

/**
 * Números das obras (cartões da página de obras): total, em_curso, aguarda_vistoria,
 * atrasadas, concluidas_ano (estado "concluida" com conclusão no ano atual) e
 * valor_em_curso (soma dos valores das obras iniciadas e não terminadas:
 * em execução, suspensas/embargadas e a aguardar vistoria).
 * @param {object[]} [obras] linhas com estado, valor, data_fim_prevista e data_conclusao (por omissão, todas)
 */
export function resumoObras(obras = todasLinhas('SELECT estado, valor, data_fim_prevista, data_conclusao FROM obras')) {
  const dataHoje = hoje();
  const ano = dataHoje.slice(0, 4);
  const r = { total: obras.length, em_curso: 0, aguarda_vistoria: 0, atrasadas: 0, concluidas_ano: 0, valor_em_curso: 0 };
  for (const o of obras) {
    const grupo = ESTADOS_OBRA[o.estado]?.grupo;
    if (o.estado === 'em_curso') r.em_curso++;
    if (o.estado === 'aguarda_vistoria') r.aguarda_vistoria++;
    if (obraAtrasada(o, dataHoje)) r.atrasadas++;
    if (o.estado === 'concluida' && String(o.data_conclusao ?? '').startsWith(ano)) r.concluidas_ano++;
    if (['em_curso', 'parada', 'vistoria'].includes(grupo)) r.valor_em_curso += o.valor ?? 0;
  }
  r.valor_em_curso = Math.round(r.valor_em_curso * 100) / 100;
  return r;
}

/**
 * Acrescenta uma entrada ao histórico da obra.
 * @param {number} obraId
 * @param {{funcionario_id?:number|null, estado?:string|null, percentagem?:number|null,
 *          mensagem:string, criado_em?:string}} dados
 */
export function registarHistoricoObra(obraId, { funcionario_id = null, estado = null, percentagem = null, mensagem, criado_em = null }) {
  executar(
    `INSERT INTO obra_historico (obra_id, funcionario_id, estado, percentagem, mensagem, criado_em)
     VALUES (?, ?, ?, ?, ?, ?)`,
    obraId, funcionario_id, estado, percentagem, mensagem, criado_em ?? agora()
  );
}

// Linha da obra ou ErroHttp(404).
export function obterObra(obraId) {
  const obra = umaLinha('SELECT * FROM obras WHERE id = ?', obraId);
  if (!obra) throw new ErroHttp(404, 'Obra não encontrada.');
  return obra;
}

/**
 * Quando se agenda uma vistoria: se a obra estiver "em curso" passa a
 * "a aguardar vistoria". Escreve sempre no histórico da obra.
 * @returns {string} o estado da obra depois da operação
 */
export function prepararObraParaVistoria(obraId, { funcionario_id = null, mensagem, quando = null }) {
  const obra = obterObra(obraId);
  const data = quando ?? agora();
  if (obra.estado === 'em_curso') {
    executar('UPDATE obras SET estado = ?, atualizada_em = ? WHERE id = ?', 'aguarda_vistoria', data, obraId);
    registarHistoricoObra(obraId, { funcionario_id, estado: 'aguarda_vistoria', percentagem: obra.percentagem, mensagem, criado_em: data });
    return 'aguarda_vistoria';
  }
  registarHistoricoObra(obraId, { funcionario_id, mensagem, criado_em: data });
  return obra.estado;
}

/**
 * Percurso da spec 05: rececao_provisoria → aguarda_vistoria → concluida. Quando se agenda
 * a vistoria de RECEÇÃO DEFINITIVA a uma obra em garantia, a obra volta a "a aguardar
 * vistoria" (assim o resultado "aprovada" conclui-a). Outras vistorias durante a garantia
 * (ex.: conservação) não mudam o estado.
 * @returns {string} o estado da obra depois da operação
 */
export function aguardarRececaoDefinitiva(obraId, { funcionario_id = null, numero = null, quando = null } = {}) {
  const obra = obterObra(obraId);
  if (obra.estado !== 'rececao_provisoria') return obra.estado;
  const data = quando ?? agora();
  executar('UPDATE obras SET estado = ?, atualizada_em = ? WHERE id = ?', 'aguarda_vistoria', data, obraId);
  registarHistoricoObra(obraId, {
    funcionario_id, estado: 'aguarda_vistoria', percentagem: obra.percentagem, criado_em: data,
    mensagem: `A obra passa a aguardar a vistoria de receção definitiva${numero ? ` (${numero})` : ''}.`
  });
  return 'aguarda_vistoria';
}

/**
 * Aplica o resultado de uma vistoria à obra (spec 05 "OBRAS").
 * Só muda o estado se a obra estiver "aguarda_vistoria":
 *  - aprovada + receção provisória                      → rececao_provisoria (100 %)
 *  - aprovada + receção definitiva / autorização de utilização → concluida (100 %, data_conclusao = dia da vistoria)
 *  - qualquer outra combinação                           → em_curso
 * Escreve sempre uma linha no histórico da obra: "Vistoria <resultado>: <relatório>".
 * @param {number} obraId
 * @param {{resultado:string, tipo_vistoria:string|null, relatorio?:string|null, numero?:string|null,
 *          funcionario_id?:number|null, quando?:string}} dados
 * @returns {{obra_id:number, estado_anterior:string, estado_novo:string}}
 */
export function aplicarResultadoVistoria(obraId, { resultado, tipo_vistoria, relatorio = null, numero = null, funcionario_id = null, quando = null }) {
  const obra = obterObra(obraId);
  const data = quando ?? agora();
  let estadoNovo = obra.estado;
  let percentagem = obra.percentagem;
  let dataConclusao = obra.data_conclusao;

  if (obra.estado === 'aguarda_vistoria') {
    if (resultado === 'aprovada' && tipo_vistoria === 'rececao_provisoria') {
      estadoNovo = 'rececao_provisoria';
      percentagem = 100;
    } else if (resultado === 'aprovada' && ['rececao_definitiva', 'vistoria_utilizacao'].includes(tipo_vistoria)) {
      estadoNovo = 'concluida';
      percentagem = 100;
      dataConclusao = data.slice(0, 10);
    } else {
      estadoNovo = 'em_curso';
    }
    executar(
      'UPDATE obras SET estado = ?, percentagem = ?, data_conclusao = ?, atualizada_em = ? WHERE id = ?',
      estadoNovo, percentagem, dataConclusao, data, obraId
    );
  }

  const rotulo = (RESULTADOS_VISTORIA[resultado]?.rotulo ?? resultado).toLowerCase();
  const referencia = numero ? ` (${numero})` : '';
  registarHistoricoObra(obraId, {
    funcionario_id,
    estado: estadoNovo !== obra.estado ? estadoNovo : null,
    percentagem: estadoNovo !== obra.estado ? percentagem : null,
    mensagem: `Vistoria ${rotulo}${referencia}: ${relatorio || 'sem observações.'}`,
    criado_em: data
  });
  return { obra_id: obraId, estado_anterior: obra.estado, estado_novo: estadoNovo };
}
