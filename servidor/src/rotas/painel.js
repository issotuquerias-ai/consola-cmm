// =====================================================================
// Rota do painel inicial (montada em /api/painel, com sessão):
//   GET /api/painel → números do dia adaptados ao papel de quem entra:
//     ocorrencias     caixa / triagem / as minhas tarefas por fazer / urgentes abertas / por estado
//     equipa          resumo da assiduidade de hoje das unidades que chefia (só chefes)
//     obras           resumo das obras do concelho (quem tem acesso às obras)
//     alertas_ativos  avisos de proteção civil em vigor (todos veem)
//     situacao_pc     situação de alerta, PMEPC e Estado de Prontidão Municipal
//     recentes        as 6 ocorrências atualizadas mais recentemente (das que pode ver)
//     global          uma linha por unidade de topo (só Presidente e Vereador)
// Os números das ocorrências usam as MESMAS condições das listas
// (servicos/ocorrencias.js → condicaoDaVista), por isso batem certo com elas.
// Obras e Proteção Civil vêm dos respetivos serviços (os mesmos cálculos de
// /api/obras e /api/pc/estado).
// Extensões desligadas (CMM_MODULOS): equipa e global.presentes_hoje (assiduidade), obras,
// alertas_ativos e situacao_pc (Proteção Civil) vêm a null.
// =====================================================================
import express from 'express';
import { umaLinha, todasLinhas, marcadores } from '../bd/ligacao.js';
import { MODULOS } from '../config.js';
import { ESTADOS_ASSIDUIDADE } from '../constantes.js';
import { condicaoDaVista, contarPorEstado, listarResumo, contarTarefasPorFazer } from '../servicos/ocorrencias.js';
import { resumoEquipaDoChefe } from '../servicos/assiduidade.js';
import { resumoObras } from '../servicos/obras.js';
import { alertasAtivos, situacaoPC } from '../servicos/protecao-civil.js';
import { hoje } from '../utils.js';

const router = express.Router();

// Estados de assiduidade que contam como "de serviço" (presente, serviço externo, teletrabalho, piquete, formação).
const ESTADOS_PRESENCA = Object.keys(ESTADOS_ASSIDUIDADE)
  .filter((e) => ESTADOS_ASSIDUIDADE[e].conta_como === 'presenca');

// Uma ocorrência está "aberta" enquanto não for encerrada nem arquivada.
const ABERTA = "o.estado NOT IN ('encerrada', 'arquivada')";

// Número de ocorrências que cumprem a condição.
function contar(whereSql, params) {
  return umaLinha(`SELECT COUNT(*) AS n FROM ocorrencias o WHERE ${whereSql}`, ...params).n;
}

// ---------------------------------------------------------------------
// Ocorrências
// ---------------------------------------------------------------------
// "visiveis" = condição da vista "todas" (tudo o que o utilizador pode ver).
function resumoOcorrencias(u, visiveis) {
  const caixa = condicaoDaVista('caixa', u);
  const triagem = condicaoDaVista('triagem', u);
  return {
    caixa: contar(caixa.sql, caixa.params),
    triagem: contar(triagem.sql, triagem.params),
    // tarefas POR FAZER: a mesma definição do contador da lista (servicos/ocorrencias.js →
    // condicaoTarefasPorFazer): sou elemento ativo, não concluí a minha parte e a ocorrência está a decorrer
    minhas_tarefas: contarTarefasPorFazer(u.id),
    urgentes_abertas: contar(`${visiveis.sql} AND o.prioridade = 'urgente' AND ${ABERTA}`, visiveis.params),
    por_estado: contarPorEstado(visiveis.sql, visiveis.params)
  };
}

// ---------------------------------------------------------------------
// Equipa (chefes): o resumo vem de servicos/assiduidade.js (resumoEquipaDoChefe),
// o MESMO cálculo de GET /api/assiduidade/equipa — os números batem sempre certo.
// ---------------------------------------------------------------------

// ---------------------------------------------------------------------
// Obras do concelho: os mesmos números dos cartões de /api/obras (servicos/obras.js),
// só com os quatro indicadores que o painel mostra.
// ---------------------------------------------------------------------
function resumoObrasPainel() {
  const { em_curso, aguarda_vistoria, atrasadas, concluidas_ano } = resumoObras();
  return { em_curso, aguarda_vistoria, atrasadas, concluidas_ano };
}

// ---------------------------------------------------------------------
// Visão global (Presidente e Vereador)
// ---------------------------------------------------------------------
function resumoGlobal() {
  // "arvore" liga cada unidade à sua unidade de topo (ex.: UMAU → DPTU, SMCRADARU → SMAS).
  const porUnidade = todasLinhas(
    `WITH RECURSIVE arvore(id, topo_id) AS (
       SELECT id, id FROM unidades WHERE unidade_mae_id IS NULL
       UNION ALL
       SELECT u.id, a.topo_id FROM unidades u JOIN arvore a ON u.unidade_mae_id = a.id
     )
     SELECT t.id, t.sigla, t.nome,
            COUNT(o.id) AS abertas,
            COALESCE(SUM(o.prioridade = 'urgente'), 0) AS urgentes
     FROM unidades t
     JOIN arvore a ON a.topo_id = t.id
     LEFT JOIN ocorrencias o ON o.unidade_atual_id = a.id AND ${ABERTA}
     WHERE t.unidade_mae_id IS NULL
     GROUP BY t.id
     ORDER BY t.ordem, t.sigla`
  );
  // presenças do dia: só com a assiduidade (E5) ligada
  const presentes = !MODULOS.assiduidade ? null : umaLinha(
    `SELECT COUNT(*) AS n FROM assiduidade a JOIN funcionarios f ON f.id = a.funcionario_id
     WHERE f.ativo = 1 AND a.data = ? AND a.estado IN (${marcadores(ESTADOS_PRESENCA.length)})`,
    hoje(), ...ESTADOS_PRESENCA
  ).n;
  return {
    por_unidade: porUnidade,
    total_abertas: porUnidade.reduce((soma, un) => soma + un.abertas, 0),
    presentes_hoje: presentes
  };
}

// ---------------------------------------------------------------------
// GET /api/painel
// ---------------------------------------------------------------------
router.get('/', (req, res) => {
  const u = req.utilizador;
  const p = u.permissoes;
  const visiveis = condicaoDaVista('todas', u);
  res.json({
    ocorrencias: resumoOcorrencias(u, visiveis),
    equipa: MODULOS.assiduidade ? resumoEquipaDoChefe(u) : null,
    // a página "Visão municipal" também mostra o resumo das obras
    obras: MODULOS.obras && (p.ver_obras || p.visao_global) ? resumoObrasPainel() : null,
    // avisos em vigor, mais graves primeiro (o mesmo objeto "alerta" de /api/pc)
    alertas_ativos: MODULOS.protecao_civil ? alertasAtivos() : null,
    situacao_pc: MODULOS.protecao_civil ? situacaoPC() : null,
    recentes: listarResumo(visiveis.sql, visiveis.params, 'o.atualizada_em DESC, o.id DESC', 6, u.id),
    global: p.visao_global ? resumoGlobal() : null
  });
});

export default router;
