// =====================================================================
// Ajudas para os testes automáticos (node:test).
// iniciarServidor() arranca o server.js num processo separado com uma porta
// livre, uma base de dados e uma pasta de uploads TEMPORÁRIAS (em os.tmpdir(),
// nunca dentro da pasta do projeto). O servidor cria sozinho os dados de
// demonstração porque a base de dados começa vazia.
// Os testes correm sempre com o relógio fixo AGORA_TESTES (ver abaixo), para
// darem o mesmo resultado em qualquer dia e a qualquer hora.
// Módulos: por omissão o servidor de teste tem TODAS as extensões ligadas (um
// CMM_MODULOS que venha de fora não conta); iniciarServidor({ modulos: 'nucleo' })
// escolhe outras (ver testes/modulos.test.js).
// =====================================================================
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ_SERVIDOR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------------
// Relógio dos testes. Os dados de demonstração dependem do dia e da hora
// (quem já entrou ao serviço, faltas, prazos...): num dia útil antes das
// 08:45 ainda ninguém tem a entrada registada e os testes do "no terreno"
// falhavam. Por isso o relógio do servidor arranca sempre no mesmo momento
// (CMM_AGORA, ver src/utils.js): uma quarta-feira às 10:30, depois da hora
// de entrada de todas as personas (e anda a partir daí).
// Fica definido NESTE processo, ao importar este ficheiro, e os servidores
// de teste herdam-no: assim o hoje(), o agora() e o horaAtual() que os
// testes chamam diretamente dão o mesmo dia e a mesma hora do servidor.
// Um CMM_AGORA que venha de fora (ex.: o do ensaio da demonstração) não
// conta. Um teste que precise de outro momento muda process.env.CMM_AGORA
// depois de importar este ficheiro e antes de iniciarServidor().
// ---------------------------------------------------------------------
export const AGORA_TESTES = '2026-10-14 10:30';
process.env.CMM_AGORA = AGORA_TESTES;

// Cria uma pasta temporária nova (ex.: C:\Users\...\AppData\Local\Temp\cmm-teste-AbC123).
export function pastaTemporaria(prefixo = 'cmm-teste-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefixo));
}

// Apaga uma pasta; no Windows os ficheiros podem ficar bloqueados uns instantes depois
// de o processo terminar, por isso tentamos algumas vezes.
export async function apagarPasta(pasta) {
  for (let tentativa = 0; tentativa < 20; tentativa++) {
    try {
      fs.rmSync(pasta, { recursive: true, force: true });
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 150));
    }
  }
}

// Pede ao sistema operativo uma porta TCP livre.
function portaLivre() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

let servidorAtual = null;

/**
 * Arranca um servidor isolado e devolve um objeto com:
 *   url, porta, pasta
 *   api(token, metodo, caminho, corpo) → { estado, corpo }
 *   login(numero, perfil, senha, dispositivo?) → { estado, corpo, token, utilizador }
 *   idPorNumero(numero) → id do funcionário (a partir de /api/login/estrutura)
 *   parar() → termina o processo e apaga a pasta temporária
 * opcoes.modulos: valor de CMM_MODULOS (ex.: 'nucleo', 'tempo_real,mapa'); sem ele, todas ligadas.
 * Se o servidor terminar durante o arranque, lança um erro com o código de saída e o que escreveu.
 */
export async function iniciarServidor({ modulos } = {}) {
  const porta = await portaLivre();
  const pasta = pastaTemporaria();
  const env = {
    ...process.env,                   // inclui CMM_AGORA: o relógio dos testes (ver acima)
    PORTA: String(porta),
    CMM_BD: path.join(pasta, 'teste.sqlite'),
    CMM_UPLOADS: path.join(pasta, 'uploads')
  };
  if (modulos === undefined) delete env.CMM_MODULOS;
  else env.CMM_MODULOS = String(modulos);
  const filho = spawn(process.execPath, ['server.js'], {
    cwd: RAIZ_SERVIDOR,
    env,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let saida = '';
  filho.stdout.on('data', (d) => { saida += d; });
  filho.stderr.on('data', (d) => { saida += d; });
  // 'close' chega depois de o processo terminar E de toda a saída ter sido lida
  const fechado = new Promise((resolve) => filho.once('close', resolve));

  const url = `http://127.0.0.1:${porta}`;

  // Espera (até 30 s) que o servidor responda.
  const limite = Date.now() + 30_000;
  for (;;) {
    if (filho.exitCode !== null) {
      await fechado;
      await apagarPasta(pasta);
      throw new Error(`O servidor terminou durante o arranque (código ${filho.exitCode}):\n${saida}`);
    }
    try {
      const r = await fetch(`${url}/api/constantes`);
      if (r.ok) break;
    } catch {
      // ainda não está a aceitar ligações
    }
    if (Date.now() > limite) {
      filho.kill();
      await fechado;
      await apagarPasta(pasta);
      throw new Error(`O servidor não respondeu em 30 s:\n${saida}`);
    }
    await new Promise((r) => setTimeout(r, 150));
  }

  let estrutura = null;
  const servidor = {
    url, porta, pasta,
    saida: () => saida,

    async api(token, metodo, caminho, corpo) {
      const cabecalhos = {};
      if (token) cabecalhos.Authorization = `Bearer ${token}`;
      if (corpo !== undefined) cabecalhos['Content-Type'] = 'application/json';
      const r = await fetch(`${url}${caminho}`, {
        method: metodo,
        headers: cabecalhos,
        body: corpo === undefined ? undefined : (typeof corpo === 'string' ? corpo : JSON.stringify(corpo))
      });
      const texto = await r.text();
      let dados;
      try { dados = JSON.parse(texto); } catch { dados = texto; }
      return { estado: r.status, corpo: dados };
    },

    async idPorNumero(numero) {
      estrutura ??= (await servidor.api(null, 'GET', '/api/login/estrutura')).corpo;
      for (const grupo of estrutura.grupos) {
        for (const entrada of grupo.entradas) {
          for (const aba of entrada.abas) {
            const pessoa = aba.pessoas.find((p) => p.numero_mecanografico === String(numero));
            if (pessoa) return pessoa.id;
          }
        }
      }
      throw new Error(`Pessoa ${numero} não encontrada na estrutura do login.`);
    },

    async login(numero, perfil, senha, dispositivo = 'pwa') {
      const id = await servidor.idPorNumero(numero);
      const r = await servidor.api(null, 'POST', '/api/auth/login', { funcionario_id: id, perfil, senha, dispositivo });
      return { ...r, token: r.corpo?.token, utilizador: r.corpo?.utilizador };
    },

    async parar() {
      if (filho.exitCode === null) {
        const fim = once(filho, 'exit');
        filho.kill();
        await fim;
      }
      await apagarPasta(pasta);
      if (servidorAtual === servidor) servidorAtual = null;
    }
  };
  servidorAtual = servidor;
  return servidor;
}

// Atalhos que usam o último servidor arrancado.
export const api = (...args) => servidorAtual.api(...args);
export const login = (...args) => servidorAtual.login(...args);
export const pararServidor = () => servidorAtual?.parar();
