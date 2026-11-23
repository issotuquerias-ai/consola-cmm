// =====================================================================
// Rotas de login e sessão:
//   GET  /api/login/estrutura  (público) unidades → abas → pessoas, para o ecrã de login
//   POST /api/auth/login       (público) { funcionario_id, perfil, senha, dispositivo }
//   GET  /api/auth/eu          dados do utilizador com sessão
//   POST /api/auth/sair        termina a sessão
//   POST /api/auth/senha       muda a senha
// =====================================================================
import express from 'express';
import { todasLinhas } from '../bd/ligacao.js';
import { PERFIS, ABAS_LOGIN, GRUPOS_LOGIN } from '../constantes.js';
import { entrar, exigirSessao, terminarSessao, alterarSenha } from '../servicos/autenticacao.js';
import { fecharLigacoes } from '../servicos/tempo-real.js';

const router = express.Router();

// Lista as subunidades de uma unidade (filhas, netas...), em profundidade e pela ordem definida.
function subunidadesDe(unidadeId, filhosPorMae) {
  const resultado = [];
  for (const filha of filhosPorMae.get(unidadeId) ?? []) {
    resultado.push(filha, ...subunidadesDe(filha.id, filhosPorMae));
  }
  return resultado;
}

// Estrutura do ecrã de login: grupos → unidades de topo → abas (perfis) → pessoas.
// As pessoas das unidades de 3.º grau / setores dos SMAS aparecem na entrada da unidade de topo.
function estruturaDoLogin() {
  const unidades = todasLinhas('SELECT * FROM unidades ORDER BY ordem, sigla');
  const pessoas = todasLinhas(
    `SELECT f.id, f.nome, f.numero_mecanografico, f.cargo, f.perfil, f.unidade_id, u.sigla AS unidade_sigla
     FROM funcionarios f JOIN unidades u ON u.id = f.unidade_id
     WHERE f.ativo = 1`
  ).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));

  const filhosPorMae = new Map();
  for (const u of unidades) {
    if (!u.unidade_mae_id) continue;
    if (!filhosPorMae.has(u.unidade_mae_id)) filhosPorMae.set(u.unidade_mae_id, []);
    filhosPorMae.get(u.unidade_mae_id).push(u);
  }

  const entrada = (u) => {
    const subunidades = subunidadesDe(u.id, filhosPorMae);
    const idsDaEntrada = new Set([u.id, ...subunidades.map((s) => s.id)]);
    return {
      unidade_id: u.id, sigla: u.sigla, nome: u.nome, tipo: u.tipo, descricao: u.descricao, cor: u.cor, icone: u.icone,
      subunidades: subunidades.map((s) => ({ id: s.id, sigla: s.sigla, nome: s.nome, unidade_mae_id: s.unidade_mae_id })),
      abas: (ABAS_LOGIN[u.tipo] ?? []).map((perfil) => ({
        perfil,
        rotulo: PERFIS[perfil].rotulo,
        descricao: PERFIS[perfil].descricao,
        pessoas: pessoas
          .filter((p) => p.perfil === perfil && idsDaEntrada.has(p.unidade_id))
          .map((p) => ({ id: p.id, nome: p.nome, numero_mecanografico: p.numero_mecanografico, cargo: p.cargo, unidade_sigla: p.unidade_sigla }))
      }))
    };
  };

  return {
    grupos: GRUPOS_LOGIN.map((g) => ({
      id: g.id,
      titulo: g.titulo,
      entradas: unidades.filter((u) => !u.unidade_mae_id && g.tipos.includes(u.tipo)).map(entrada)
    }))
  };
}

router.get('/login/estrutura', (req, res) => {
  res.json(estruturaDoLogin());
});

router.post('/auth/login', (req, res) => {
  // o IP entra no limite de tentativas (5 senhas erradas → 1 minuto de espera)
  res.json(entrar(req.body ?? {}, req.ip ?? ''));
});

router.get('/auth/eu', exigirSessao, (req, res) => {
  res.json({ utilizador: req.utilizador });
});

router.post('/auth/sair', exigirSessao, (req, res) => {
  terminarSessao(req.token);
  // a ligação em tempo real desta sessão deixa de receber notificações
  fecharLigacoes({ token: req.token });
  res.json({ ok: true });
});

router.post('/auth/senha', exigirSessao, (req, res) => {
  const { senha_atual, senha_nova } = req.body ?? {};
  alterarSenha(req.utilizador.id, req.token, senha_atual, senha_nova);
  // as outras sessões foram terminadas: fecham-se também as suas ligações em tempo real
  fecharLigacoes({ funcionarioId: req.utilizador.id, excetoToken: req.token });
  res.json({ ok: true });
});

export default router;
