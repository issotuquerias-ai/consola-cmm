// =====================================================================
// Autenticação: senhas com hash scrypt + sal, sessões com tokens aleatórios
// e o middleware exigirSessao que protege as rotas da API.
//  - A senha nunca é guardada: guardamos 'sal_hex:hash_hex'.
//  - O token só é conhecido pelo cliente; na BD fica apenas o seu SHA-256
//    (se alguém copiar a base de dados, os tokens não servem de nada).
//  - Proteção contra adivinhação: 5 senhas erradas → bloqueio de 60 s
//    (no login conta por endereço IP + conta, para que um terceiro não consiga
//    bloquear a conta de outra pessoa; na mudança de senha conta por conta).
// =====================================================================
import crypto from 'node:crypto';
import { umaLinha, executar } from '../bd/ligacao.js';
import { DURACAO_SESSAO_HORAS } from '../config.js';
import { agora, agoraDate, dataHoraDe, ErroHttp, exigirCampos, inteiro } from '../utils.js';
import { construirUtilizador } from './permissoes.js';

// ---------------------------------------------------------------------
// Senhas
// ---------------------------------------------------------------------

// Gera 'sal_hex:hash_hex' com crypto.scryptSync (sal aleatório de 16 bytes, hash de 64 bytes).
export function gerarHashSenha(senha) {
  const sal = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(senha), sal, 64);
  return `${sal.toString('hex')}:${hash.toString('hex')}`;
}

// O mesmo, mas sem bloquear o servidor: o scrypt corre noutra thread do Node.
// A semente usa-a para calcular as ~200 senhas de demonstração em paralelo
// (cada pessoa tem o seu próprio sal, mesmo quando a senha é igual).
export function gerarHashSenhaAsync(senha) {
  const sal = crypto.randomBytes(16);
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(senha), sal, 64, (erro, hash) => {
      if (erro) reject(erro);
      else resolve(`${sal.toString('hex')}:${hash.toString('hex')}`);
    });
  });
}

// Compara a senha com o hash guardado. timingSafeEqual demora sempre o mesmo
// tempo, para não dar pistas a quem tenta adivinhar.
export function verificarSenha(senha, guardado) {
  const [salHex, hashHex] = String(guardado ?? '').split(':');
  if (!salHex || !hashHex) return false;
  const esperado = Buffer.from(hashHex, 'hex');
  const calculado = crypto.scryptSync(String(senha), Buffer.from(salHex, 'hex'), esperado.length);
  return esperado.length === calculado.length && crypto.timingSafeEqual(esperado, calculado);
}

// ---------------------------------------------------------------------
// Sessões
// ---------------------------------------------------------------------

// SHA-256 do token (é isto que fica na tabela sessoes).
function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

// Cria uma sessão e devolve o token (64 caracteres hexadecimais aleatórios).
export function criarSessao(funcionarioId, dispositivo = 'pwa') {
  const token = crypto.randomBytes(32).toString('hex');
  const expira = new Date(agoraDate().getTime() + DURACAO_SESSAO_HORAS * 3600 * 1000);
  executar(
    'INSERT INTO sessoes (token_hash, funcionario_id, dispositivo, criada_em, expira_em) VALUES (?, ?, ?, ?, ?)',
    hashToken(token), funcionarioId, dispositivo === 'movel' ? 'movel' : 'pwa', agora(), dataHoraDe(expira)
  );
  return token;
}

// Termina a sessão (logout).
export function terminarSessao(token) {
  executar('DELETE FROM sessoes WHERE token_hash = ?', hashToken(token));
}

// Apaga as sessões expiradas (no máximo uma vez por minuto, para não escrever a cada pedido).
let ultimaLimpeza = 0;
function limparSessoesExpiradas() {
  if (Date.now() - ultimaLimpeza < 60_000) return;
  ultimaLimpeza = Date.now();
  executar('DELETE FROM sessoes WHERE expira_em <= ?', agora());
}

// Devolve o objeto utilizador dono do token, ou null se o token for inválido/expirado.
export function utilizadorDoToken(token) {
  if (!token || typeof token !== 'string') return null;
  limparSessoesExpiradas();
  const funcionario = umaLinha(
    `SELECT f.* FROM sessoes s JOIN funcionarios f ON f.id = s.funcionario_id
     WHERE s.token_hash = ? AND s.expira_em > ? AND f.ativo = 1`,
    hashToken(token), agora()
  );
  return funcionario ? construirUtilizador(funcionario) : null;
}

// Lê o token do cabeçalho 'Authorization: Bearer <token>'.
export function tokenDoPedido(req) {
  const m = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') ?? '');
  return m ? m[1] : null;
}

// Middleware: só deixa passar pedidos com sessão válida; guarda o utilizador em req.utilizador.
// (Se o pedido já foi validado antes — ex.: na rota das fotografias —, não repete a consulta.)
export function exigirSessao(req, res, next) {
  if (req.utilizador && req.token) return next();
  const token = tokenDoPedido(req);
  const utilizador = utilizadorDoToken(token);
  if (!utilizador) {
    return res.status(401).json({ erro: 'Sessão inválida ou expirada.' });
  }
  req.utilizador = utilizador;
  req.token = token;
  next();
}

// ---------------------------------------------------------------------
// Limite de tentativas (em memória). A chave é um texto:
//   login  → 'login:<ip>:<id>'  (um terceiro noutro computador não bloqueia a conta)
//   senha  → 'senha:<id>'       (mudança de senha: só com sessão iniciada)
// ---------------------------------------------------------------------
const MAX_TENTATIVAS = 5;
const BLOQUEIO_MS = 60_000;
const ESQUECER_FALHAS_MS = 15 * 60_000;   // falhas antigas deixam de contar
const tentativas = new Map(); // chave → { falhas, bloqueadoAte, ultima }

function verificarBloqueio(chave) {
  const registo = tentativas.get(chave);
  if (registo && registo.bloqueadoAte > Date.now()) {
    throw new ErroHttp(429, 'Demasiadas tentativas. Aguarde um minuto.');
  }
}

function registarFalha(chave) {
  const agoraMs = Date.now();
  let registo = tentativas.get(chave);
  if (!registo || agoraMs - registo.ultima > ESQUECER_FALHAS_MS) registo = { falhas: 0, bloqueadoAte: 0, ultima: agoraMs };
  registo.falhas += 1;
  registo.ultima = agoraMs;
  if (registo.falhas >= MAX_TENTATIVAS) {
    registo.falhas = 0;
    registo.bloqueadoAte = agoraMs + BLOQUEIO_MS;
  }
  tentativas.set(chave, registo);
  // Limpeza: o mapa não cresce sem limite (entradas antigas e já desbloqueadas).
  if (tentativas.size > 5000) {
    for (const [k, r] of tentativas) {
      if (r.bloqueadoAte < agoraMs && agoraMs - r.ultima > ESQUECER_FALHAS_MS) tentativas.delete(k);
    }
  }
}

// ---------------------------------------------------------------------
// Operações usadas pelas rotas /api/auth/*
// ---------------------------------------------------------------------

// Mensagens dos campos obrigatórios do login (em vez de «O campo funcionario_id...»).
const CAMPOS_LOGIN = {
  funcionario_id: 'Selecione o seu nome.',
  perfil: 'Selecione o seu perfil.',
  senha: 'Indique a senha.'
};

// Login: { funcionario_id, perfil, senha, dispositivo } → { token, utilizador }.
// ip: endereço de quem pede (para o limite de tentativas).
export function entrar(dados, ip = '') {
  exigirCampos(dados, ['funcionario_id', 'perfil', 'senha'], CAMPOS_LOGIN);
  const id = inteiro(dados.funcionario_id);
  const funcionario = id === null ? null : umaLinha('SELECT * FROM funcionarios WHERE id = ? AND ativo = 1', id);
  if (!funcionario) throw new ErroHttp(404, 'Trabalhador não encontrado.');

  const chave = `login:${ip}:${funcionario.id}`;
  verificarBloqueio(chave);
  if (funcionario.perfil !== dados.perfil) {
    throw new ErroHttp(403, 'O perfil selecionado não corresponde a este trabalhador.');
  }
  if (!verificarSenha(dados.senha, funcionario.senha_hash)) {
    registarFalha(chave);
    throw new ErroHttp(401, 'Senha incorreta.');
  }
  tentativas.delete(chave);
  const token = criarSessao(funcionario.id, dados.dispositivo);
  return { token, utilizador: construirUtilizador(funcionario) };
}

// Mudança de senha: confirma a atual, grava a nova e termina as outras sessões.
// Também tem limite de tentativas (5 senhas atuais erradas → 1 minuto de espera).
export function alterarSenha(funcionarioId, tokenAtual, senhaAtual, senhaNova) {
  if (!senhaAtual || !senhaNova) throw new ErroHttp(400, 'Indique a senha atual e a nova senha.');
  if (String(senhaNova).length < 6) throw new ErroHttp(400, 'A nova senha deve ter pelo menos 6 caracteres.');
  const chave = `senha:${funcionarioId}`;
  verificarBloqueio(chave);
  const funcionario = umaLinha('SELECT id, senha_hash FROM funcionarios WHERE id = ?', funcionarioId);
  // 400 (e não 401) para o cliente não pensar que a sessão expirou.
  if (!funcionario || !verificarSenha(senhaAtual, funcionario.senha_hash)) {
    registarFalha(chave);
    throw new ErroHttp(400, 'A senha atual está incorreta.');
  }
  tentativas.delete(chave);
  executar('UPDATE funcionarios SET senha_hash = ? WHERE id = ?', gerarHashSenha(senhaNova), funcionarioId);
  executar('DELETE FROM sessoes WHERE funcionario_id = ? AND token_hash <> ?', funcionarioId, hashToken(tokenAtual));
}
