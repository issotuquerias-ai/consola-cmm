// =====================================================================
// Rotas das ocorrências (montadas em /api/ocorrencias, com sessão).
// As regras do fluxo estão TODAS no motor (servicos/ocorrencias.js): aqui só
// se leem os dados do pedido, se chama o motor e se devolve o JSON.
//   GET    /api/ocorrencias?vista=&estado=&prioridade=&unidade_id=&tipo=&q=&limite=
//   GET    /api/ocorrencias/categorias
//   GET    /api/ocorrencias/:id                 detalhe (marca a tarefa como "vista")
//   POST   /api/ocorrencias                     nova ocorrência (201)
//   POST   /api/ocorrencias/:id/<ação>          encaminhar, devolver, equipa, progresso, estado,
//                                               resolver, encerrar, arquivar, reabrir, notas, anexos
//   DELETE /api/ocorrencias/:id/equipa/:funcionarioId   retira uma pessoa da equipa
// =====================================================================
import express from 'express';
import { db, umaLinha, todasLinhas, marcadores } from '../bd/ligacao.js';
import { ESTADOS_OCORRENCIA, PRIORIDADES, TIPOS_OCORRENCIA } from '../constantes.js';
import { unidadesDescendentes } from '../servicos/permissoes.js';
import {
  VISTAS, vistaPorOmissao, condicaoDaVista, contarPorEstado, listarResumo, carregarDetalhe,
  criarOcorrencia, executarAcao, ORDEM_PADRAO, contarTarefasPorFazer
} from '../servicos/ocorrencias.js';
import { ErroHttp, inteiro, texto, semAcentos } from '../utils.js';

const router = express.Router();

// Função SQL usada na pesquisa: compara sem acentos e sem distinguir maiúsculas
// ('agua' encontra 'Água'). Fica registada na ligação à base de dados.
db.function('sem_acentos', { deterministic: true },
  (valor) => (valor === null || valor === undefined ? null : semAcentos(valor).toLowerCase()));

// Pesquisa livre: número, assunto, morada ou nome do munícipe ('\' é o carácter de escape do LIKE).
const CONDICAO_PESQUISA = `(sem_acentos(o.numero) LIKE ? ESCAPE '\\' OR sem_acentos(o.assunto) LIKE ? ESCAPE '\\'
  OR sem_acentos(o.morada) LIKE ? ESCAPE '\\' OR sem_acentos(o.municipe_nome) LIKE ? ESCAPE '\\')`;

// ---------------------------------------------------------------------
// Ajudas
// ---------------------------------------------------------------------

// Id da ocorrência no caminho (/:id). Um id que não é número → 404, como uma ocorrência inexistente.
function idDaOcorrencia(req) {
  const id = inteiro(req.params.id);
  if (id === null || id <= 0) throw new ErroHttp(404, 'Ocorrência não encontrada.');
  return id;
}

// Lê um filtro que pode trazer vários valores separados por vírgulas ('em_curso,em_espera')
// e confirma que todos existem na enumeração. Devolve [] quando o filtro não foi indicado.
function lerLista(valor, enumeracao, nome) {
  if (valor === undefined) return [];
  const valores = [valor].flat().join(',').split(',').map((v) => v.trim()).filter(Boolean);
  for (const v of valores) {
    if (!Object.hasOwn(enumeracao, v)) throw new ErroHttp(400, `Valor inválido no filtro «${nome}»: ${v}.`);
  }
  return [...new Set(valores)];
}

// Filtro por unidade: só a própria unidade ou as unidades que a pessoa chefia
// (quem tem visão global pode escolher qualquer uma). Inclui as subunidades.
function unidadesDoFiltro(valor, utilizador) {
  const id = inteiro(valor);
  if (id === null || !umaLinha('SELECT id FROM unidades WHERE id = ?', id)) {
    throw new ErroHttp(400, 'Unidade inválida no filtro.');
  }
  const permitida = utilizador.permissoes.visao_global ||
    utilizador.unidades_geridas.includes(id) || utilizador.unidade.id === id;
  if (!permitida) throw new ErroHttp(403, 'Só pode filtrar pela sua unidade ou pelas unidades que chefia.');
  return unidadesDescendentes(id);
}

// Texto da pesquisa → padrão do LIKE, sem acentos e com %, _ e \ escapados.
function padraoPesquisa(q) {
  const limpo = semAcentos(q).toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`);
  return `%${limpo}%`;
}

// ---------------------------------------------------------------------
// Lista
// ---------------------------------------------------------------------

// GET /api/ocorrencias → { vista, ocorrencias: [resumo], contagens: { <estado>: n }, tarefas_por_fazer }
// As contagens são da mesma vista e dos mesmos filtros, ignorando só o filtro de estado
// (servem para os "chips" de estado mostrarem quantas há de cada).
// tarefas_por_fazer = o mesmo número de painel.ocorrencias.minhas_tarefas (para o contador do menu).
router.get('/', (req, res) => {
  const u = req.utilizador;
  const vista = texto(req.query.vista) ?? vistaPorOmissao(u);
  if (!VISTAS.includes(vista)) throw new ErroHttp(400, `Vista inválida (use ${VISTAS.join(', ')}).`);

  const estados = lerLista(req.query.estado, ESTADOS_OCORRENCIA, 'estado');
  const prioridades = lerLista(req.query.prioridade, PRIORIDADES, 'prioridade');
  const tipos = lerLista(req.query.tipo, TIPOS_OCORRENCIA, 'tipo');
  const limite = Math.min(Math.max(inteiro(req.query.limite) ?? 200, 1), 500);

  // Condição base = vista (já com a visibilidade) + filtros. Os pedaços de SQL são
  // constantes; os valores escolhidos pelo utilizador vão sempre nos parâmetros.
  const base = condicaoDaVista(vista, u);
  const partes = [base.sql];
  const params = [...base.params];
  if (prioridades.length) {
    partes.push(`o.prioridade IN (${marcadores(prioridades.length)})`);
    params.push(...prioridades);
  }
  if (tipos.length) {
    partes.push(`o.tipo IN (${marcadores(tipos.length)})`);
    params.push(...tipos);
  }
  if (texto(req.query.unidade_id) !== null) {
    const unidades = unidadesDoFiltro(req.query.unidade_id, u);
    partes.push(`o.unidade_atual_id IN (${marcadores(unidades.length)})`);
    params.push(...unidades);
  }
  const q = texto(req.query.q, 100);
  if (q) {
    partes.push(CONDICAO_PESQUISA);
    const padrao = padraoPesquisa(q);
    params.push(padrao, padrao, padrao, padrao);
  }
  const semEstado = partes.join(' AND ');

  // A lista aplica também o filtro de estado.
  let where = semEstado;
  const paramsLista = [...params];
  if (estados.length) {
    where += ` AND o.estado IN (${marcadores(estados.length)})`;
    paramsLista.push(...estados);
  }

  res.json({
    vista,
    ocorrencias: listarResumo(where, paramsLista, ORDEM_PADRAO, limite, u.id),
    contagens: contarPorEstado(semEstado, params),
    tarefas_por_fazer: contarTarefasPorFazer(u.id)
  });
});

// GET /api/ocorrencias/categorias → { categorias: [...] } (para o formulário de registo).
// Tem de vir antes de "/:id" para "categorias" não ser lido como um id.
router.get('/categorias', (req, res) => {
  const categorias = todasLinhas(
    `SELECT c.id, c.grupo, c.nome, c.unidade_sugerida_id, u.sigla AS unidade_sugerida_sigla,
            c.prioridade_sugerida, c.entidade_externa
     FROM categorias c LEFT JOIN unidades u ON u.id = c.unidade_sugerida_id
     ORDER BY c.ordem, c.id`
  );
  res.json({ categorias });
});

// ---------------------------------------------------------------------
// Detalhe e criação
// ---------------------------------------------------------------------

// GET /api/ocorrencias/:id → detalhe. Se a pessoa é elemento ativo da equipa e
// ainda não tinha aberto a tarefa, fica registado "visto_em" (o chefe vê "visto às 10:12").
router.get('/:id', (req, res) => {
  res.json(carregarDetalhe(idDaOcorrencia(req), req.utilizador, { marcarVisto: true }));
});

// POST /api/ocorrencias → 201 + detalhe. O tipo (queixa, interna, proteção civil)
// é decidido pelo motor conforme o papel de quem regista.
router.post('/', (req, res) => {
  res.status(201).json(criarOcorrencia(req.utilizador, req.body ?? {}));
});

// ---------------------------------------------------------------------
// Ações do fluxo (spec 02 §4). Cada uma devolve o detalhe atualizado.
// O motor verifica as permissões: 403 sem permissão, 409 estado errado.
// ---------------------------------------------------------------------

// Caminho do pedido → nome da ação no motor.
const ACOES_POR_CAMINHO = {
  encaminhar: 'encaminhar',       // { unidade_id, mensagem? }
  devolver: 'devolver',           // { motivo }
  equipa: 'enviar_equipa',        // { funcionario_ids: [..], instrucoes? }
  progresso: 'progresso',         // { estado: a_caminho|no_local|concluido, mensagem?, resultado_vistoria? }
  estado: 'informar_estado',      // { estado: em_curso|em_espera, mensagem, previsao_conclusao? }
  resolver: 'marcar_resolvida',   // { mensagem? }
  encerrar: 'encerrar',           // { resposta_municipe?, mensagem? }
  arquivar: 'arquivar',           // { motivo }
  reabrir: 'reabrir',             // { motivo }
  notas: 'nota',                  // { mensagem }
  anexos: 'anexo'                 // { imagem: data URL ou base64, legenda? }
};

for (const [caminho, acao] of Object.entries(ACOES_POR_CAMINHO)) {
  router.post(`/:id/${caminho}`, (req, res) => {
    res.json(executarAcao(acao, idDaOcorrencia(req), req.utilizador, req.body ?? {}));
  });
}

// DELETE /api/ocorrencias/:id/equipa/:funcionarioId → retira a pessoa da equipa ativa.
router.delete('/:id/equipa/:funcionarioId', (req, res) => {
  const funcionarioId = inteiro(req.params.funcionarioId);
  if (funcionarioId === null) throw new ErroHttp(400, 'Trabalhador inválido.');
  res.json(executarAcao('remover_membro', idDaOcorrencia(req), req.utilizador, { funcionario_id: funcionarioId }));
});

export default router;
