// =====================================================================
// Testes dos módulos (extensões E1–E6 ligadas/desligadas com CMM_MODULOS).
// Cada bloco arranca o seu próprio servidor (ajuda.js → iniciarServidor({ modulos })):
//   • sem CMM_MODULOS → todas as extensões ligadas;
//   • "nucleo"        → constantes, permissões e rotas das extensões desligadas,
//                       o fluxo completo do núcleo continua a funcionar e o WebSocket é recusado;
//   • "tempo_real,mapa" → só essas duas extensões;
//   • um nome desconhecido → o servidor recusa arrancar e lista os nomes válidos.
// Correr com: npm test
// =====================================================================
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { iniciarServidor } from './ajuda.js';
import { hoje, somarDias } from '../src/utils.js';

const EXTENSOES = ['tempo_real', 'fotografias', 'mapa', 'obras', 'assiduidade', 'protecao_civil'];
const MENSAGEM = 'Este módulo está desligado neste servidor.';
const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

// Personas usadas (número, perfil/aba, senha de demonstração).
const CONTAS = [
  ['1101', 'trabalhador', 'trab123'],        // Gabinete do Munícipe — regista e encaminha
  ['5001', 'direcao_smas', 'chefe123'],      // chefe da DTRAS (SMAS) — envia a equipa
  ['5011', 'trabalhador', 'trab123'],        // canalizadora (SMCRADARU) — equipa no terreno
  ['7000', 'chefe_divisao', 'chefe123'],     // chefe da DPTU (obras, mapa, equipa)
  ['9000', 'presidente', 'presidente123'],   // Presidente (Proteção Civil e visão global)
  ['9003', 'tecnico_pc', 'trab123']          // técnica do SMPC
];

// Arranca o servidor e entra com todas as personas → { s, tokens, ids, utilizadores, unidades }.
async function prepararServidor(modulos) {
  const s = await iniciarServidor({ modulos });
  const tokens = {};
  const ids = {};
  const utilizadores = {};
  for (const [numero, perfil, senha] of CONTAS) {
    const r = await s.login(numero, perfil, senha);
    assert.equal(r.estado, 200, `login de ${numero}: ${JSON.stringify(r.corpo)}`);
    tokens[numero] = r.token;
    ids[numero] = r.utilizador.id;
    utilizadores[numero] = r.utilizador;
  }
  const { corpo } = await s.api(tokens['1101'], 'GET', '/api/unidades');
  const unidades = Object.fromEntries(corpo.unidades.map((u) => [u.sigla, u.id]));
  return { s, tokens, ids, utilizadores, unidades };
}

// Abre um WebSocket e espera pelo "ola" ou pelo fecho → { ola, codigo }.
function tentarWebSocket(porta, token) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${porta}/ws?token=${token}`);
    const temporizador = setTimeout(() => { ws.close(); resolve({ ola: false, codigo: null }); }, 5000);
    ws.onmessage = (e) => {
      if (JSON.parse(e.data).tipo === 'ola') { clearTimeout(temporizador); ws.close(); resolve({ ola: true, codigo: null }); }
    };
    ws.onclose = (e) => { clearTimeout(temporizador); resolve({ ola: false, codigo: e.code }); };
  });
}

// Pedido HTTP de "upgrade" para WebSocket feito à mão → { estado, corpo } (101 se fosse aceite).
function pedidoUpgrade(porta, token) {
  return new Promise((resolve, reject) => {
    const pedido = http.request({
      host: '127.0.0.1', port: porta, path: `/ws?token=${token}`,
      headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==' }
    });
    pedido.on('upgrade', (res, socket) => { socket.destroy(); resolve({ estado: 101, corpo: null }); });
    pedido.on('response', (res) => {
      let corpo = '';
      res.on('data', (d) => { corpo += d; });
      res.on('end', () => resolve({ estado: res.statusCode, corpo: JSON.parse(corpo) }));
    });
    pedido.on('error', reject);
    pedido.end();
  });
}

// ---------------------------------------------------------------------
// Sem CMM_MODULOS: todas as extensões ligadas
// ---------------------------------------------------------------------
describe('sem CMM_MODULOS (todas as extensões ligadas)', () => {
  let c;
  before(async () => { c = await prepararServidor(undefined); });
  after(async () => { await c?.s.parar(); });

  test('GET /api/constantes: modulos todos a true e as extensões E1–E6 com rótulos', async () => {
    const { estado, corpo } = await c.s.api(null, 'GET', '/api/constantes');
    assert.equal(estado, 200);
    assert.deepEqual(corpo.modulos, Object.fromEntries(EXTENSOES.map((n) => [n, true])));
    assert.deepEqual(Object.keys(corpo.extensoes), EXTENSOES);
    assert.deepEqual(Object.values(corpo.extensoes).map((e) => e.codigo), ['E1', 'E2', 'E3', 'E4', 'E5', 'E6']);
    assert.equal(corpo.extensoes.protecao_civil.rotulo, 'Proteção Civil');
  });

  test('permissões completas e WebSocket aceite', async () => {
    const p = c.utilizadores['7000'].permissoes;
    assert.equal(p.ver_obras, true);
    assert.equal(p.ver_mapa, true);
    assert.equal(p.assiduidade, true);
    assert.equal(c.utilizadores['9000'].permissoes.protecao_civil, true);
    assert.equal(c.utilizadores['9003'].permissoes.mapa_concelho, true);
    assert.equal((await c.s.api(c.tokens['7000'], 'GET', '/api/obras')).estado, 200);
    assert.equal((await c.s.api(c.tokens['9003'], 'GET', '/api/pc/estado')).estado, 200);
    assert.equal((await tentarWebSocket(c.s.porta, c.tokens['5011'])).ola, true);
  });
});

// ---------------------------------------------------------------------
// CMM_MODULOS=nucleo
// ---------------------------------------------------------------------
describe('CMM_MODULOS=nucleo (só o núcleo)', () => {
  let c;
  before(async () => { c = await prepararServidor('nucleo'); });
  after(async () => { await c?.s.parar(); });

  const get = (numero, caminho) => c.s.api(c.tokens[numero], 'GET', caminho);
  const post = (numero, caminho, corpo = {}) => c.s.api(c.tokens[numero], 'POST', caminho, corpo);
  async function acao(numero, id, caminho, corpo) {
    const r = await post(numero, `/api/ocorrencias/${id}/${caminho}`, corpo);
    assert.equal(r.estado, 200, `${caminho} por ${numero}: ${JSON.stringify(r.corpo)}`);
    return r.corpo;
  }

  test('GET /api/constantes: todos os módulos a false (antes do login)', async () => {
    const { corpo } = await c.s.api(null, 'GET', '/api/constantes');
    assert.deepEqual(corpo.modulos, Object.fromEntries(EXTENSOES.map((n) => [n, false])));
    assert.ok(corpo.extensoes.obras, 'os rótulos das extensões continuam a vir');
  });

  test('permissões das extensões a false (o núcleo fica igual)', async () => {
    const chefe = c.utilizadores['7000'].permissoes;
    for (const flag of ['ver_obras', 'gerir_obras', 'ver_mapa', 'mapa_concelho', 'assiduidade', 'protecao_civil']) {
      assert.equal(chefe[flag], false, flag);
    }
    assert.equal(chefe.chefiar, true);
    assert.equal(chefe.criar_ocorrencias, true);

    const pres = c.utilizadores['9000'].permissoes;
    assert.equal(pres.protecao_civil, false);
    assert.deepEqual(pres.pc_niveis, []);
    for (const flag of ['pc_validar', 'pc_terminar_alertas', 'pc_situacao_alerta', 'pc_pmepc', 'pc_cmpc', 'pc_ccom']) {
      assert.equal(pres[flag], false, flag);
    }
    assert.equal(pres.pc_epm_max, 0);
    assert.equal(pres.visao_global, true, 'a visão municipal é do núcleo');
    assert.equal(c.utilizadores['9003'].permissoes.mapa_concelho, false);

    const eu = (await get('5011', '/api/auth/eu')).corpo.utilizador.permissoes;
    assert.equal(eu.ver_obras, false);
    assert.equal(eu.assiduidade, false);
  });

  test('a semente é a mesma: as vistorias e as ocorrências de Proteção Civil continuam como ocorrências', async () => {
    for (const tipo of ['vistoria', 'protecao_civil']) {
      const r = await get('9000', `/api/ocorrencias?vista=todas&tipo=${tipo}`);
      assert.equal(r.estado, 200);
      assert.ok(r.corpo.ocorrencias.length > 0, `há ocorrências do tipo ${tipo}`);
    }
  });

  test('as rotas das extensões respondem 404 (com ou sem sessão)', async () => {
    const pedidos = [
      ['7000', 'GET', '/api/obras'], ['7000', 'GET', '/api/obras/1'], ['7000', 'POST', '/api/obras/1/vistorias'],
      ['7000', 'GET', '/api/mapa'], ['9003', 'GET', '/api/mapa?fechadas=1'],
      ['5011', 'GET', '/api/assiduidade/eu'], ['5011', 'POST', '/api/assiduidade/entrada'], ['7000', 'GET', '/api/assiduidade/equipa'],
      ['9003', 'GET', '/api/pc/estado'], ['9003', 'GET', '/api/pc/alertas'], ['9000', 'POST', '/api/pc/eventos'],
      [null, 'GET', '/api/pc/estado'], [null, 'GET', '/api/obras'], [null, 'GET', '/api/mapa']
    ];
    for (const [numero, metodo, caminho] of pedidos) {
      const r = await c.s.api(numero ? c.tokens[numero] : null, metodo, caminho, metodo === 'POST' ? {} : undefined);
      assert.equal(r.estado, 404, `${metodo} ${caminho}`);
      assert.equal(r.corpo.erro, MENSAGEM, `${metodo} ${caminho}`);
    }
    // Fotografias: o envio e as próprias imagens.
    const nova = await post('1101', '/api/ocorrencias', { assunto: 'Teste fotografias', descricao: 'Sem extensão E2.', freguesia: 'Canha' });
    assert.equal(nova.estado, 201);
    const foto = await post('1101', `/api/ocorrencias/${nova.corpo.id}/anexos`, { imagem: PNG_1X1 });
    assert.equal(foto.estado, 404);
    assert.equal(foto.corpo.erro, MENSAGEM);
    assert.equal((await c.s.api(null, 'POST', `/api/ocorrencias/${nova.corpo.id}/anexos`, { imagem: PNG_1X1 })).estado, 404);
    const imagem = await fetch(`${c.s.url}/uploads/ocorrencias/qualquer.jpg`);
    assert.equal(imagem.status, 404);
    assert.equal((await imagem.json()).erro, MENSAGEM);
  });

  test('painel, membros da unidade e notificações sem os dados das extensões', async () => {
    const painel = (await get('7000', '/api/painel')).corpo;
    assert.ok(painel.ocorrencias.por_estado, 'as ocorrências (núcleo) continuam');
    assert.equal(painel.equipa, null);
    assert.equal(painel.obras, null);
    assert.equal(painel.alertas_ativos, null);
    assert.equal(painel.situacao_pc, null);
    const global = (await get('9000', '/api/painel')).corpo.global;
    assert.ok(global.total_abertas >= 0);
    assert.equal(global.presentes_hoje, null);

    const membros = (await get('5001', `/api/unidades/${c.unidades.DTRAS}/membros`)).corpo.membros;
    const ana = membros.find((m) => m.numero_mecanografico === '5011');
    assert.equal(ana.registo, null);
    assert.equal(ana.situacao, null);
    assert.equal(typeof ana.tarefas_ativas, 'number');

    // Os avisos de Proteção Civil da semente existem, mas não aparecem nas notificações.
    for (const numero of ['5011', '9003', '7000']) {
      const n = (await get(numero, '/api/notificacoes?limite=200')).corpo;
      assert.ok(n.notificacoes.every((x) => !['alerta', 'protecao_civil', 'assiduidade', 'obra'].includes(x.tipo)), numero);
      assert.equal(n.nao_lidas, n.notificacoes.filter((x) => !x.lida).length, `${numero}: não lidas = as visíveis`);
    }
  });

  test('o fluxo do núcleo funciona: registar → encaminhar → equipa → progresso → estado → encerrar → reabrir → arquivar', async () => {
    const nova = await post('1101', '/api/ocorrencias', {
      assunto: 'Cano partido (teste do núcleo)', descricao: 'Água a correr na via pública.',
      morada: 'Rua Almirante Cândido dos Reis, Montijo', freguesia: 'Montijo e Afonsoeiro', canal: 'telefone'
    });
    assert.equal(nova.estado, 201, JSON.stringify(nova.corpo));
    const id = nova.corpo.id;
    assert.equal(nova.corpo.estado, 'registada');
    assert.ok(!nova.corpo.acoes_permitidas.includes('anexo'), 'sem fotografias');

    let oc = await acao('1101', id, 'encaminhar', { unidade_id: c.unidades.DTRAS, mensagem: 'Zona escolar.' });
    assert.equal(oc.estado, 'encaminhada');
    assert.ok((await get('5001', '/api/ocorrencias?vista=caixa')).corpo.ocorrencias.some((o) => o.id === id), 'na caixa da chefia');

    oc = await acao('5001', id, 'equipa', { funcionario_ids: [c.ids['5011']], instrucoes: 'Levar material.' });
    assert.equal(oc.estado, 'atribuida');
    assert.ok(!oc.acoes_permitidas.includes('anexo'));
    const notificacoes = (await get('5011', '/api/notificacoes')).corpo.notificacoes;
    assert.ok(notificacoes.some((n) => n.titulo === `Nova tarefa: ${oc.numero}`), 'a tarefa chega à equipa (sem tempo real)');

    const tarefa = (await get('5011', `/api/ocorrencias/${id}`)).corpo;
    assert.ok(tarefa.acoes_permitidas.includes('progresso'));
    assert.ok(!tarefa.acoes_permitidas.includes('anexo'));
    assert.deepEqual(tarefa.anexos, []);

    await acao('5011', id, 'progresso', { estado: 'a_caminho' });
    oc = await acao('5011', id, 'progresso', { estado: 'no_local', mensagem: 'Chegada ao local (GPS: 38.70681, -8.97394), precisão ± 12 m.' });
    assert.equal(oc.estado, 'em_curso');
    const chegada = [...oc.historico].reverse().find((h) => h.acao === 'no_local');
    assert.equal(chegada.mensagem, 'Chegada ao local.', 'as coordenadas GPS são ignoradas sem a extensão E2');

    const previsao = somarDias(hoje(), 3);
    oc = await acao('5001', id, 'estado', { estado: 'em_espera', mensagem: 'Falta uma peça.', previsao_conclusao: previsao });
    assert.equal(oc.estado, 'em_espera');
    assert.equal(oc.previsao_conclusao, previsao);

    oc = await acao('5011', id, 'progresso', { estado: 'concluido', mensagem: 'Reparado.' });
    assert.equal(oc.estado, 'resolvida');
    oc = await acao('5001', id, 'encerrar', { resposta_municipe: 'A rutura foi reparada. Obrigado pela participação.' });
    assert.equal(oc.estado, 'encerrada');
    oc = await acao('1101', id, 'reabrir', { motivo: 'O munícipe diz que a água voltou.' });
    assert.equal(oc.estado, 'encaminhada');
    oc = await acao('5001', id, 'arquivar', { motivo: 'Duplicada de outra participação.' });
    assert.equal(oc.estado, 'arquivada');
  });

  test('o WebSocket é recusado (404 com a mensagem dos módulos desligados)', async () => {
    const r = await tentarWebSocket(c.s.porta, c.tokens['5011']);
    assert.equal(r.ola, false);
    assert.equal(r.codigo, 1006, 'a ligação nunca chega a abrir');
    const pedido = await pedidoUpgrade(c.s.porta, c.tokens['5011']);
    assert.equal(pedido.estado, 404);
    assert.equal(pedido.corpo.erro, MENSAGEM);
  });
});

// ---------------------------------------------------------------------
// CMM_MODULOS=tempo_real,mapa
// ---------------------------------------------------------------------
describe('CMM_MODULOS=tempo_real,mapa (lista parcial)', () => {
  let c;
  before(async () => { c = await prepararServidor('tempo_real,mapa'); });
  after(async () => { await c?.s.parar(); });

  test('só o tempo real e o mapa ficam ligados', async () => {
    const { corpo } = await c.s.api(null, 'GET', '/api/constantes');
    assert.deepEqual(corpo.modulos, {
      tempo_real: true, fotografias: false, mapa: true, obras: false, assiduidade: false, protecao_civil: false
    });
    const p = c.utilizadores['7000'].permissoes;
    assert.equal(p.ver_mapa, true);
    assert.equal(p.ver_obras, false);
    assert.equal(p.assiduidade, false);
    assert.equal(c.utilizadores['9003'].permissoes.protecao_civil, false);
    assert.equal(c.utilizadores['9003'].permissoes.mapa_concelho, true, 'o SMPC continua a ver o concelho no mapa');

    assert.equal((await c.s.api(c.tokens['7000'], 'GET', '/api/mapa')).estado, 200);
    assert.equal((await c.s.api(c.tokens['7000'], 'GET', '/api/obras')).estado, 404);
    assert.equal((await c.s.api(c.tokens['9003'], 'GET', '/api/pc/estado')).estado, 404);
    assert.equal((await c.s.api(c.tokens['5011'], 'GET', '/api/assiduidade/eu')).estado, 404);
    const painel = (await c.s.api(c.tokens['7000'], 'GET', '/api/painel')).corpo;
    assert.equal(painel.obras, null);
    assert.equal(painel.equipa, null);
    assert.equal(painel.alertas_ativos, null);
    assert.equal((await tentarWebSocket(c.s.porta, c.tokens['5011'])).ola, true, 'o tempo real está ligado');
  });
});

// ---------------------------------------------------------------------
// Nome desconhecido
// ---------------------------------------------------------------------
test('CMM_MODULOS com um nome desconhecido: o servidor recusa arrancar e lista os nomes válidos', async () => {
  await assert.rejects(iniciarServidor({ modulos: 'tempo_real,xpto' }), (erro) => {
    assert.match(erro.message, /código 1/);
    assert.match(erro.message, /módulo desconhecido «xpto»/);
    assert.match(erro.message, /Nomes válidos: tempo_real, fotografias, mapa, obras, assiduidade, protecao_civil/);
    return true;
  });
});
