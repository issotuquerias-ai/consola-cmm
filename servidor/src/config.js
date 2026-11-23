// =====================================================================
// Configuração do servidor: porta, caminhos das pastas, opções gerais e os
// módulos (extensões) ligados neste servidor.
// Os valores podem ser alterados por variáveis de ambiente — isso permite
// que os testes automáticos arranquem servidores isolados em paralelo:
//   PORTA=3105 CMM_BD=<pasta>/t5.sqlite CMM_UPLOADS=<pasta>/up5 node server.js
// CMM_AGORA (opcional) fixa a data/hora de arranque do relógio do servidor, por
// exemplo para ensaiar a demonstração num dia útil: CMM_AGORA="2026-10-14 10:30"
// (ver utils.agoraDate; os testes da simulação da assiduidade usam-na).
// CMM_MODULOS (opcional) escolhe as extensões ligadas: CMM_MODULOS=nucleo (só o
// núcleo) ou CMM_MODULOS=tempo_real,mapa (ver MODULOS, no fim deste ficheiro).
// =====================================================================
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXTENSOES } from './constantes.js';

// Porta HTTP (a mesma serve a API, a consola PWA e o WebSocket).
export const PORTA = Number(process.env.PORTA) || 3000;

// Pasta "servidor/" (calculada a partir da localização deste ficheiro: servidor/src/config.js).
export const RAIZ_SERVIDOR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Ficheiro da base de dados SQLite.
export const CAMINHO_BD = process.env.CMM_BD
  ? path.resolve(process.env.CMM_BD)
  : path.join(RAIZ_SERVIDOR, 'dados', 'cmm.sqlite');

// Pasta onde ficam as fotografias enviadas (servida em /uploads).
export const PASTA_UPLOADS = process.env.CMM_UPLOADS
  ? path.resolve(process.env.CMM_UPLOADS)
  : path.join(RAIZ_SERVIDOR, 'uploads');

// Ficheiros estáticos da consola PWA (pasta irmã de servidor/).
export const PASTA_PWA = path.resolve(RAIZ_SERVIDOR, '..', 'consola-pwa');

// Uma sessão (token) é válida durante 12 horas.
export const DURACAO_SESSAO_HORAS = 12;

// Modo de demonstração: gera automaticamente a assiduidade do dia
// para que a lista da chefia pareça sempre realista (ver bd/simulacao-dia.js).
export const MODO_DEMO = true;

// ---------------------------------------------------------------------
// Módulos. O núcleo (registar a ocorrência, encaminhar, atribuir a equipa, atualizar
// o estado e consultar na consola e na app) está SEMPRE ligado. As extensões E1 a E6
// (nomes e rótulos em constantes.js → EXTENSOES) escolhem-se com CMM_MODULOS:
//   sem CMM_MODULOS, ou "todos"   → todas as extensões ligadas
//   "nucleo"                      → só o núcleo (todas as extensões desligadas)
//   "tempo_real,mapa"             → só as extensões da lista (separadas por vírgulas)
// Um nome desconhecido impede o arranque, com uma mensagem que lista os nomes válidos.
// Uma extensão desligada não apaga dados: as rotas respondem 404 (servicos/permissoes.js →
// exigirModulo), as permissões dela ficam a false e GET /api/constantes diz quais estão ligadas.
// ---------------------------------------------------------------------

// Nomes válidos das extensões, pela ordem E1…E6.
export const NOMES_MODULOS = Object.keys(EXTENSOES);

/**
 * Lê o valor de CMM_MODULOS. Palavras aceites (sem distinguir maiúsculas): os nomes das
 * extensões, "todos" (liga todas) e "nucleo"/"núcleo" (não liga nenhuma).
 * @param {string|undefined} valor
 * @returns {{ modulos: Object<string, boolean>, desconhecidos: string[] }}
 */
export function lerModulos(valor) {
  const palavras = String(valor ?? '').split(',')
    .map((p) => p.trim().toLowerCase().replace('núcleo', 'nucleo'))
    .filter(Boolean);
  const ligados = new Set(palavras.length ? [] : NOMES_MODULOS);      // sem valor → todas
  const desconhecidos = [];
  for (const p of palavras) {
    if (p === 'todos') NOMES_MODULOS.forEach((n) => ligados.add(n));
    else if (NOMES_MODULOS.includes(p)) ligados.add(p);
    else if (p !== 'nucleo') desconhecidos.push(p);
  }
  return { modulos: Object.fromEntries(NOMES_MODULOS.map((n) => [n, ligados.has(n)])), desconhecidos };
}

const leitura = lerModulos(process.env.CMM_MODULOS);
if (leitura.desconhecidos.length) {
  // Recusa arrancar já aqui: o server.js lê este ficheiro antes de abrir a base de dados.
  const lista = leitura.desconhecidos.map((n) => `«${n}»`).join(', ');
  console.error(
    `CMM_MODULOS: ${leitura.desconhecidos.length === 1 ? 'módulo desconhecido' : 'módulos desconhecidos'} ${lista}.\n` +
    `Nomes válidos: ${NOMES_MODULOS.join(', ')}\n` +
    '(ou «todos» para ligar todas as extensões e «nucleo» para as desligar todas).\n' +
    'Exemplo (PowerShell): $env:CMM_MODULOS = "tempo_real,mapa"; npm start'
  );
  process.exit(1);
}

/** Extensões ligadas neste servidor: { tempo_real: true, fotografias: false, ... }. */
export const MODULOS = Object.freeze(leitura.modulos);

/** Todas as extensões ligadas (a semente usa-o: os dados de demonstração são sempre os mesmos). */
export const TODOS_OS_MODULOS = Object.freeze(lerModulos('todos').modulos);
