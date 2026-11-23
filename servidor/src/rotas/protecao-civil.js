// =====================================================================
// Rotas da Proteção Civil (montadas em /api/pc, com sessão) — SIMULAÇÃO / EXERCÍCIO.
// As regras e as permissões de cada cargo estão em servicos/protecao-civil.js.
//   GET    /estado                         estado geral (qualquer utilizador)
//   GET    /alertas?estado=&limite=        avisos à população (rascunhos só para o SMPC)
//   GET    /alertas/:id                    um aviso
//   POST   /alertas                        (SMPC) prepara um rascunho ou emite logo
//   POST   /alertas/:id/emitir             (quem valida) valida e emite um rascunho
//   POST   /alertas/:id/terminar           (quem termina avisos) fim de situação
//   DELETE /alertas/:id                    apaga um rascunho
//   GET    /eventos?limite=                registo das decisões municipais
//   POST   /eventos                        nova decisão (permissão conforme o tipo)
//   GET    /avisos-meteo?todos=1  ·  POST /avisos-meteo  ·  DELETE /avisos-meteo/:id   (IPMA, simulado)
//   PUT    /indicadores/:chave             (SMPC) perigo_incendio ou epe (entradas externas simuladas)
//   GET    /cargos  ·  GET /contactos  ·  GET /modelos
// =====================================================================
import express from 'express';
import { exigirPermissao } from '../servicos/permissoes.js';
import {
  estadoPC, listarAlertas, obterAlerta, criarAlerta, emitirAlerta, terminarAlerta, apagarRascunho,
  listarEventos, registarEvento, listarAvisosMeteo, criarAvisoMeteo, apagarAvisoMeteo, atualizarIndicador,
  cargosPC, contactosPC, modelosAlerta
} from '../servicos/protecao-civil.js';
import { inteiro } from '../utils.js';

const router = express.Router();

// Limite de linhas pedido na query string, entre 1 e o máximo indicado.
function limiteDaQuery(req, porOmissao, maximo) {
  return Math.min(Math.max(inteiro(req.query.limite) ?? porOmissao, 1), maximo);
}

router.get('/estado', (req, res) => {
  res.json(estadoPC(req.utilizador));
});

// --- Avisos à população ---------------------------------------------
router.get('/alertas', (req, res) => {
  const estado = req.query.estado ? String(req.query.estado) : 'todos';
  res.json({ alertas: listarAlertas(req.utilizador, { estado, limite: limiteDaQuery(req, 100, 500) }) });
});

router.get('/alertas/:id', (req, res) => {
  res.json(obterAlerta(req.params.id, req.utilizador));
});

router.post('/alertas', exigirPermissao('protecao_civil'), (req, res) => {
  res.status(201).json(criarAlerta(req.utilizador, req.body ?? {}));
});

router.post('/alertas/:id/emitir', (req, res) => {
  res.json(emitirAlerta(req.utilizador, req.params.id, req.body ?? {}));
});

router.post('/alertas/:id/terminar', (req, res) => {
  res.json(terminarAlerta(req.utilizador, req.params.id, req.body ?? {}));
});

router.delete('/alertas/:id', exigirPermissao('protecao_civil'), (req, res) => {
  apagarRascunho(req.utilizador, req.params.id);
  res.json({ ok: true });
});

// --- Decisões municipais ----------------------------------------------
router.get('/eventos', (req, res) => {
  res.json({ eventos: listarEventos(limiteDaQuery(req, 50, 500)) });
});

router.post('/eventos', (req, res) => {
  res.status(201).json(registarEvento(req.utilizador, req.body ?? {}));
});

// --- Entradas externas simuladas (IPMA, ANEPC) -------------------------
router.get('/avisos-meteo', (req, res) => {
  const todos = ['1', 'true'].includes(String(req.query.todos ?? ''));
  res.json({ avisos: listarAvisosMeteo({ todos }) });
});

router.post('/avisos-meteo', exigirPermissao('protecao_civil'), (req, res) => {
  res.status(201).json(criarAvisoMeteo(req.utilizador, req.body ?? {}));
});

router.delete('/avisos-meteo/:id', exigirPermissao('protecao_civil'), (req, res) => {
  apagarAvisoMeteo(req.params.id);
  res.json({ ok: true });
});

router.put('/indicadores/:chave', exigirPermissao('protecao_civil'), (req, res) => {
  res.json(atualizarIndicador(req.utilizador, req.params.chave, req.body?.valor));
});

// --- Informação de referência -----------------------------------------
router.get('/cargos', (req, res) => {
  res.json({ cargos: cargosPC() });
});

router.get('/contactos', (req, res) => {
  res.json({ contactos: contactosPC() });
});

router.get('/modelos', (req, res) => {
  res.json({ modelos: modelosAlerta() });
});

export default router;
