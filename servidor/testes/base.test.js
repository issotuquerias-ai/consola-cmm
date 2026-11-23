// =====================================================================
// Testes da API base (servidor real num processo separado):
// constantes, estrutura do login, login, permissões do utilizador,
// unidades/membros, notificações e WebSocket.
// Correr com: npm test
// =====================================================================
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciarServidor } from './ajuda.js';
import { horaAtual } from '../src/utils.js';

let s;
before(async () => { s = await iniciarServidor(); });
after(async () => { await s?.parar(); });

// Procura a entrada de uma unidade de topo na estrutura do login.
function entradaDe(estrutura, sigla) {
  for (const g of estrutura.grupos) {
    const e = g.entradas.find((x) => x.sigla === sigla);
    if (e) return e;
  }
  return null;
}

async function idDaUnidade(token, sigla) {
  const { corpo } = await s.api(token, 'GET', '/api/unidades');
  return corpo.unidades.find((u) => u.sigla === sigla).id;
}

test('GET /api/constantes devolve todas as enumerações (sem senhas)', async () => {
  const { estado, corpo } = await s.api(null, 'GET', '/api/constantes');
  assert.equal(estado, 200);
  const chaves = ['perfis', 'abas_login', 'estados_ocorrencia', 'estados_equipa', 'prioridades', 'canais', 'tipos_ocorrencia',
    'acoes_historico', 'estados_assiduidade', 'estados_obra', 'tipos_obra', 'tipos_vistoria', 'resultados_vistoria',
    'niveis_alerta', 'riscos', 'tipos_evento_pc', 'parametros_meteo', 'classes_perigo_incendio', 'freguesias', 'tipos_notificacao'];
  for (const chave of chaves) assert.ok(corpo[chave], `falta «${chave}»`);
  assert.equal(corpo.estados_ocorrencia.atribuida.rotulo, 'Equipa enviada');
  assert.equal(corpo.perfis.chefe_unidade.nivel, 2);
  assert.deepEqual(corpo.abas_login.divisao, ['chefe_divisao', 'chefe_unidade', 'trabalhador']);
  assert.equal(corpo.freguesias.length, 5);
  assert.equal(corpo.prazo_justificacao_dias_uteis, 5);
  assert.equal(corpo.estados_obra.em_curso.rotulo, 'Em execução');
  assert.equal(corpo.senhas_demo, undefined);
});

test('GET /api/login/estrutura tem os grupos e as abas certas', async () => {
  const { estado, corpo } = await s.api(null, 'GET', '/api/login/estrutura');
  assert.equal(estado, 200);
  assert.deepEqual(corpo.grupos.map((g) => g.id), ['divisoes', 'gabinetes', 'smas']);

  const dptu = entradaDe(corpo, 'DPTU');
  assert.equal(dptu.tipo, 'divisao');
  assert.deepEqual(dptu.abas.map((a) => a.perfil), ['chefe_divisao', 'chefe_unidade', 'trabalhador']);
  assert.ok(dptu.subunidades.some((u) => u.sigla === 'UMAU'));
  const engenheiro = dptu.abas[2].pessoas.find((p) => p.numero_mecanografico === '7011');
  assert.equal(engenheiro.unidade_sigla, 'UMAU');
  const nomes = dptu.abas[2].pessoas.map((p) => p.nome);
  assert.deepEqual(nomes, [...nomes].sort((a, b) => a.localeCompare(b, 'pt')));

  assert.equal(entradaDe(corpo, 'GM').abas.length, 2);
  assert.deepEqual(entradaDe(corpo, 'SMPC').abas.map((a) => a.perfil), ['presidente', 'vereador', 'coordenador_pc', 'tecnico_pc']);
  assert.deepEqual(entradaDe(corpo, 'SMAS').abas.map((a) => a.perfil), ['direcao_smas', 'encarregado_smas', 'trabalhador']);
  assert.equal(entradaDe(corpo, 'UMAU'), null, 'as unidades de 3.º grau não aparecem como entradas próprias');
});

test('login: sucesso, senha errada, aba errada e campos em falta', async () => {
  const ok = await s.login('1101', 'trabalhador', 'trab123');
  assert.equal(ok.estado, 200);
  assert.match(ok.token, /^[0-9a-f]{64}$/);
  assert.equal(ok.utilizador.numero_mecanografico, '1101');

  const senhaErrada = await s.login('1100', 'coordenador_gabinete', 'errada');
  assert.equal(senhaErrada.estado, 401);
  assert.equal(senhaErrada.corpo.erro, 'Senha incorreta.');

  const abaErrada = await s.login('1100', 'trabalhador', 'chefe123');
  assert.equal(abaErrada.estado, 403);
  assert.equal(abaErrada.corpo.erro, 'O perfil selecionado não corresponde a este trabalhador.');

  const semCampos = await s.api(null, 'POST', '/api/auth/login', { perfil: 'trabalhador' });
  assert.equal(semCampos.estado, 400);
  assert.equal(semCampos.corpo.erro, 'Selecione o seu nome.', 'mensagem legível (não o nome do campo)');

  const jsonInvalido = await s.api(null, 'POST', '/api/auth/login', '{isto não é json');
  assert.equal(jsonInvalido.estado, 400);
});

test('login: 5 senhas erradas bloqueiam durante 1 minuto (429)', async () => {
  // Só se usam as personas da demonstração (números fixos na spec 05 §6).
  for (let i = 0; i < 5; i++) assert.equal((await s.login('9001', 'vereador', 'errada')).estado, 401);
  const bloqueado = await s.login('9001', 'vereador', 'vereador123');
  assert.equal(bloqueado.estado, 429);
  assert.equal(bloqueado.corpo.erro, 'Demasiadas tentativas. Aguarde um minuto.');
});

test('GET /api/auth/eu: permissões de chefe de divisão, trabalhador, presidente e coordenador PC', async () => {
  assert.equal((await s.api(null, 'GET', '/api/auth/eu')).estado, 401);
  assert.equal((await s.api('token-falso', 'GET', '/api/auth/eu')).estado, 401);

  const chefe = await s.login('7000', 'chefe_divisao', 'chefe123');
  const eu = (await s.api(chefe.token, 'GET', '/api/auth/eu')).corpo.utilizador;
  assert.equal(eu.nivel, 1);
  assert.equal(eu.unidade.sigla, 'DPTU');
  assert.equal(eu.unidade_topo.sigla, 'DPTU');
  assert.ok(eu.unidades_geridas.includes(await idDaUnidade(chefe.token, 'UMAU')));
  assert.equal(eu.permissoes.chefiar, true);
  assert.equal(eu.permissoes.receber_queixas, false);
  assert.equal(eu.permissoes.criar_ocorrencias, true);
  assert.equal(eu.permissoes.ver_obras, true);
  assert.equal(eu.permissoes.gerir_obras, true);
  assert.equal(eu.permissoes.protecao_civil, false);
  assert.deepEqual(eu.permissoes.pc_niveis, []);
  assert.equal(eu.permissoes.visao_global, false);
  assert.match(eu.email, /@cm-montijo\.example$/, 'domínio reservado para exemplos (RFC 2606)');

  const trab = await s.login('5011', 'trabalhador', 'trab123', 'movel');
  const t = (await s.api(trab.token, 'GET', '/api/auth/eu')).corpo.utilizador;
  assert.equal(t.nivel, 3);
  assert.deepEqual(t.unidades_geridas, []);
  assert.equal(t.unidade_topo.sigla, 'SMAS');
  assert.equal(t.permissoes.chefiar, false);
  assert.equal(t.permissoes.criar_ocorrencias, false);
  assert.equal(t.permissoes.ver_obras, true, 'o SMAS (unidade de topo) tem acesso às obras');
  assert.equal(t.permissoes.gerir_obras, false);

  const pres = await s.login('9000', 'presidente', 'presidente123');
  const p = (await s.api(pres.token, 'GET', '/api/auth/eu')).corpo.utilizador.permissoes;
  assert.equal(p.protecao_civil, true);
  assert.equal(p.visao_global, true);
  assert.deepEqual(p.pc_niveis, ['azul', 'amarelo', 'laranja', 'vermelho']);
  assert.equal(p.pc_situacao_alerta, true);
  assert.equal(p.pc_pmepc, true);
  assert.equal(p.pc_cmpc, true);
  assert.equal(p.pc_ccom, true);
  assert.equal(p.pc_epm_max, 4);

  const coord = await s.login('9002', 'coordenador_pc', 'coord123');
  const c = (await s.api(coord.token, 'GET', '/api/auth/eu')).corpo.utilizador.permissoes;
  assert.equal(c.protecao_civil, true);
  assert.equal(c.visao_global, false);
  assert.equal(c.pc_validar, true);
  assert.equal(c.pc_terminar_alertas, true);
  assert.equal(c.pc_situacao_alerta, false);
  assert.equal(c.pc_pmepc, false);
  assert.equal(c.pc_cmpc, false);
  assert.equal(c.pc_ccom, true);
  assert.equal(c.pc_epm_max, 2);

  const gm = await s.login('1101', 'trabalhador', 'trab123');
  const g = (await s.api(gm.token, 'GET', '/api/auth/eu')).corpo.utilizador.permissoes;
  assert.equal(g.receber_queixas, true);
  assert.equal(g.criar_ocorrencias, true);
});

test('unidades e membros da unidade (só para os chefes dessa unidade)', async () => {
  const chefe = await s.login('5001', 'direcao_smas', 'chefe123');
  const { estado, corpo } = await s.api(chefe.token, 'GET', '/api/unidades');
  assert.equal(estado, 200);
  assert.ok(corpo.unidades.length >= 5);
  const dtras = corpo.unidades.find((u) => u.sigla === 'DTRAS');

  const membros = await s.api(chefe.token, 'GET', `/api/unidades/${dtras.id}/membros`);
  assert.equal(membros.estado, 200);
  assert.equal(membros.corpo.membros[0].numero_mecanografico, '5001', 'o chefe aparece primeiro');
  const ana = membros.corpo.membros.find((m) => m.numero_mecanografico === '5011');
  assert.equal(ana.unidade_sigla, 'SMCRADARU');
  // As personas estão sempre ao serviço (piquete ao fim de semana) depois da sua hora de entrada (até às 08:45).
  if (horaAtual() >= '08:45') {
    assert.ok(['presente', 'piquete', 'no_terreno'].includes(ana.situacao.codigo), `situação ${ana.situacao.codigo}`);
  }
  for (const campo of ['rotulo', 'cor', 'atrasado', 'disponivel']) assert.ok(campo in ana.situacao);
  assert.equal(typeof ana.tarefas_ativas, 'number');

  const dataInvalida = await s.api(chefe.token, 'GET', `/api/unidades/${dtras.id}/membros?data=2026-02-31`);
  assert.equal(dataInvalida.estado, 400);

  const trab = await s.login('5011', 'trabalhador', 'trab123');
  assert.equal((await s.api(trab.token, 'GET', `/api/unidades/${dtras.id}/membros`)).estado, 403);
  const outroChefe = await s.login('7000', 'chefe_divisao', 'chefe123');
  assert.equal((await s.api(outroChefe.token, 'GET', `/api/unidades/${dtras.id}/membros`)).estado, 403);
});

test('notificações: listar, marcar uma e marcar todas como lidas', async () => {
  const eng = await s.login('7011', 'trabalhador', 'trab123');
  const lista = await s.api(eng.token, 'GET', '/api/notificacoes');
  assert.equal(lista.estado, 200);
  assert.ok(lista.corpo.nao_lidas >= 1, 'a persona tem notificações por ler');
  const porLer = lista.corpo.notificacoes.find((n) => !n.lida);

  assert.equal((await s.api(eng.token, 'POST', `/api/notificacoes/${porLer.id}/lida`)).estado, 200);
  const depois = await s.api(eng.token, 'GET', '/api/notificacoes?nao_lidas=1');
  assert.equal(depois.corpo.nao_lidas, lista.corpo.nao_lidas - 1);
  assert.ok(depois.corpo.notificacoes.every((n) => n.lida === 0));

  // Não se pode marcar a notificação de outra pessoa.
  const outro = await s.login('7012', 'trabalhador', 'trab123');
  assert.equal((await s.api(outro.token, 'POST', `/api/notificacoes/${porLer.id}/lida`)).estado, 404);

  assert.equal((await s.api(eng.token, 'POST', '/api/notificacoes/lidas')).estado, 200);
  assert.equal((await s.api(eng.token, 'GET', '/api/notificacoes')).corpo.nao_lidas, 0);
});

test('rotas desconhecidas da API devolvem 404 em JSON', async () => {
  const r = await s.api(null, 'GET', '/api/nao-existe');
  assert.equal(r.estado, 404);
  assert.equal(r.corpo.erro, 'Rota não encontrada.');
});

test('WebSocket: "ola" com token válido, 4001 sem token, ping → pong', async () => {
  const sessao = await s.login('5012', 'trabalhador', 'trab123');
  const wsUrl = `ws://127.0.0.1:${s.porta}/ws?token=${sessao.token}`;

  const mensagens = await new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const recebidas = [];
    const temporizador = setTimeout(() => { ws.close(); reject(new Error('sem resposta do WebSocket')); }, 5000);
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      recebidas.push(msg);
      if (msg.tipo === 'ola') ws.send(JSON.stringify({ tipo: 'ping' }));
      if (msg.tipo === 'pong') { clearTimeout(temporizador); ws.close(); resolve(recebidas); }
    };
    ws.onerror = () => { clearTimeout(temporizador); reject(new Error('erro no WebSocket')); };
  });
  assert.equal(mensagens[0].tipo, 'ola');
  assert.equal(mensagens[0].funcionario_id, sessao.utilizador.id);

  const codigo = await new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${s.porta}/ws?token=invalido`);
    ws.onclose = (e) => resolve(e.code);
  });
  assert.equal(codigo, 4001);
});

test('mudar a senha e terminar a sessão', async () => {
  const sessao = await s.login('8031', 'trabalhador', 'trab123');
  const curta = await s.api(sessao.token, 'POST', '/api/auth/senha', { senha_atual: 'trab123', senha_nova: '123' });
  assert.equal(curta.estado, 400);
  const errada = await s.api(sessao.token, 'POST', '/api/auth/senha', { senha_atual: 'xxxxxx', senha_nova: 'nova123' });
  assert.equal(errada.estado, 400);
  const ok = await s.api(sessao.token, 'POST', '/api/auth/senha', { senha_atual: 'trab123', senha_nova: 'nova123' });
  assert.equal(ok.estado, 200);
  assert.equal((await s.login('8031', 'trabalhador', 'trab123')).estado, 401);
  assert.equal((await s.login('8031', 'trabalhador', 'nova123')).estado, 200);

  assert.equal((await s.api(sessao.token, 'POST', '/api/auth/sair')).estado, 200);
  assert.equal((await s.api(sessao.token, 'GET', '/api/auth/eu')).estado, 401);
});

// ---------------------------------------------------------------------
// Segurança
// ---------------------------------------------------------------------

// Abre um WebSocket e espera pelo "ola"; guarda o código de fecho quando fechar.
function abrirWebSocket(token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${s.porta}/ws?token=${token}`);
    const ligacao = { ws, fechado: null };
    ws.onmessage = (e) => { if (JSON.parse(e.data).tipo === 'ola') resolve(ligacao); };
    ws.onclose = (e) => { ligacao.fechado = e.code; };
    ws.onerror = () => reject(new Error('erro no WebSocket'));
  });
}

async function esperarFecho(ligacao, ms = 3000) {
  const limite = Date.now() + ms;
  while (ligacao.fechado === null && Date.now() < limite) await new Promise((r) => setTimeout(r, 25));
  return ligacao.fechado;
}

test('segurança: o WebSocket fecha (4001) ao sair e, ao mudar a senha, nas outras sessões', async () => {
  const pwa = await s.login('7014', 'trabalhador', 'trab123');
  const movel = await s.login('7014', 'trabalhador', 'trab123', 'movel');
  const wsPwa = await abrirWebSocket(pwa.token);
  const wsMovel = await abrirWebSocket(movel.token);

  assert.equal((await s.api(pwa.token, 'POST', '/api/auth/senha', { senha_atual: 'trab123', senha_nova: 'nova456' })).estado, 200);
  assert.equal(await esperarFecho(wsMovel), 4001, 'a outra sessão deixa de receber notificações');
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(wsPwa.fechado, null, 'a sessão que mudou a senha continua ligada');

  assert.equal((await s.api(pwa.token, 'POST', '/api/auth/sair')).estado, 200);
  assert.equal(await esperarFecho(wsPwa), 4001, 'depois de sair, a ligação fecha');
});

test('segurança: mudança de senha com limite de tentativas (429)', async () => {
  const sessao = await s.login('7015', 'trabalhador', 'trab123');
  for (let i = 0; i < 5; i++) {
    assert.equal((await s.api(sessao.token, 'POST', '/api/auth/senha', { senha_atual: 'errada', senha_nova: 'nova123' })).estado, 400);
  }
  const bloqueado = await s.api(sessao.token, 'POST', '/api/auth/senha', { senha_atual: 'trab123', senha_nova: 'nova123' });
  assert.equal(bloqueado.estado, 429);
});

test('segurança: cabeçalhos HTTP, limite do JSON, fotografias "inertes" e mensagens WebSocket pequenas', async () => {
  // Consola: CSP e nosniff (a CSP permite os mosaicos do OpenStreetMap e o WebSocket).
  const pagina = await fetch(`${s.url}/`);
  const csp = pagina.headers.get('content-security-policy') ?? '';
  for (const parte of ["default-src 'self'", "frame-ancestors 'none'", 'https://tile.openstreetmap.org', 'connect-src', "object-src 'none'"]) {
    assert.ok(csp.includes(parte), `CSP sem «${parte}»`);
  }
  assert.equal(pagina.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(pagina.headers.get('referrer-policy'));
  assert.equal((await fetch(`${s.url}/api/constantes`)).headers.get('x-content-type-options'), 'nosniff');

  // JSON: 100 KB no geral (413 acima disso), mesmo antes do login.
  const grande = JSON.stringify({ funcionario_id: 1, perfil: 'trabalhador', senha: 'x'.repeat(150_000) });
  const r = await s.api(null, 'POST', '/api/auth/login', grande);
  assert.equal(r.estado, 413);

  // Fotografias: até 12 MB só na rota das fotografias e só com sessão.
  const gm = await s.login('1101', 'trabalhador', 'trab123');
  const nova = await s.api(gm.token, 'POST', '/api/ocorrencias', {
    assunto: 'Teste de fotografia', descricao: 'Fotografia grande.', freguesia: 'Canha', canal: 'presencial'
  });
  assert.equal(nova.estado, 201);
  const png = Buffer.concat([
    Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'),
    Buffer.alloc(150_000)
  ]).toString('base64');
  assert.equal((await s.api(null, 'POST', `/api/ocorrencias/${nova.corpo.id}/anexos`, { imagem: png })).estado, 401,
    'sem sessão: 401 (o corpo grande nem é lido)');
  const foto = await s.api(gm.token, 'POST', `/api/ocorrencias/${nova.corpo.id}/anexos`, { imagem: png, legenda: 'Grande' });
  assert.equal(foto.estado, 200, JSON.stringify(foto.corpo).slice(0, 200));
  const ficheiro = await fetch(`${s.url}${foto.corpo.anexos[0].url}`);
  assert.equal(ficheiro.status, 200);
  assert.equal(ficheiro.headers.get('x-content-type-options'), 'nosniff');
  assert.match(ficheiro.headers.get('content-security-policy') ?? '', /default-src 'none'/);

  // WebSocket: mensagens com mais de 4 KB fecham a ligação (1009 = mensagem demasiado grande).
  const ligacao = await abrirWebSocket(gm.token);
  ligacao.ws.send('x'.repeat(5000));
  assert.equal(await esperarFecho(ligacao), 1009);
});
