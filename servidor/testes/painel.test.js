// =====================================================================
// Testes de GET /api/painel (servidor real num processo separado).
// Confirmam a forma da resposta para cada perfil e que os números batem
// certo com as listas de /api/ocorrencias. Os dados de proteção civil e de
// obras usados nas verificações são escritos aqui diretamente na base de
// dados temporária do servidor de teste (não dependem da semente). As datas
// e horas calculadas aqui (hoje(), agora(), horaAtual()) vêm do relógio fixo
// dos testes, o mesmo do servidor (AGORA_TESTES, em ajuda.js).
// Correr com: npm test
// =====================================================================
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { iniciarServidor } from './ajuda.js';
import { agora, hoje, somarDias, horaAtual } from '../src/utils.js';

let s;
let bd;                // ligação direta à base de dados do servidor de teste
const tokens = {};
const utilizadores = {};
let unidades = {};

const CONTAS = [
  ['1101', 'trabalhador', 'trab123'],      // recetor (GM)
  ['5001', 'direcao_smas', 'chefe123'],    // chefe (DTRAS)
  ['5011', 'trabalhador', 'trab123'],      // trabalhador (SMCRADARU)
  ['8000', 'chefe_divisao', 'chefe123'],   // acesso às obras (DOSUAQV)
  ['9000', 'presidente', 'presidente123']  // visão global
];

before(async () => {
  s = await iniciarServidor();
  for (const [numero, perfil, senha] of CONTAS) {
    const r = await s.login(numero, perfil, senha);
    assert.equal(r.estado, 200, `login de ${numero}`);
    tokens[numero] = r.token;
    utilizadores[numero] = r.utilizador;
  }
  const { corpo } = await s.api(tokens['1101'], 'GET', '/api/unidades');
  unidades = Object.fromEntries(corpo.unidades.map((u) => [u.sigla, u.id]));
  bd = new DatabaseSync(path.join(s.pasta, 'teste.sqlite'));
  bd.exec('PRAGMA busy_timeout = 5000');
});
after(async () => {
  bd?.close();
  await s?.parar();
});

// ---------------------------------------------------------------------
// Ajudas
// ---------------------------------------------------------------------
async function painel(numero) {
  const r = await s.api(tokens[numero], 'GET', '/api/painel');
  assert.equal(r.estado, 200, JSON.stringify(r.corpo));
  return r.corpo;
}
async function lista(numero, query) {
  const r = await s.api(tokens[numero], 'GET', `/api/ocorrencias${query}`);
  assert.equal(r.estado, 200, JSON.stringify(r.corpo));
  return r.corpo;
}
const soma = (contagens) => Object.values(contagens).reduce((a, b) => a + b, 0);
const abertas = (contagens) => soma(contagens) - contagens.encerrada - contagens.arquivada;

async function novaQueixa(extra = {}) {
  const r = await s.api(tokens['1101'], 'POST', '/api/ocorrencias', {
    assunto: 'Tampa de saneamento solta', descricao: 'Faz barulho quando os carros passam.', morada: 'Rua de Teste, 7',
    freguesia: 'Montijo e Afonsoeiro', prioridade: 'normal', canal: 'telefone', ...extra
  });
  assert.equal(r.estado, 201, JSON.stringify(r.corpo));
  return r.corpo;
}

// Forma comum a todos os perfis.
function verificarForma(p) {
  assert.deepEqual(Object.keys(p).sort(),
    ['alertas_ativos', 'equipa', 'global', 'obras', 'ocorrencias', 'recentes', 'situacao_pc']);
  assert.deepEqual(Object.keys(p.ocorrencias).sort(), ['caixa', 'minhas_tarefas', 'por_estado', 'triagem', 'urgentes_abertas']);
  for (const chave of ['caixa', 'triagem', 'minhas_tarefas', 'urgentes_abertas']) assert.equal(typeof p.ocorrencias[chave], 'number');
  assert.equal(Object.keys(p.ocorrencias.por_estado).length, 8);
  assert.ok(Array.isArray(p.alertas_ativos));
  assert.equal(typeof p.situacao_pc.situacao_alerta, 'boolean');
  assert.equal(typeof p.situacao_pc.pmepc_ativo, 'boolean');
  assert.ok(Number.isInteger(p.situacao_pc.epm) && p.situacao_pc.epm >= 0 && p.situacao_pc.epm <= 4);
  assert.ok(Array.isArray(p.recentes) && p.recentes.length <= 6);
  for (let i = 1; i < p.recentes.length; i++) {
    assert.ok(p.recentes[i - 1].atualizada_em >= p.recentes[i].atualizada_em, 'recentes: mais recentes primeiro');
  }
  for (const r of p.recentes) assert.ok('numero' in r && 'estado' in r && 'minha_participacao' in r);
}

function verificarEquipa(equipa) {
  assert.deepEqual(Object.keys(equipa).sort(),
    ['ausentes', 'faltas_injustificadas', 'justificacoes_pendentes', 'no_terreno', 'presentes', 'sem_registo', 'total']);
  for (const v of Object.values(equipa)) assert.ok(Number.isInteger(v) && v >= 0);
  assert.equal(equipa.total, equipa.presentes + equipa.ausentes + equipa.sem_registo);
  assert.ok(equipa.no_terreno <= equipa.presentes);
  assert.ok(equipa.faltas_injustificadas <= equipa.ausentes);
}

function verificarObras(obras) {
  assert.deepEqual(Object.keys(obras).sort(), ['aguarda_vistoria', 'atrasadas', 'concluidas_ano', 'em_curso']);
  for (const v of Object.values(obras)) assert.ok(Number.isInteger(v) && v >= 0);
}

let tarefa; // queixa encaminhada à DTRAS com o 5011 na equipa

// ---------------------------------------------------------------------
// Testes
// ---------------------------------------------------------------------
test('chefe (5001): caixa igual à lista, equipa de hoje e "no terreno"', async () => {
  tarefa = await novaQueixa({ unidade_destino_id: unidades.DTRAS, prioridade: 'urgente' });
  let p = await painel('5001');
  verificarForma(p);
  const caixa = await lista('5001', '?vista=caixa&limite=500');
  assert.ok(p.ocorrencias.caixa >= 1);
  assert.equal(p.ocorrencias.caixa, soma(caixa.contagens));
  assert.equal(p.ocorrencias.triagem, 0, 'a DTRAS não faz triagem');
  assert.deepEqual(p.ocorrencias.por_estado, (await lista('5001', '?vista=todas&limite=1')).contagens);
  const urgentes = await lista('5001', '?vista=todas&prioridade=urgente&limite=1');
  assert.equal(p.ocorrencias.urgentes_abertas, abertas(urgentes.contagens));
  assert.ok(p.ocorrencias.urgentes_abertas >= 1);

  verificarEquipa(p.equipa);
  assert.ok(p.equipa.total >= 4, 'a DTRAS inclui as pessoas da SMCRADARU');
  if (horaAtual() >= '08:45') assert.ok(p.equipa.presentes >= 4, 'as personas da demonstração estão sempre ao serviço');
  assert.equal(p.global, null);
  assert.equal(p.obras === null, !utilizadores['5001'].permissoes.ver_obras);

  // Equipa enviada e o canalizador a caminho → conta como "no terreno".
  let r = await s.api(tokens['5001'], 'POST', `/api/ocorrencias/${tarefa.id}/equipa`, { funcionario_ids: [utilizadores['5011'].id] });
  assert.equal(r.estado, 200);
  r = await s.api(tokens['5011'], 'POST', `/api/ocorrencias/${tarefa.id}/progresso`, { estado: 'a_caminho' });
  assert.equal(r.estado, 200);
  const atualizadaEm = r.corpo.atualizada_em;
  p = await painel('5001');

  // Os números da equipa usam as mesmas "situações" da lista de membros da unidade.
  const { membros } = (await s.api(tokens['5001'], 'GET', `/api/unidades/${unidades.DTRAS}/membros`)).corpo;
  const contarMembros = (fn) => membros.filter(fn).length;
  assert.equal(p.equipa.total, membros.length);
  assert.equal(p.equipa.no_terreno, contarMembros((m) => m.situacao.codigo === 'no_terreno'));
  assert.equal(p.equipa.sem_registo, contarMembros((m) => m.registo === null));
  assert.equal(p.equipa.faltas_injustificadas, contarMembros((m) => m.registo?.estado === 'falta_injustificada'));
  const situacao5011 = membros.find((m) => m.id === utilizadores['5011'].id).situacao;
  assert.equal(situacao5011.codigo, 'no_terreno');
  assert.equal(situacao5011.ocorrencia_id, tarefa.id, 'a situação "no terreno" indica a tarefa (para a consola ligar a ela)');
  assert.equal(situacao5011.numero, tarefa.numero);
  assert.ok(p.equipa.no_terreno >= 1);
  // A ocorrência acabada de atualizar está nas recentes (a não ser que haja 6 ainda mais recentes).
  assert.ok(p.recentes.some((o) => o.id === tarefa.id) || p.recentes.every((o) => o.atualizada_em >= atualizadaEm));
});

test('trabalhador (5011): as minhas tarefas, sem equipa nem visão global', async () => {
  const p = await painel('5011');
  verificarForma(p);
  assert.equal(p.equipa, null);
  assert.equal(p.global, null);
  assert.equal(p.ocorrencias.caixa, 0);
  assert.equal(p.ocorrencias.triagem, 0);
  // Tarefas por fazer = as da lista "tarefas" em que ainda não concluí a minha parte.
  const tarefas = (await lista('5011', '?vista=tarefas&limite=500')).ocorrencias;
  const porFazer = tarefas.filter((o) => o.minha_participacao.estado !== 'concluido' && o.estado !== 'resolvida');
  assert.equal(p.ocorrencias.minhas_tarefas, porFazer.length);
  assert.ok(porFazer.some((o) => o.id === tarefa.id));
  // Uma só definição: o contador da lista (para o menu) é o mesmo número do painel.
  assert.equal((await lista('5011', '?vista=tarefas&limite=1')).tarefas_por_fazer, p.ocorrencias.minhas_tarefas);
  assert.equal((await lista('5011', '?vista=todas&limite=1')).tarefas_por_fazer, p.ocorrencias.minhas_tarefas);
  assert.equal(p.obras === null, !utilizadores['5011'].permissoes.ver_obras);
  if (p.obras) verificarObras(p.obras);
});

test('recetor (1101): triagem igual à lista e recentes visíveis', async () => {
  const nova = await novaQueixa({ assunto: 'Passadeira apagada' });
  const p = await painel('1101');
  verificarForma(p);
  assert.equal(p.equipa, null);
  assert.equal(p.global, null);
  assert.equal(p.obras === null, !utilizadores['1101'].permissoes.ver_obras);
  const triagem = await lista('1101', '?vista=triagem&limite=500');
  assert.ok(p.ocorrencias.triagem >= 1);
  assert.equal(p.ocorrencias.triagem, triagem.ocorrencias.length);
  assert.ok(triagem.ocorrencias.some((o) => o.id === nova.id));
  assert.equal(p.ocorrencias.minhas_tarefas, 0);
  for (const r of p.recentes) {
    assert.equal((await s.api(tokens['1101'], 'GET', `/api/ocorrencias/${r.id}`)).estado, 200, `recente ${r.numero} visível`);
  }
});

test('presidente (9000): bloco global por unidade de topo', async () => {
  const p = await painel('9000');
  verificarForma(p);
  assert.ok(p.global);
  const siglas = p.global.por_unidade.map((u) => u.sigla);
  for (const sigla of ['GM', 'DPTU', 'DOSUAQV', 'SMAS', 'SMPC']) assert.ok(siglas.includes(sigla), `falta ${sigla}`);
  for (const sigla of ['UMAU', 'UMOM', 'DTRAS', 'SMCRADARU']) assert.ok(!siglas.includes(sigla), `${sigla} não é de topo`);
  for (const u of p.global.por_unidade) {
    assert.deepEqual(Object.keys(u).sort(), ['abertas', 'id', 'nome', 'sigla', 'urgentes']);
    assert.ok(u.urgentes <= u.abertas);
  }
  assert.equal(p.global.total_abertas, p.global.por_unidade.reduce((a, u) => a + u.abertas, 0));
  const todas = await lista('9000', '?vista=todas&limite=1');
  assert.equal(p.global.total_abertas, abertas(todas.contagens));
  assert.deepEqual(p.ocorrencias.por_estado, todas.contagens);
  // A queixa urgente encaminhada à DTRAS conta nos SMAS.
  const smas = p.global.por_unidade.find((u) => u.sigla === 'SMAS');
  assert.ok(smas.abertas >= 1 && smas.urgentes >= 1);
  assert.ok(Number.isInteger(p.global.presentes_hoje));
  if (horaAtual() >= '08:45') assert.ok(p.global.presentes_hoje >= 5);
  verificarObras(p.obras); // a "Visão municipal" mostra também as obras
  verificarEquipa(p.equipa); // o Presidente chefia o SMPC
});

test('acesso às obras (8000): números das obras calculados a partir da tabela', async () => {
  assert.ok(utilizadores['8000'].permissoes.ver_obras);
  const antes = (await painel('8000')).obras;
  verificarObras(antes);

  // Três obras novas: uma em curso e atrasada, uma a aguardar vistoria e uma concluída este ano.
  const inserir = bd.prepare(
    `INSERT INTO obras (codigo, designacao, tipo, estado, percentagem, data_fim_prevista, data_conclusao, unidade_id, criada_em, atualizada_em)
     VALUES (?, ?, 'empreitada', ?, ?, ?, ?, ?, ?, ?)`
  );
  const umom = unidades.UMOM;
  inserir.run('TESTE-P1/2026', 'Obra atrasada de teste', 'em_curso', 50, somarDias(hoje(), -10), null, umom, agora(), agora());
  inserir.run('TESTE-P2/2026', 'Obra à espera de vistoria', 'aguarda_vistoria', 95, somarDias(hoje(), 30), null, umom, agora(), agora());
  inserir.run('TESTE-P3/2026', 'Obra concluída de teste', 'concluida', 100, somarDias(hoje(), -20), hoje(), umom, agora(), agora());

  const depois = (await painel('8000')).obras;
  assert.equal(depois.em_curso, antes.em_curso + 1);
  assert.equal(depois.aguarda_vistoria, antes.aguarda_vistoria + 1);
  assert.equal(depois.atrasadas, antes.atrasadas + 1, 'a concluída não conta como atrasada');
  assert.equal(depois.concluidas_ano, antes.concluidas_ano + 1);
});

test('proteção civil: alertas ativos (mais graves primeiro) e situação municipal', async () => {
  const presidente = utilizadores['9000'];
  const quando = `${hoje()} 23:59:59`;
  bd.prepare(
    `INSERT INTO alertas (codigo, tipo_aviso, nivel, tipo_risco, titulo, mensagem, medidas, freguesias, estado,
                          criado_por, criado_em, emitido_por, emitido_em, valido_ate)
     VALUES (?, 'acao', ?, 'cheia', ?, 'Mensagem de teste.', 'Medida 1', ?, ?, ?, ?, ?, ?, NULL)`
  ).run('AV-TESTE-901', 'vermelho', 'Cheia de teste', JSON.stringify(['Canha']), 'ativo', presidente.id, quando, presidente.id, quando);
  bd.prepare(
    `INSERT INTO alertas (codigo, tipo_aviso, nivel, tipo_risco, titulo, mensagem, freguesias, estado, criado_por, criado_em)
     VALUES ('AV-TESTE-902', 'preventivo', 'laranja', 'outro', 'Rascunho de teste', 'x', '["Todo o concelho"]', 'rascunho', ?, ?)`
  ).run(presidente.id, quando);

  const evento = bd.prepare('INSERT INTO pc_eventos (tipo, valor, mensagem, funcionario_id, criado_em) VALUES (?, ?, ?, ?, ?)');
  evento.run('declarar_situacao_alerta', null, 'Teste', presidente.id, quando);
  evento.run('ativar_pmepc', null, 'Teste', presidente.id, quando);
  bd.prepare(
    `INSERT INTO pc_indicadores (chave, valor, atualizado_por, atualizado_em) VALUES ('epm', '3', ?, ?)
     ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor`
  ).run(presidente.id, quando);

  for (const numero of ['1101', '5011']) { // todos veem os alertas e a situação
    const p = await painel(numero);
    const primeiro = p.alertas_ativos[0];
    assert.equal(primeiro.codigo, 'AV-TESTE-901');
    assert.deepEqual(primeiro.freguesias, ['Canha']);
    assert.equal(primeiro.emitido_por_nome, presidente.nome);
    assert.equal(primeiro.emitido_por_cargo, presidente.cargo);
    for (const campo of ['id', 'tipo_aviso', 'nivel', 'tipo_risco', 'titulo', 'mensagem', 'medidas', 'estado', 'criado_por_nome',
      'criado_em', 'emitido_em', 'valido_ate', 'terminado_em', 'terminado_por_nome']) {
      assert.ok(campo in primeiro, `falta «${campo}» no alerta`);
    }
    assert.ok(p.alertas_ativos.every((a) => a.estado === 'ativo'), 'os rascunhos não aparecem');
    assert.deepEqual(p.situacao_pc, { situacao_alerta: true, pmepc_ativo: true, epm: 3 });
  }

  // O evento mais recente de cada par é que conta (o id desempata eventos à mesma hora).
  evento.run('terminar_situacao_alerta', null, 'Teste', presidente.id, quando);
  bd.prepare("UPDATE alertas SET estado = 'terminado', terminado_por = ?, terminado_em = ? WHERE codigo = 'AV-TESTE-901'")
    .run(presidente.id, quando);
  const p = await painel('1101');
  assert.deepEqual(p.situacao_pc, { situacao_alerta: false, pmepc_ativo: true, epm: 3 });
  assert.ok(!p.alertas_ativos.some((a) => a.codigo === 'AV-TESTE-901'));
});

test('painel exige sessão', async () => {
  assert.equal((await s.api(null, 'GET', '/api/painel')).estado, 401);
});
