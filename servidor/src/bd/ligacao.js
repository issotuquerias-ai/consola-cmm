// =====================================================================
// Ligação à base de dados SQLite (módulo nativo node:sqlite, sem dependências).
// Exporta a ligação "db" e pequenas funções de ajuda que usam SEMPRE
// instruções preparadas com parâmetros "?" — os valores vindos do utilizador
// nunca são colados ao texto SQL (proteção contra injeção de SQL).
// aplicarEsquema() cria as tabelas (schema.sql) e acrescenta às bases de dados
// antigas as colunas que vieram depois (migrarEsquema), sem "npm run reset".
// =====================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { CAMINHO_BD } from '../config.js';
import { unidades as UNIDADES_DOS_DADOS } from './dados/unidades.js';

// Cria a pasta da base de dados (ex.: servidor/dados/) se ainda não existir.
fs.mkdirSync(path.dirname(CAMINHO_BD), { recursive: true });

export const db = new DatabaseSync(CAMINHO_BD);

const CAMINHO_ESQUEMA = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.sql');

// Cache de instruções preparadas: preparar o mesmo SQL uma só vez é mais rápido.
const cacheInstrucoes = new Map();

function preparar(sql) {
  let instrucao = cacheInstrucoes.get(sql);
  if (!instrucao) {
    instrucao = db.prepare(sql);
    cacheInstrucoes.set(sql, instrucao);
  }
  return instrucao;
}

// O SQLite não conhece undefined nem booleanos: convertemos para null e 0/1.
function normalizar(params) {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p;
  });
}

// Configura a ligação e cria as tabelas (o schema usa CREATE ... IF NOT EXISTS,
// por isso pode ser executado em todos os arranques sem apagar dados). Depois
// aplica as migrações que faltarem às bases de dados criadas por versões anteriores.
export function aplicarEsquema() {
  db.exec('PRAGMA journal_mode = WAL');     // leituras e escritas em simultâneo
  db.exec('PRAGMA foreign_keys = ON');      // respeitar as chaves estrangeiras
  db.exec('PRAGMA busy_timeout = 5000');    // esperar até 5 s se a BD estiver ocupada
  db.exec(fs.readFileSync(CAMINHO_ESQUEMA, 'utf8'));
  migrarEsquema();
}

// true se a tabela já tiver a coluna (pragma_table_info devolve uma linha por coluna).
function colunaExiste(tabela, coluna) {
  return umaLinha('SELECT 1 FROM pragma_table_info(?) WHERE name = ?', tabela, coluna) !== null;
}

/**
 * Migrações: colunas acrescentadas DEPOIS de já haver bases de dados criadas (o CREATE TABLE
 * IF NOT EXISTS do schema.sql não mexe numa tabela que já existe). Cada passo confirma
 * primeiro se já foi feito, por isso corre em todos os arranques sem estragar nada; numa
 * base de dados nova não faz nada, porque o schema.sql já criou a coluna.
 *   1. unidades.ver_mapa («Mapa do concelho»): cria a coluna e marca as unidades que
 *      trabalham sobretudo na rua — as mesmas de dados/unidades.js, usadas pela semente.
 */
export function migrarEsquema() {
  if (!colunaExiste('unidades', 'ver_mapa')) {
    const siglas = UNIDADES_DOS_DADOS.filter((u) => u.ver_mapa).map((u) => u.sigla);
    transacao(() => {
      // Sem comentários "--" neste texto: o SQLite copia a definição da coluna para o esquema guardado.
      db.exec('ALTER TABLE unidades ADD COLUMN ver_mapa INTEGER NOT NULL DEFAULT 0');
      if (siglas.length) {
        executar(`UPDATE unidades SET ver_mapa = 1 WHERE sigla IN (${marcadores(siglas.length)})`, ...siglas);
      }
    });
  }
}

// true se a base de dados ainda não tiver dados (nenhuma unidade orgânica).
export function baseDadosVazia() {
  return umaLinha('SELECT id FROM unidades LIMIT 1') === null;
}

// Primeira linha do resultado, ou null.
export function umaLinha(sql, ...params) {
  return preparar(sql).get(...normalizar(params)) ?? null;
}

// Todas as linhas do resultado (array, possivelmente vazio).
export function todasLinhas(sql, ...params) {
  return preparar(sql).all(...normalizar(params));
}

// INSERT/UPDATE/DELETE → { changes, lastInsertRowid } (como números normais).
export function executar(sql, ...params) {
  const r = preparar(sql).run(...normalizar(params));
  return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
}

// Executa fn() numa transação: ou fica tudo gravado (COMMIT) ou nada (ROLLBACK).
// Se já estivermos dentro de uma transação (ex.: a semente chama os serviços),
// a função corre dentro da transação exterior.
export function transacao(fn) {
  if (db.isTransaction) return fn();
  db.exec('BEGIN');
  try {
    const resultado = fn();
    db.exec('COMMIT');
    return resultado;
  } catch (erro) {
    db.exec('ROLLBACK');
    throw erro;
  }
}

// Gera a lista de marcadores para um IN (...): marcadores(3) → '?, ?, ?'.
// Só os marcadores são gerados; os valores seguem sempre como parâmetros.
export function marcadores(n) {
  return Array.from({ length: Math.max(n, 1) }, () => '?').join(', ');
}
