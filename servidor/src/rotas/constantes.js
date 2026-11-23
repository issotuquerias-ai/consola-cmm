// =====================================================================
// GET /api/constantes (público): todas as enumerações (rótulos e cores),
// para os clientes não terem de repetir esta informação, e "modulos" —
// as extensões ligadas neste servidor ({ tempo_real: true, mapa: false, ... },
// ver config.js → MODULOS), para a consola e a app se adaptarem antes do login.
// =====================================================================
import express from 'express';
import { constantesPublicas } from '../constantes.js';
import { MODULOS } from '../config.js';

const router = express.Router();

router.get('/constantes', (req, res) => {
  res.json({ ...constantesPublicas(), modulos: { ...MODULOS } });
});

export default router;
