// =====================================================================
// Consola CMM — ponto de entrada do servidor.
// Um único servidor HTTP (porta 3000) serve:
//   • a API REST em /api (JSON) usada pela consola PWA e pela app móvel;
//   • as fotografias em /uploads;
//   • os ficheiros da consola PWA (pasta ../consola-pwa) em /;
//   • o WebSocket de tempo real em /ws.
// No arranque cria as tabelas (e acrescenta às bases de dados antigas as colunas
// novas — ver bd/ligacao.js → migrarEsquema), preenche os dados de demonstração se
// a base de dados estiver vazia e gera a assiduidade do dia (MODO_DEMO).
// Módulos: o núcleo está sempre ligado; as extensões E1–E6 escolhem-se com CMM_MODULOS
// (ver src/config.js). As rotas de uma extensão desligada respondem 404 (exigirModulo)
// e, sem o tempo real, o WebSocket é recusado. O arranque mostra os módulos ativos.
// Segurança: cabeçalhos HTTP (CSP, nosniff, referrer), limite de 100 KB nos
// pedidos JSON (12 MB só no envio de fotografias, depois de validar a sessão).
// =====================================================================
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import express from 'express';

import { PORTA, PASTA_UPLOADS, PASTA_PWA, MODO_DEMO, CAMINHO_BD, MODULOS, NOMES_MODULOS } from './src/config.js';
import { EXTENSOES } from './src/constantes.js';
import { ErroHttp } from './src/utils.js';
import { aplicarEsquema, baseDadosVazia } from './src/bd/ligacao.js';
import { semear, avisoSementeAntiga } from './src/bd/semente.js';
import { garantirAssiduidadeDoDia, manterAssiduidadeAtualizada } from './src/bd/simulacao-dia.js';
import { exigirSessao } from './src/servicos/autenticacao.js';
import { exigirPermissao, exigirModulo, MENSAGEM_MODULO_DESLIGADO } from './src/servicos/permissoes.js';
import { iniciarTempoReal, recusarTempoReal } from './src/servicos/tempo-real.js';

import rotasConstantes from './src/rotas/constantes.js';
import rotasAuth from './src/rotas/auth.js';
import rotasUnidades from './src/rotas/unidades.js';
import rotasAssiduidade from './src/rotas/assiduidade.js';
import rotasOcorrencias from './src/rotas/ocorrencias.js';
import rotasObras from './src/rotas/obras.js';
import rotasProtecaoCivil from './src/rotas/protecao-civil.js';
import rotasNotificacoes from './src/rotas/notificacoes.js';
import rotasPainel from './src/rotas/painel.js';
import rotasMapa from './src/rotas/mapa.js';

// ---------------------------------------------------------------------
// Base de dados
// ---------------------------------------------------------------------
aplicarEsquema();
if (baseDadosVazia()) await semear();     // escreve "A preparar a base de dados de demonstração…"
// Assiduidade simulada: preenche os dias em que o servidor esteve desligado e gera a de hoje.
if (MODO_DEMO) garantirAssiduidadeDoDia();
const avisoDados = avisoSementeAntiga();

// ---------------------------------------------------------------------
// Aplicação Express
// ---------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');

// Cabeçalhos de segurança em todas as respostas:
//  - X-Content-Type-Options: o browser não "adivinha" o tipo dos ficheiros;
//  - Referrer-Policy: para fora só se envia a origem (os mosaicos do OpenStreetMap
//    exigem um Referer; "no-referrer" fá-los recusar o pedido);
//  - Content-Security-Policy da consola: só scripts deste servidor (nada de scripts
//    inline nem de outros sites), imagens do servidor, data:/blob: (ícones, pré-visualização
//    das fotografias) e mosaicos do OpenStreetMap; estilos inline (atributos style);
//    ligações (fetch e WebSocket) só a este servidor; a consola não pode ser aberta dentro
//    de uma moldura de outro site.
const CSP_CONSOLA = [
  "default-src 'self'",
  "script-src 'self'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self' ws: wss:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (!req.path.startsWith('/api/') && !req.path.startsWith('/uploads/')) {
    res.set('Content-Security-Policy', CSP_CONSOLA);
    res.set('X-Frame-Options', 'DENY');
  }
  next();
});

// CORS para a API: a app Expo (e o "expo start --web") estão noutra origem.
app.use('/api', (req, res, next) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// JSON: 100 KB chegam para todos os pedidos, exceto o envio de fotografias (base64, até 8 MB
// por foto) — esse limite maior só se aplica a essa rota e DEPOIS de confirmar a sessão,
// para ninguém conseguir obrigar o servidor a ler 12 MB sem estar autenticado.
// (Com as fotografias desligadas, a rota responde 404 sem ler o corpo.)
app.post('/api/ocorrencias/:id/anexos', exigirModulo('fotografias'), exigirSessao, express.json({ limit: '12mb' }));
app.use(express.json({ limit: '100kb' }));

// Modo de demonstração: a assiduidade do dia vai sendo gerada (e é refeita quando muda o dia).
if (MODO_DEMO) app.use('/api', manterAssiduidadeAtualizada);

// O núcleo está sempre ligado; as rotas das extensões passam primeiro por exigirModulo
// (404 «Este módulo está desligado neste servidor.» quando a extensão está desligada).
app.use('/api', rotasConstantes);                         // GET /api/constantes (público)
app.use('/api', rotasAuth);                               // /api/login/estrutura (público) e /api/auth/*
app.use('/api/unidades', exigirSessao, rotasUnidades);
app.use('/api/assiduidade', exigirModulo('assiduidade'), exigirSessao, rotasAssiduidade);
app.use('/api/ocorrencias', exigirSessao, rotasOcorrencias);
app.use('/api/obras', exigirModulo('obras'), exigirSessao, rotasObras);
app.use('/api/pc', exigirModulo('protecao_civil'), exigirSessao, rotasProtecaoCivil);
app.use('/api/notificacoes', exigirSessao, rotasNotificacoes);
app.use('/api/painel', exigirSessao, rotasPainel);
app.use('/api/mapa', exigirModulo('mapa'), exigirSessao, exigirPermissao('ver_mapa'), rotasMapa); // «Mapa do concelho» (404 / 401 / 403)
app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));

// Fotografias (nomes aleatórios, impossíveis de adivinhar). São servidas como imagens
// "inertes": nosniff e uma CSP que não deixa correr nada, mesmo que alguém abra o ficheiro.
// Com a extensão das fotografias desligada, /uploads responde 404 (as fotografias não são mostradas).
if (MODULOS.fotografias) {
  app.use('/uploads', express.static(PASTA_UPLOADS, {
    index: false,
    dotfiles: 'ignore',
    setHeaders: (res) => {
      res.set('X-Content-Type-Options', 'nosniff');
      res.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
    }
  }));
} else {
  app.use('/uploads', (req, res) => res.status(404).json({ erro: MENSAGEM_MODULO_DESLIGADO }));
}

// Consola PWA. Se a pasta ainda não existir, o express.static limita-se a passar à frente.
app.use(express.static(PASTA_PWA));
app.use((req, res) => {
  if (!fs.existsSync(PASTA_PWA) && req.method === 'GET' && req.path === '/') {
    return res.type('text').send('Servidor da Consola CMM ativo. A consola (pasta consola-pwa) ainda não foi instalada.');
  }
  res.status(404).type('text').send('Página não encontrada.');
});

// Tratamento de erros: ErroHttp → código e mensagem; JSON inválido → 400; o resto → 500.
// (No Express 5 os erros lançados em funções async também chegam aqui.)
app.use((erro, req, res, next) => {
  if (res.headersSent) return next(erro);
  if (erro instanceof ErroHttp) return res.status(erro.estado).json({ erro: erro.message });
  if (erro.type === 'entity.parse.failed') return res.status(400).json({ erro: 'Pedido inválido (JSON mal formado).' });
  if (erro.type === 'entity.too.large') return res.status(413).json({ erro: 'O pedido é demasiado grande.' });
  console.error(erro);
  res.status(500).json({ erro: 'Erro interno do servidor.' });
});

// ---------------------------------------------------------------------
// Servidor HTTP + WebSocket
// ---------------------------------------------------------------------

// true para endereços de redes privadas (192.168.x.x, 10.x.x.x, 172.16–31.x.x).
function ehRedePrivada(ip) {
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

// Endereços IPv4 deste computador (sem o localhost nem endereços automáticos 169.254.x.x),
// com as redes privadas primeiro — é por elas que o telemóvel chega ao servidor.
function enderecosDaRede() {
  const enderecos = Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
    .map((i) => i.address);
  return [...enderecos.filter(ehRedePrivada), ...enderecos.filter((ip) => !ehRedePrivada(ip))];
}

// Texto dos módulos para a mensagem de arranque: 'núcleo, tempo_real (E1), mapa (E3)'.
function listaDeModulos(ligados) {
  const nomes = NOMES_MODULOS.filter((n) => MODULOS[n] === ligados).map((n) => `${n} (${EXTENSOES[n].codigo})`);
  return ligados ? ['núcleo', ...nomes].join(', ') : nomes.join(', ');
}

const servidor = http.createServer(app);
// Tempo real (E1): ligado → WebSocket em /ws; desligado → os pedidos de ligação recebem 404.
if (MODULOS.tempo_real) iniciarTempoReal(servidor);
else recusarTempoReal(servidor);

servidor.on('error', (erro) => {
  if (erro.code === 'EADDRINUSE') {
    console.error(`A porta ${PORTA} já está a ser usada. Feche o outro servidor ou use outra porta (PORTA=3001 npm start).`);
  } else {
    console.error('Erro no servidor:', erro);
  }
  process.exit(1);
});

servidor.listen(PORTA, '0.0.0.0', () => {
  console.log('Consola CMM a correr:');
  console.log(`  • Neste computador:   http://localhost:${PORTA}`);
  for (const ip of enderecosDaRede()) {
    const nota = ehRedePrivada(ip) ? '' : '   (outra rede)';
    console.log(`  • Na rede (telemóvel): http://${ip}:${PORTA}${nota}`);
  }
  console.log(`  Base de dados: ${CAMINHO_BD}`);
  console.log(`  Módulos ativos: ${listaDeModulos(true)}`);
  const desligados = listaDeModulos(false);
  if (desligados) console.log(`  Extensões desligadas (CMM_MODULOS): ${desligados}`);
  if (avisoDados) console.log(`  Aviso: ${avisoDados}`);
  if (!fs.existsSync(PASTA_PWA)) console.log('  (A pasta consola-pwa ainda não existe: só a API está disponível.)');
});
