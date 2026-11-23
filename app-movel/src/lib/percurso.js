// «Percurso da ocorrência» (ecrã da tarefa): as seis etapas do núcleo
//   Registada → Encaminhada → Equipa enviada → Em curso → Resolvida → Encerrada
// calculadas a partir do detalhe da ocorrência (estado, criada_em, previsao_conclusao e histórico).
//
// Regras (as mesmas do «Percurso da ocorrência» da consola):
//   - cada etapa fica 'feita', 'atual', 'por_fazer' ou 'saltada' (não aconteceu: ex.: uma vistoria
//     nasce já com a equipa, por isso «Encaminhada» é saltada; uma queixa arquivada na triagem nunca
//     foi encaminhada);
//   - a data de uma etapa feita é a última vez que a ocorrência ENTROU nesse estado (estado_novo
//     do histórico); a etapa atual mostra "desde" quando lá entrou;
//   - depois de uma reabertura o percurso recomeça: só conta o histórico desde a última «Reaberta»
//     (e o ecrã mostra «Reaberta a …»); uma queixa devolvida à triagem mostra «Devolvida à triagem a …»;
//   - "Em espera" fica na etapa «Em curso», com a pastilha de pausa e a previsão de conclusão;
//   - "Arquivada" é o fim alternativo: aparece no lugar de «Encerrada».
//
// Função "pura" (sem React Native): é testada em Node.

export const ETAPAS_PERCURSO = [
  { chave: 'registada', rotulo: 'Registada', estados: ['registada'] },
  { chave: 'encaminhada', rotulo: 'Encaminhada', estados: ['encaminhada'] },
  { chave: 'equipa', rotulo: 'Equipa enviada', estados: ['atribuida'] },
  { chave: 'em_curso', rotulo: 'Em curso', estados: ['em_curso', 'em_espera'] },
  { chave: 'resolvida', rotulo: 'Resolvida', estados: ['resolvida'] },
  { chave: 'encerrada', rotulo: 'Encerrada', estados: ['encerrada', 'arquivada'] },
];

const FECHADOS = ['encerrada', 'arquivada'];

// Texto para os leitores de ecrã (a cor e o ícone não chegam)
export const SITUACAO_ETAPA = {
  feita: 'concluída',
  atual: 'etapa atual',
  por_fazer: 'por fazer',
  saltada: 'não aconteceu',
};

/**
 * @param {object} oc  detalhe da ocorrência (GET /api/ocorrencias/:id)
 * @returns {{
 *   etapas: { chave, rotulo, numero, situacao: 'feita'|'atual'|'por_fazer'|'saltada', quando: string|null,
 *             desde: boolean, emEspera: boolean, previsao: string|null, fim: boolean, arquivada: boolean }[],
 *   indiceAtual: number,
 *   arquivada: boolean,
 *   reaberta: object|null,    // entrada «reaberta» mais recente do histórico (criado_em, mensagem…)
 *   devolvida: object|null,   // entrada «devolvida» mais recente, só enquanto está de novo na triagem
 * }}
 */
export function calcularPercurso(oc) {
  const historico = Array.isArray(oc?.historico) ? oc.historico : [];
  const estado = oc?.estado ?? 'registada';

  // Depois da última reabertura, o percurso recomeça
  let inicio = 0;
  historico.forEach((h, i) => {
    if (h?.acao === 'reaberta') inicio = i;
  });
  const ciclo = historico.slice(inicio);
  // Última vez (no ciclo atual) que a ocorrência entrou num destes estados
  const entrouEm = (estados) => [...ciclo].reverse().find((h) => estados.includes(h?.estado_novo))?.criado_em ?? null;
  const maisRecente = (acao) => [...historico].reverse().find((h) => h?.acao === acao) ?? null;

  const fechada = FECHADOS.includes(estado);
  const arquivada = estado === 'arquivada';
  let indiceAtual = ETAPAS_PERCURSO.findIndex((e) => e.estados.includes(estado));
  if (indiceAtual < 0) indiceAtual = 0; // estado desconhecido: mostra-a como acabada de registar

  const etapas = ETAPAS_PERCURSO.map((etapa, i) => {
    const e = {
      chave: etapa.chave,
      rotulo: etapa.rotulo,
      numero: i + 1,
      situacao: 'por_fazer',
      quando: null,
      desde: false,
      emEspera: false,
      previsao: null,
      fim: false,
      arquivada: false,
    };
    if (i < indiceAtual) {
      e.quando = i === 0 ? (oc?.criada_em ?? null) : entrouEm(etapa.estados);
      e.situacao = e.quando ? 'feita' : 'saltada';
    } else if (i === indiceAtual) {
      // Fechada: a última etapa fica feita (Encerrada ou Arquivada). Aberta: "desde" quando lá entrou.
      e.situacao = fechada ? 'feita' : 'atual';
      e.quando = i === 0 ? (oc?.criada_em ?? null) : (entrouEm([estado]) ?? null);
      e.desde = !fechada && i > 0 && Boolean(e.quando);
      e.fim = fechada;
      if (arquivada) {
        e.rotulo = 'Arquivada';
        e.arquivada = true;
      }
      if (estado === 'em_espera') {
        e.emEspera = true;
        e.previsao = oc?.previsao_conclusao ?? null;
      }
    }
    return e;
  });

  return {
    etapas,
    indiceAtual,
    arquivada,
    reaberta: maisRecente('reaberta'),
    devolvida: estado === 'registada' ? maisRecente('devolvida') : null,
  };
}
