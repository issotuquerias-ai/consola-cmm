// =====================================================================
// Rotas das unidades orgânicas (montadas em /api/unidades, com sessão):
//   GET /api/unidades                         lista de todas as unidades
//   GET /api/unidades/:id/membros?data=       membros + situação do dia (só chefes da unidade)
//     Com a assiduidade (E5) desligada, cada membro vem com registo e situacao a null
//     (o «Enviar equipa» mostra só as pessoas e as tarefas ativas).
// =====================================================================
import express from 'express';
import { todasLinhas, umaLinha } from '../bd/ligacao.js';
import { MODULOS } from '../config.js';
import { exigirPermissao } from '../servicos/permissoes.js';
import { membrosDaUnidade } from '../servicos/ocorrencias.js';
import { ErroHttp, inteiro, hoje, dataValida } from '../utils.js';

const router = express.Router();

router.get('/', (req, res) => {
  const unidades = todasLinhas(
    `SELECT id, sigla, nome, tipo, unidade_mae_id, descricao, recebe_queixas, ver_obras, gerir_obras, ver_mapa, cor, icone
     FROM unidades ORDER BY ordem, sigla`
  );
  res.json({ unidades });
});

router.get('/:id/membros', exigirPermissao('chefiar'), (req, res) => {
  const id = inteiro(req.params.id);
  if (id === null || !umaLinha('SELECT id FROM unidades WHERE id = ?', id)) {
    throw new ErroHttp(404, 'Unidade não encontrada.');
  }
  if (!req.utilizador.unidades_geridas.includes(id)) {
    throw new ErroHttp(403, 'Só pode consultar as unidades que chefia.');
  }
  const data = req.query.data ? String(req.query.data) : hoje();
  if (!dataValida(data)) throw new ErroHttp(400, 'Data inválida (use AAAA-MM-DD).');
  const membros = membrosDaUnidade(id, data);
  res.json({ data, membros: MODULOS.assiduidade ? membros : membros.map((m) => ({ ...m, registo: null, situacao: null })) });
});

export default router;
