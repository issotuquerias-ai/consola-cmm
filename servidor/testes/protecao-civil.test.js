// =====================================================================
// Testes da Proteção Civil (/api/pc) — SIMULAÇÃO / EXERCÍCIO — com o servidor
// real num processo separado e um cliente WebSocket ligado (como a consola).
// Personas (spec 05 §6): 9000 Presidente · 9001 Vereador(a) · 9002 Coordenador(a)
// Municipal · 9003 Técnico(a) do SMPC · 1101 GM (trabalhador) · 8000 Chefe de Divisão
// DOSUAQV · 5000 Diretor Delegado dos SMAS.
// Como os dados de demonstração podem já ter decisões em vigor, os testes começam
// por repor a normalidade quando é preciso.
// =====================================================================
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciarServidor } from './ajuda.js';
import { agora, somarMinutos } from '../src/utils.js';

let s;
let cliente; // WebSocket de um trabalhador do GM (recebe os avisos como toda a gente)
const token = {};
const id = {};
const nome = {};

// Liga um cliente WebSocket e guarda todas as mensagens recebidas.
function ligarWebSocket(tokenSessao) {
  const ws = new WebSocket(`ws://127.0.0.1:${s.porta}/ws?token=${tokenSessao}`);
  const mensagens = [];
  const pronto = new Promise((resolve, reject) => {
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      mensagens.push(msg);
      if (msg.tipo === 'ola') resolve();
    };
    ws.onerror = () => reject(new Error('erro no WebSocket'));
  });
  // Espera (até 5 s) por uma mensagem que cumpra a condição.
  async function esperar(condicao, ms = 5000) {
    const limite = Date.now() + ms;
    while (Date.now() < limite) {
      const msg = mensagens.find(condicao);
      if (msg) return msg;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('mensagem WebSocket não recebida');
  }
  return { ws, pronto, esperar };
}

before(async () => {
  s = await iniciarServidor();
  for (const [numero, perfil, senha] of [
    ['9000', 'presidente', 'presidente123'], ['9001', 'vereador', 'vereador123'], ['9002', 'coordenador_pc', 'coord123'],
    ['9003', 'tecnico_pc', 'trab123'], ['1101', 'trabalhador', 'trab123'], ['8000', 'chefe_divisao', 'chefe123'],
    ['5000', 'direcao_smas', 'chefe123']
  ]) {
    const r = await s.login(numero, perfil, senha);
    assert.equal(r.estado, 200, `login de ${numero}`);
    token[numero] = r.token;
    id[numero] = r.utilizador.id;
    nome[numero] = r.utilizador.nome;
  }
  cliente = ligarWebSocket(token['1101']);
  await cliente.pronto;
});
after(async () => {
  cliente?.ws.close();
  await s?.parar();
});

const api = (numero, metodo, caminho, corpo) => s.api(token[numero], metodo, caminho, corpo);
const estado = async (numero = '9000') => (await api(numero, 'GET', '/api/pc/estado')).corpo;
const evento = (numero, tipo, extra = {}) => api(numero, 'POST', '/api/pc/eventos', { tipo, ...extra });

async function notificacoes(numero) {
  return (await api(numero, 'GET', '/api/notificacoes?limite=200')).corpo.notificacoes;
}

const AVISO = {
  tipo_aviso: 'preventivo', nivel: 'laranja', tipo_risco: 'cheia', titulo: 'Teste — galgamento na zona ribeirinha',
  mensagem: 'Preia-mar com sobrelevação do nível do Tejo.', medidas: 'Evite a zona ribeirinha.\nNão atravesse zonas inundadas.',
  freguesias: ['Montijo e Afonsoeiro', 'Sarilhos Grandes']
};
let emitido; // aviso emitido no 1.º teste e terminado no 2.º

test('aviso: o técnico prepara um rascunho, o coordenador valida e emite (todos notificados + WebSocket)', async () => {
  assert.equal((await api('1101', 'POST', '/api/pc/alertas', AVISO)).estado, 403, 'só o SMPC prepara avisos');
  assert.equal((await api('9003', 'POST', '/api/pc/alertas', { ...AVISO, nivel: 'roxo' })).estado, 400);
  assert.equal((await api('9003', 'POST', '/api/pc/alertas', { ...AVISO, freguesias: ['Lisboa'] })).estado, 400);
  assert.equal((await api('9003', 'POST', '/api/pc/alertas', { ...AVISO, freguesias: [] })).estado, 400);
  assert.equal((await api('9003', 'POST', '/api/pc/alertas', { ...AVISO, valido_ate: '2020-01-01 10:00' })).estado, 400);

  // O técnico não pode validar: fica em rascunho mesmo sem o pedir.
  let r = await api('9003', 'POST', '/api/pc/alertas', AVISO);
  assert.equal(r.estado, 201);
  const rascunho = r.corpo;
  assert.equal(rascunho.estado, 'rascunho');
  assert.match(rascunho.codigo, /^AV-\d{4}-\d{3}$/);
  assert.match(rascunho.mensagem, /^EXERCÍCIO — /);
  assert.deepEqual(rascunho.freguesias, ['União das Freguesias de Montijo e Afonsoeiro', 'Sarilhos Grandes']);
  assert.equal(rascunho.criado_por_nome, nome['9003']);
  assert.equal(rascunho.emitido_por_nome, null);

  // Os validadores são notificados; os restantes funcionários não veem rascunhos.
  for (const numero of ['9000', '9001', '9002']) {
    const n = (await notificacoes(numero)).find((x) => x.ref_tipo === 'alerta' && x.ref_id === rascunho.id);
    assert.ok(n, `${numero} recebe o pedido de validação`);
    assert.ok(n.titulo.startsWith('EXERCÍCIO · Aviso para validação'));
  }
  assert.ok(!(await notificacoes('1101')).some((x) => x.ref_tipo === 'alerta' && x.ref_id === rascunho.id));
  assert.deepEqual((await api('1101', 'GET', '/api/pc/alertas?estado=rascunho')).corpo.alertas, []);
  assert.ok(!(await api('1101', 'GET', '/api/pc/alertas')).corpo.alertas.some((a) => a.id === rascunho.id));
  assert.equal((await api('1101', 'GET', `/api/pc/alertas/${rascunho.id}`)).estado, 404);
  assert.ok((await api('9002', 'GET', '/api/pc/alertas?estado=rascunho')).corpo.alertas.some((a) => a.id === rascunho.id));
  assert.ok((await estado('9002')).rascunhos >= 1);
  assert.equal((await estado('1101')).rascunhos, 0);

  assert.equal((await api('9003', 'POST', `/api/pc/alertas/${rascunho.id}/emitir`)).estado, 403);
  r = await api('9002', 'POST', `/api/pc/alertas/${rascunho.id}/emitir`);
  assert.equal(r.estado, 200);
  emitido = r.corpo;
  assert.equal(emitido.estado, 'ativo');
  assert.equal(emitido.emitido_por_nome, nome['9002']);
  assert.ok(emitido.emitido_por_cargo);
  assert.ok(emitido.emitido_em);
  assert.equal((await api('9002', 'POST', `/api/pc/alertas/${rascunho.id}/emitir`)).estado, 409);

  // Tempo real: o banner e a notificação chegam a quem está ligado.
  const banner = await cliente.esperar((m) => m.tipo === 'alerta' && m.acao === 'emitido' && m.alerta.id === emitido.id);
  assert.equal(banner.alerta.nivel, 'laranja');
  const push = await cliente.esperar((m) => m.tipo === 'notificacao' && m.notificacao.ref_tipo === 'alerta'
    && m.notificacao.ref_id === emitido.id);
  assert.equal(push.notificacao.titulo, `EXERCÍCIO · Aviso laranja — ${AVISO.titulo}`);
  assert.equal(push.notificacao.urgente, 1, 'laranja/vermelho → urgente');

  // Todos os funcionários são notificados (aqui: um chefe de divisão e o próprio técnico).
  for (const numero of ['8000', '9003']) {
    assert.ok((await notificacoes(numero)).some((x) => x.tipo === 'alerta' && x.ref_id === emitido.id), `${numero} notificado`);
  }
  assert.ok((await estado('1101')).alertas_ativos.some((a) => a.id === emitido.id));
  assert.ok((await api('1101', 'GET', '/api/pc/alertas?estado=ativo')).corpo.alertas.some((a) => a.id === emitido.id));
});

test('terminar avisos, emissão direta e apagar rascunhos', async () => {
  assert.equal((await api('9003', 'POST', `/api/pc/alertas/${emitido.id}/terminar`)).estado, 403);
  let r = await api('9002', 'POST', `/api/pc/alertas/${emitido.id}/terminar`, { mensagem: 'O nível do rio normalizou.' });
  assert.equal(r.estado, 200);
  assert.equal(r.corpo.estado, 'terminado');
  assert.equal(r.corpo.terminado_por_nome, nome['9002']);
  assert.equal((await api('9002', 'POST', `/api/pc/alertas/${emitido.id}/terminar`)).estado, 409);
  await cliente.esperar((m) => m.tipo === 'alerta' && m.acao === 'terminado' && m.alerta.id === emitido.id);
  const fim = (await notificacoes('1101')).find((x) => x.ref_id === emitido.id && x.titulo.startsWith('EXERCÍCIO · Fim de situação'));
  assert.ok(fim);
  assert.equal(fim.urgente, 0);

  // Quem valida pode emitir logo (ou guardar um rascunho, se o pedir).
  r = await api('9002', 'POST', '/api/pc/alertas', { ...AVISO, nivel: 'amarelo', valido_ate: somarMinutos(agora(), 600) });
  assert.equal(r.estado, 201);
  assert.equal(r.corpo.estado, 'ativo');
  r = await api('9002', 'POST', '/api/pc/alertas', { ...AVISO, rascunho: true });
  assert.equal(r.corpo.estado, 'rascunho');

  // Apagar: só rascunhos, e só quem o preparou ou quem valida.
  r = await api('9003', 'POST', '/api/pc/alertas', { ...AVISO, titulo: 'Rascunho a apagar' });
  const aApagar = r.corpo.id;
  assert.equal((await api('1101', 'DELETE', `/api/pc/alertas/${aApagar}`)).estado, 403);
  assert.equal((await api('9003', 'DELETE', `/api/pc/alertas/${aApagar}`)).estado, 200);
  assert.equal((await api('9003', 'GET', `/api/pc/alertas/${aApagar}`)).estado, 404);
  assert.equal((await api('9002', 'DELETE', `/api/pc/alertas/${emitido.id}`)).estado, 409, 'um aviso emitido não se apaga');
});

test('decisões: situação de alerta (CCOM automático), PMEPC, competências e 409', async () => {
  // Repor a normalidade se os dados de demonstração tiverem decisões em vigor.
  let e = await estado();
  if (e.situacao_alerta.ativa) assert.equal((await evento('9000', 'terminar_situacao_alerta')).estado, 201);
  if (e.pmepc.ativo) assert.equal((await evento('9000', 'desativar_pmepc')).estado, 201);
  if (e.ccom.ativo) assert.equal((await evento('9002', 'desativar_ccom')).estado, 201);

  assert.equal((await evento('9001', 'declarar_situacao_alerta')).estado, 403, 'o Vereador não declara a situação de alerta');
  assert.equal((await evento('9002', 'declarar_situacao_alerta')).estado, 403);
  assert.equal((await evento('9003', 'declarar_situacao_alerta')).estado, 403);
  assert.equal((await evento('1101', 'declarar_situacao_alerta')).estado, 403);
  assert.equal((await evento('9000', 'inventado')).estado, 400);

  let r = await evento('9000', 'declarar_situacao_alerta', { mensagem: 'EXERCÍCIO — Cheia no Tejo com galgamento da zona ribeirinha.' });
  assert.equal(r.estado, 201);
  assert.equal(r.corpo.tipo, 'declarar_situacao_alerta');
  assert.equal(r.corpo.por_nome, nome['9000']);
  assert.equal(r.corpo.efeitos.length, 1, 'o CCOM é ativado automaticamente');
  assert.equal(r.corpo.efeitos[0].tipo, 'ativar_ccom');
  assert.equal(r.corpo.efeitos[0].mensagem,
    'EXERCÍCIO — Ativação automática do CCOM na sequência da declaração da situação de alerta de âmbito municipal.');
  const declaracao = r.corpo;
  assert.equal((await evento('9000', 'declarar_situacao_alerta')).estado, 409);

  e = await estado('1101');
  assert.equal(e.situacao_alerta.ativa, true);
  assert.equal(e.situacao_alerta.por_nome, nome['9000']);
  assert.equal(e.ccom.ativo, true);
  assert.ok(e.eventos.some((x) => x.id === declaracao.id));
  assert.match(e.exercicio, /EXERCÍCIO/);
  await cliente.esperar((m) => m.tipo === 'pc_evento' && m.evento.id === declaracao.efeitos[0].id);
  await cliente.esperar((m) => m.tipo === 'atualizacao' && m.recurso === 'pc');

  // Notificações: SMPC + dirigentes de nível 1 (urgente); trabalhadores não.
  const n = (await notificacoes('8000')).find((x) => x.ref_tipo === 'pc_evento' && x.ref_id === declaracao.id);
  assert.ok(n);
  assert.equal(n.titulo, 'EXERCÍCIO · Declaração de situação de alerta de âmbito municipal');
  assert.equal(n.urgente, 1);
  assert.ok((await notificacoes('9003')).some((x) => x.ref_id === declaracao.id && x.ref_tipo === 'pc_evento'));
  assert.ok(!(await notificacoes('1101')).some((x) => x.ref_tipo === 'pc_evento' && x.ref_id === declaracao.id));

  const repetida = await evento('9002', 'ativar_ccom');
  assert.equal(repetida.estado, 409, 'o CCOM já está ativo');
  assert.equal(repetida.corpo.erro, 'O CCOM já está ativado.');
  assert.equal((await evento('9001', 'ativar_pmepc')).estado, 403);
  assert.equal((await evento('9000', 'ativar_pmepc')).estado, 201);
  assert.equal((await evento('9000', 'ativar_pmepc')).estado, 409);
  assert.equal((await estado()).pmepc.ativo, true);

  assert.equal((await evento('9002', 'desativar_ccom')).estado, 201, 'o Coordenador Municipal desativa o CCOM');
  assert.equal((await evento('9002', 'desativar_ccom')).estado, 409);
  assert.equal((await evento('9000', 'desativar_pmepc')).estado, 201);
  assert.equal((await evento('9000', 'terminar_situacao_alerta')).estado, 201);
  assert.equal((await evento('9000', 'terminar_situacao_alerta')).estado, 409);
  e = await estado();
  assert.equal(e.situacao_alerta.ativa, false);
  assert.equal(e.pmepc.ativo, false);
});

test('EPM: o Coordenador define até ao nível 2; os níveis 3 e 4 são do Presidente', async () => {
  if ((await estado()).epm.nivel !== 1) assert.equal((await evento('9000', 'alterar_epm', { valor: '1' })).estado, 201);

  let r = await evento('9002', 'alterar_epm', { valor: '2', mensagem: 'Pré-posicionamento de meios.' });
  assert.equal(r.estado, 201);
  assert.equal(r.corpo.valor, '2');
  let e = await estado();
  assert.equal(e.epm.nivel, 2);
  assert.equal(e.epm.rotulo, 'Preparação operacional');
  assert.equal(e.epm.por_nome, nome['9002']);

  assert.equal((await evento('9002', 'alterar_epm', { valor: '3' })).estado, 403);
  assert.equal((await evento('9002', 'alterar_epm', { valor: '2' })).estado, 409);
  assert.equal((await evento('9002', 'alterar_epm', { valor: '7' })).estado, 400);
  assert.equal((await evento('9001', 'alterar_epm', { valor: '1' })).estado, 403);

  assert.equal((await evento('9000', 'alterar_epm', { valor: '3' })).estado, 201);
  assert.equal((await evento('9002', 'alterar_epm', { valor: '1' })).estado, 403, 'nível 3 acima da competência do Coordenador');
  assert.equal((await evento('9000', 'alterar_epm', { valor: '0' })).estado, 201);
  assert.equal((await estado()).epm.nivel, 0);

  // Comunicado de ponto de situação (Modelo 6) e convocação da CMPC.
  assert.equal((await evento('9003', 'ponto_situacao', { mensagem: 'x' })).estado, 403);
  assert.equal((await evento('9002', 'ponto_situacao')).estado, 400, 'o comunicado precisa de texto');
  assert.equal((await evento('9002', 'ponto_situacao', { mensagem: 'EXERCÍCIO — Ponto de situação às 12:00.' })).estado, 201);
  // Texto escrito sem a marca: o servidor acrescenta "EXERCÍCIO — " (tudo é simulação).
  r = await evento('9002', 'ponto_situacao', { mensagem: 'Ponto de situação às 13:00.' });
  assert.equal(r.estado, 201);
  assert.equal(r.corpo.mensagem, 'EXERCÍCIO — Ponto de situação às 13:00.');

  assert.equal((await evento('9002', 'convocar_cmpc')).estado, 403);
  r = await evento('9001', 'convocar_cmpc');
  assert.equal(r.estado, 201, 'o Vereador convoca a CMPC em substituição');
  assert.match(r.corpo.mensagem, /EXERCÍCIO/);
  for (const numero of ['5000', '8000', '9003']) {
    assert.ok((await notificacoes(numero)).some((x) => x.ref_tipo === 'pc_evento' && x.ref_id === r.corpo.id), `${numero} convocado`);
  }
  assert.ok(!(await notificacoes('1101')).some((x) => x.ref_tipo === 'pc_evento' && x.ref_id === r.corpo.id));
  e = await estado();
  assert.equal(e.cmpc.ultima_convocacao.por_nome, nome['9001']);
  assert.ok((await api('1101', 'GET', '/api/pc/eventos?limite=5')).corpo.eventos.length >= 1);
});

test('avisos meteorológicos, indicadores externos, cargos, contactos e modelos', async () => {
  const aviso = {
    parametro: 'precipitacao', nivel: 'laranja', inicio: somarMinutos(agora(), -60), fim: somarMinutos(agora(), 360),
    descricao: 'Precipitação forte (simulação).'
  };
  assert.equal((await api('1101', 'POST', '/api/pc/avisos-meteo', aviso)).estado, 403);
  assert.equal((await api('9003', 'POST', '/api/pc/avisos-meteo', { ...aviso, parametro: 'xpto' })).estado, 400);
  assert.equal((await api('9003', 'POST', '/api/pc/avisos-meteo', { ...aviso, nivel: 'azul' })).estado, 400);
  assert.equal((await api('9003', 'POST', '/api/pc/avisos-meteo', { ...aviso, fim: aviso.inicio })).estado, 400);
  let r = await api('9003', 'POST', '/api/pc/avisos-meteo', aviso);
  assert.equal(r.estado, 201);
  const meteo = r.corpo;
  assert.equal(meteo.ativo, true);
  assert.equal(meteo.registado_por_nome, nome['9003']);
  assert.ok((await api('1101', 'GET', '/api/pc/avisos-meteo')).corpo.avisos.some((a) => a.id === meteo.id));
  assert.ok((await estado('1101')).avisos_meteo.some((a) => a.id === meteo.id));
  assert.equal((await api('1101', 'DELETE', `/api/pc/avisos-meteo/${meteo.id}`)).estado, 403);
  assert.equal((await api('9003', 'DELETE', `/api/pc/avisos-meteo/${meteo.id}`)).estado, 200);
  assert.equal((await api('9003', 'DELETE', `/api/pc/avisos-meteo/${meteo.id}`)).estado, 404);

  r = await api('9003', 'PUT', '/api/pc/indicadores/perigo_incendio', { valor: 'muito_elevado' });
  assert.equal(r.estado, 200);
  assert.equal(r.corpo.valor, 'muito_elevado');
  assert.equal((await estado('1101')).perigo_incendio.classe, 'muito_elevado');
  assert.equal((await api('9003', 'PUT', '/api/pc/indicadores/epe', { valor: 'III' })).estado, 200);
  assert.equal((await estado()).epe.nivel, 'III');
  assert.equal((await api('9003', 'PUT', '/api/pc/indicadores/epe', { valor: 'V' })).estado, 400);
  assert.equal((await api('9003', 'PUT', '/api/pc/indicadores/epm', { valor: '4' })).estado, 400, 'o EPM é uma decisão');
  assert.equal((await api('9003', 'PUT', '/api/pc/indicadores/xpto', { valor: '1' })).estado, 400);
  assert.equal((await api('1101', 'PUT', '/api/pc/indicadores/epe', { valor: 'I' })).estado, 403);

  const cargos = (await api('1101', 'GET', '/api/pc/cargos')).corpo.cargos;
  for (const c of cargos) {
    assert.ok(c.titulo && c.base_legal && Array.isArray(c.competencias) && Array.isArray(c.ocupantes));
  }
  assert.ok(cargos.find((c) => c.perfil === 'presidente').ocupantes.some((o) => o.id === id['9000']));
  assert.ok(cargos.find((c) => c.perfil === 'coordenador_pc').ocupantes.some((o) => o.id === id['9002']));
  assert.ok(cargos.find((c) => c.perfil === 'tecnico_pc').ocupantes.some((o) => o.id === id['9003']));

  // Valores herdados de Object (constructor, toString, name...) não são indicadores nem valores válidos.
  assert.equal((await api('9003', 'PUT', '/api/pc/indicadores/constructor', { valor: 'name' })).estado, 400);
  assert.equal((await api('9003', 'PUT', '/api/pc/indicadores/epe', { valor: 'toString' })).estado, 400);
  assert.equal((await api('9003', 'POST', '/api/pc/alertas', { ...AVISO, nivel: 'constructor' })).estado, 400);
  assert.equal((await api('9003', 'POST', '/api/pc/alertas', { ...AVISO, tipo_risco: 'toString' })).estado, 400);
  assert.equal((await api('9003', 'POST', '/api/pc/avisos-meteo', { ...aviso, parametro: 'constructor' })).estado, 400);
  assert.equal((await evento('9000', 'constructor')).estado, 400);
  // Avisos meteorológicos introduzidos à mão ficam marcados como simulados.
  r = await api('9003', 'POST', '/api/pc/avisos-meteo', { ...aviso, descricao: 'Chuva forte.' });
  assert.equal(r.corpo.descricao, 'SIMULADO — Chuva forte.');

  const contactos = (await api('1101', 'GET', '/api/pc/contactos')).corpo.contactos;
  assert.ok(contactos.length >= 1);
  assert.ok(contactos.every((c) => c.entidade && c.tipo));

  const riscos = Object.keys((await s.api(null, 'GET', '/api/constantes')).corpo.riscos);
  const modelos = (await api('1101', 'GET', '/api/pc/modelos')).corpo.modelos;
  assert.ok(Object.keys(modelos).length >= 1);
  for (const [risco, modelo] of Object.entries(modelos)) {
    assert.ok(riscos.includes(risco), `risco ${risco}`);
    assert.ok(modelo.titulo && modelo.mensagem);
  }
});
