// =====================================================================
// Rotas da assiduidade (montadas em /api/assiduidade, com sessão).
// As regras estão em servicos/assiduidade.js; aqui só se leem os pedidos.
//   GET  /equipa?data=&unidade_id=          (chefes) equipa do dia + resumo + justificações por decidir
//   GET  /mapa?mes=AAAA-MM&unidade_id=      (chefes) mapa mensal + alerta de faltas injustificadas (LTFP)
//   GET  /eu?mes=AAAA-MM                    a minha assiduidade (registos, prazos para justificar)
//   POST /entrada  ·  POST /saida           registo de entrada/saída de hoje
//   POST /justificar { data, justificacao } o trabalhador justifica uma falta (prazo: 5 dias úteis)
//   PUT  /:funcionarioId/:data              (chefe) define o estado desse dia
//   POST /:funcionarioId/:data/decisao      (chefe) aceita ou recusa a justificação
// =====================================================================
import express from 'express';
import { exigirPermissao } from '../servicos/permissoes.js';
import {
  equipaDoDia, mapaMensal, minhaAssiduidade, registarEntrada, registarSaida, justificarFalta,
  definirEstado, decidirJustificacao, lerData, lerMes
} from '../servicos/assiduidade.js';
import { ErroHttp, inteiro } from '../utils.js';

const router = express.Router();

// unidade_id opcional da query string (tem de ser um número).
function unidadeDaQuery(req) {
  if (req.query.unidade_id === undefined || req.query.unidade_id === '') return null;
  const id = inteiro(req.query.unidade_id);
  if (id === null) throw new ErroHttp(400, 'Unidade inválida.');
  return id;
}

router.get('/equipa', exigirPermissao('chefiar'), (req, res) => {
  res.json(equipaDoDia(req.utilizador, { data: lerData(req.query.data), unidadeId: unidadeDaQuery(req) }));
});

router.get('/mapa', exigirPermissao('chefiar'), (req, res) => {
  res.json(mapaMensal(req.utilizador, { mes: lerMes(req.query.mes), unidadeId: unidadeDaQuery(req) }));
});

router.get('/eu', (req, res) => {
  res.json(minhaAssiduidade(req.utilizador, { mes: lerMes(req.query.mes) }));
});

router.post('/entrada', (req, res) => {
  res.json({ registo: registarEntrada(req.utilizador) });
});

router.post('/saida', (req, res) => {
  res.json({ registo: registarSaida(req.utilizador) });
});

router.post('/justificar', (req, res) => {
  res.json({ registo: justificarFalta(req.utilizador, req.body ?? {}) });
});

router.put('/:funcionarioId/:data', exigirPermissao('chefiar'), (req, res) => {
  res.json({ registo: definirEstado(req.utilizador, req.params.funcionarioId, req.params.data, req.body ?? {}) });
});

router.post('/:funcionarioId/:data/decisao', exigirPermissao('chefiar'), (req, res) => {
  res.json({ registo: decidirJustificacao(req.utilizador, req.params.funcionarioId, req.params.data, req.body ?? {}) });
});

export default router;
