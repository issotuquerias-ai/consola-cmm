// =====================================================================
// Rota do «Mapa do concelho» (montada em /api/mapa, com sessão e a permissão ver_mapa:
// unidades que trabalham sobretudo na rua, as chefias que as gerem e a Proteção Civil).
//   GET /api/mapa?fechadas=1 → ocorrências COM localização para o mapa da consola e da app
//     âmbito "concelho"  Proteção Civil e visão global (permissoes.mapa_concelho): todas;
//     âmbito "unidade"   as que estão nas unidades que a pessoa chefia e as tarefas em que
//                        é elemento ATIVO da equipa (sempre só o que ela pode ver).
//   Por omissão só as abertas (a "resolvida" conta como aberta); com fechadas=1 junta as
//   encerradas/arquivadas nos últimos 30 dias. Mesma ordem das listas (ORDEM_PADRAO).
//   No máximo 500: se houver mais, entram primeiro as abertas e só depois as fechadas
//   (incluir as encerradas nunca tira abertas do mapa).
// Minimização de dados (RGPD): só dados operacionais — nunca o nome nem o contacto do
// munícipe, a descrição, a resposta ao munícipe ou quem está na equipa (só contagens).
// A Proteção Civil vê o concelho inteiro, mas abrir uma ocorrência segue as regras de
// sempre: pode_abrir é a MESMA regra de podeVerOcorrencia (filtroVisibilidade).
// =====================================================================
import express from 'express';
import { umaLinha, todasLinhas, marcadores } from '../bd/ligacao.js';
import { filtroVisibilidade } from '../servicos/permissoes.js';
import { ORDEM_PADRAO, tipoVistoriaDe } from '../servicos/ocorrencias.js';
import { agora, somarMinutos } from '../utils.js';

const router = express.Router();

// Número máximo de ocorrências no mapa. Quando há mais, entram primeiro as abertas e só
// depois as fechadas, cada grupo pela ORDEM_PADRAO (ver ocorrenciasDoMapa).
const MAX_OCORRENCIAS = 500;

// Com fechadas=1: encerradas/arquivadas nos últimos 30 dias.
const DIAS_FECHADAS = 30;

// Pedaços de SQL constantes (os valores seguem sempre nos parâmetros).
const ABERTA = "o.estado NOT IN ('encerrada', 'arquivada')";
const FECHADA_DESDE = "(o.estado IN ('encerrada', 'arquivada') AND o.encerrada_em >= ?)";
const COM_LOCALIZACAO = 'o.latitude IS NOT NULL AND o.longitude IS NOT NULL';
const SEM_LOCALIZACAO = '(o.latitude IS NULL OR o.longitude IS NULL)';
// Para escolher as que cabem no limite: as abertas (0) antes das fechadas (1).
const ABERTAS_PRIMEIRO = `CASE WHEN ${ABERTA} THEN 0 ELSE 1 END`;

// ---------------------------------------------------------------------
// Condições (alias "o" da tabela ocorrencias)
// ---------------------------------------------------------------------

/**
 * Âmbito do mapa:
 *   concelho → todas as ocorrências;
 *   unidade  → na unidade atual que a pessoa chefia OU com ela na equipa ativa,
 *              sempre junto com filtroVisibilidade (defesa extra, como nas listas).
 * @returns {{ambito:'concelho'|'unidade', sql:string, params:Array}}
 */
function condicaoDoAmbito(u) {
  if (u.permissoes.mapa_concelho) return { ambito: 'concelho', sql: '1 = 1', params: [] };
  const partes = [];
  const params = [];
  if (u.unidades_geridas.length) {
    partes.push(`o.unidade_atual_id IN (${marcadores(u.unidades_geridas.length)})`);
    params.push(...u.unidades_geridas);
  }
  partes.push('EXISTS (SELECT 1 FROM ocorrencia_equipa te WHERE te.ocorrencia_id = o.id AND te.funcionario_id = ? AND te.ativo = 1)');
  params.push(u.id);
  const visivel = filtroVisibilidade(u);
  return { ambito: 'unidade', sql: `(${partes.join(' OR ')}) AND ${visivel.sql}`, params: [...params, ...visivel.params] };
}

// Só as abertas ou, com "fechadas", também as que fecharam há menos de 30 dias
// (o limite vem do relógio do servidor: respeita CMM_AGORA).
function condicaoDosEstados(comFechadas) {
  if (!comFechadas) return { sql: ABERTA, params: [] };
  return { sql: `(${ABERTA} OR ${FECHADA_DESDE})`, params: [somarMinutos(agora(), -DIAS_FECHADAS * 24 * 60)] };
}

// ---------------------------------------------------------------------
// Ocorrências do mapa
// ---------------------------------------------------------------------

/**
 * Ocorrências com localização que cumprem a condição, no formato do mapa. Cada campo é
 * copiado à mão (nada de "...linha"): uma coluna acrescentada à consulta nunca sai por engano.
 * Limite: a subconsulta do WHERE escolhe as que entram (no máximo MAX_OCORRENCIAS) — primeiro
 * as abertas e só depois as fechadas, cada grupo pela ORDEM_PADRAO —, para que «Incluir
 * encerradas» só junte ocorrências ao mapa e nunca tire abertas para dar lugar às fechadas.
 * A resposta segue a ORDEM_PADRAO, como as listas. A subconsulta também usa o alias "o",
 * porque as condições (âmbito, estados) são escritas para ele.
 * Atenção à ordem dos parâmetros: os "?" do SELECT (a minha tarefa e o pode_abrir) vêm
 * antes dos do WHERE e do LIMIT.
 */
function ocorrenciasDoMapa(u, condicao) {
  const visivel = filtroVisibilidade(u);
  const linhas = todasLinhas(
    `SELECT o.id, o.numero, o.tipo, o.assunto, c.nome AS categoria_nome, c.grupo AS categoria_grupo,
            o.prioridade, o.estado, o.morada, o.freguesia, o.latitude, o.longitude,
            o.unidade_atual_id, ua.sigla AS unidade_atual_sigla, ua.nome AS unidade_atual_nome,
            o.criada_em, o.atualizada_em, o.encerrada_em, o.previsao_conclusao, o.data_agendada,
            COALESCE(eq.total, 0) AS equipa_total, COALESCE(eq.notificados, 0) AS equipa_notificados,
            COALESCE(eq.a_caminho, 0) AS equipa_a_caminho, COALESCE(eq.no_local, 0) AS equipa_no_local,
            COALESCE(eq.concluidos, 0) AS equipa_concluidos,
            (SELECT me.estado FROM ocorrencia_equipa me
              WHERE me.ocorrencia_id = o.id AND me.funcionario_id = ? AND me.ativo = 1 LIMIT 1) AS minha_estado,
            CASE WHEN ${visivel.sql} THEN 1 ELSE 0 END AS pode_abrir
     FROM ocorrencias o
     JOIN unidades ua ON ua.id = o.unidade_atual_id
     LEFT JOIN categorias c ON c.id = o.categoria_id
     LEFT JOIN (SELECT e.ocorrencia_id, COUNT(*) AS total,
                       SUM(e.estado = 'notificado') AS notificados, SUM(e.estado = 'a_caminho') AS a_caminho,
                       SUM(e.estado = 'no_local') AS no_local, SUM(e.estado = 'concluido') AS concluidos
                FROM ocorrencia_equipa e WHERE e.ativo = 1 GROUP BY e.ocorrencia_id) eq ON eq.ocorrencia_id = o.id
     WHERE o.id IN (SELECT o.id FROM ocorrencias o
                    WHERE ${condicao.sql} AND ${COM_LOCALIZACAO}
                    ORDER BY ${ABERTAS_PRIMEIRO}, ${ORDEM_PADRAO}
                    LIMIT ?)
     ORDER BY ${ORDEM_PADRAO}`,
    u.id, ...visivel.params, ...condicao.params, MAX_OCORRENCIAS
  );
  return linhas.map((l) => ({
    id: l.id,
    numero: l.numero,
    tipo: l.tipo,
    tipo_vistoria: tipoVistoriaDe(l),
    assunto: l.assunto,
    categoria_nome: l.categoria_nome,
    categoria_grupo: l.categoria_grupo,
    prioridade: l.prioridade,
    estado: l.estado,
    morada: l.morada,
    freguesia: l.freguesia,
    latitude: l.latitude,
    longitude: l.longitude,
    unidade_atual_id: l.unidade_atual_id,
    unidade_atual_sigla: l.unidade_atual_sigla,
    unidade_atual_nome: l.unidade_atual_nome,
    criada_em: l.criada_em,
    atualizada_em: l.atualizada_em,
    encerrada_em: l.encerrada_em,
    previsao_conclusao: l.previsao_conclusao,
    data_agendada: l.data_agendada,
    // só contagens da equipa ATIVA (nunca nomes nem ids das pessoas)
    equipa: {
      total: l.equipa_total, notificados: l.equipa_notificados, a_caminho: l.equipa_a_caminho,
      no_local: l.equipa_no_local, concluidos: l.equipa_concluidos
    },
    // a pessoa é elemento ativo da equipa: o seu passo (notificado, a_caminho, no_local, concluido)
    minha_tarefa: l.minha_estado ? { estado: l.minha_estado } : null,
    // false → os clientes não oferecem «Abrir» (a ocorrência é tratada por outra unidade)
    pode_abrir: l.pode_abrir === 1
  }));
}

// Unidades onde estão as ocorrências do mapa (para o filtro por unidade), por sigla.
function unidadesPresentes(ocorrencias) {
  const porId = new Map();
  for (const o of ocorrencias) {
    if (!porId.has(o.unidade_atual_id)) {
      porId.set(o.unidade_atual_id, { id: o.unidade_atual_id, sigla: o.unidade_atual_sigla, nome: o.unidade_atual_nome });
    }
  }
  return [...porId.values()].sort((a, b) => a.sigla.localeCompare(b.sigla, 'pt'));
}

// ---------------------------------------------------------------------
// GET /api/mapa → { ambito, ocorrencias: [...], sem_localizacao, unidades: [{ id, sigla, nome }], total }
// sem_localizacao = ocorrências do mesmo âmbito e filtro que não têm coordenadas (não aparecem no mapa).
// ---------------------------------------------------------------------
router.get('/', (req, res) => {
  const u = req.utilizador;
  const comFechadas = ['1', 'true'].includes(String(req.query.fechadas ?? ''));
  const ambito = condicaoDoAmbito(u);
  const estados = condicaoDosEstados(comFechadas);
  const condicao = { sql: `${ambito.sql} AND ${estados.sql}`, params: [...ambito.params, ...estados.params] };

  const ocorrencias = ocorrenciasDoMapa(u, condicao);
  const semLocalizacao = umaLinha(
    `SELECT COUNT(*) AS n FROM ocorrencias o WHERE ${condicao.sql} AND ${SEM_LOCALIZACAO}`, ...condicao.params
  ).n;

  res.json({
    ambito: ambito.ambito,
    ocorrencias,
    sem_localizacao: semLocalizacao,
    unidades: unidadesPresentes(ocorrencias),
    total: ocorrencias.length
  });
});

export default router;
