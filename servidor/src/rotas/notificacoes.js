// =====================================================================
// Rotas das notificações (montadas em /api/notificacoes, com sessão).
// Cada pessoa só vê e só altera as suas próprias notificações.
//   GET  /api/notificacoes?nao_lidas=1&limite=50
//   POST /api/notificacoes/:id/lida
//   POST /api/notificacoes/lidas            (marca todas como lidas)
// =====================================================================
import express from 'express';
import { listarNotificacoes, contarNaoLidas, marcarLida, marcarTodasLidas } from '../servicos/notificacoes.js';
import { ErroHttp, inteiro } from '../utils.js';

const router = express.Router();

router.get('/', (req, res) => {
  const naoLidas = ['1', 'true'].includes(String(req.query.nao_lidas ?? ''));
  const limite = Math.min(Math.max(inteiro(req.query.limite) ?? 50, 1), 200);
  res.json({
    notificacoes: listarNotificacoes(req.utilizador.id, { naoLidas, limite }),
    nao_lidas: contarNaoLidas(req.utilizador.id)
  });
});

router.post('/lidas', (req, res) => {
  marcarTodasLidas(req.utilizador.id);
  res.json({ ok: true });
});

router.post('/:id/lida', (req, res) => {
  const id = inteiro(req.params.id);
  if (id === null || !marcarLida(req.utilizador.id, id)) {
    throw new ErroHttp(404, 'Notificação não encontrada.');
  }
  res.json({ ok: true });
});

export default router;
