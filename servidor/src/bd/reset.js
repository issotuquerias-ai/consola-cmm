// =====================================================================
// "npm run reset": apaga a base de dados e as fotografias enviadas e volta
// a criar tudo com os dados de demonstração. Útil antes de uma apresentação.
// (Pare o servidor antes: no Windows os ficheiros abertos não podem ser apagados.)
// =====================================================================
import fs from 'node:fs';
import path from 'node:path';
import { CAMINHO_BD, PASTA_UPLOADS } from '../config.js';

// 1. Apagar a base de dados (o ficheiro principal e os ficheiros do modo WAL).
try {
  for (const ficheiro of [CAMINHO_BD, `${CAMINHO_BD}-wal`, `${CAMINHO_BD}-shm`]) {
    fs.rmSync(ficheiro, { force: true });
  }
} catch (erro) {
  console.error('Não foi possível apagar a base de dados. O servidor ainda está a correr? Pare-o e tente de novo.');
  console.error(erro.message);
  process.exit(1);
}

// 2. Apagar as fotografias enviadas (mantém o ficheiro .gitkeep).
if (fs.existsSync(PASTA_UPLOADS)) {
  for (const nome of fs.readdirSync(PASTA_UPLOADS)) {
    if (nome === '.gitkeep') continue;
    fs.rmSync(path.join(PASTA_UPLOADS, nome), { recursive: true, force: true });
  }
}

// 3. Criar de novo. Os módulos da BD são importados só agora, porque abrir a
//    ligação cria logo o ficheiro (que acabámos de apagar).
const { aplicarEsquema } = await import('./ligacao.js');
const { semear } = await import('./semente.js');
aplicarEsquema();
await semear();   // calcula as senhas (alguns segundos) e grava os dados de demonstração
console.log(`Base de dados reposta: ${CAMINHO_BD}`);
