// =====================================================================
// Testes das rotas /api/ocorrencias (servidor real num processo separado).
// Usam só as personas da demonstração (números fixos na spec 05 §6), siglas
// reais e as ocorrências criadas aqui — continuam válidos se a semente mudar.
// Correr com: npm test
// =====================================================================
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciarServidor } from './ajuda.js';

let s;
const tokens = {};     // número mecanográfico → token
const ids = {};        // número mecanográfico → id do funcionário
let unidades = {};     // sigla → id
let listaUnidades = []; // linhas de GET /api/unidades

// Personas usadas (número, perfil/aba, senha de demonstração).
const CONTAS = [
  ['1101', 'trabalhador', 'trab123'],            // GM — regista queixas
  ['1100', 'coordenador_gabinete', 'chefe123'],  // coordenadora do GM
  ['5001', 'direcao_smas', 'chefe123'],          // chefe da DTRAS (SMAS)
  ['5011', 'trabalhador', 'trab123'],            // canalizador (SMCRADARU)
  ['5012', 'trabalhador', 'trab123'],            // cabouqueiro (SMCRADARU)
  ['8000', 'chefe_divisao', 'chefe123'],         // chefe da DOSUAQV
  ['8030', 'chefe_unidade', 'unidade123'],       // chefe da UMOM
  ['8031', 'trabalhador', 'trab123'],            // engenheira de obra (UMOM)
  ['7011', 'trabalhador', 'trab123'],            // engenheiro da UMAU (sem relação com estas queixas)
  ['9000', 'presidente', 'presidente123']        // Presidente (visão global)
];

const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

before(async () => {
  s = await iniciarServidor();
  for (const [numero, perfil, senha] of CONTAS) {
    const r = await s.login(numero, perfil, senha);
    assert.equal(r.estado, 200, `login de ${numero}: ${JSON.stringify(r.corpo)}`);
    tokens[numero] = r.token;
    ids[numero] = r.utilizador.id;
  }
  const { corpo } = await s.api(tokens['1101'], 'GET', '/api/unidades');
  listaUnidades = corpo.unidades;
  unidades = Object.fromEntries(corpo.unidades.map((u) => [u.sigla, u.id]));
});
after(async () => { await s?.parar(); });

// ---------------------------------------------------------------------
// Ajudas
// ---------------------------------------------------------------------
const get = (numero, caminho) => s.api(tokens[numero], 'GET', caminho);
const post = (numero, caminho, corpo = {}) => s.api(tokens[numero], 'POST', caminho, corpo);

// GET /api/ocorrencias?... (falha o teste se não for 200)
async function lista(numero, query = '') {
  const r = await get(numero, `/api/ocorrencias${query}`);
  assert.equal(r.estado, 200, JSON.stringify(r.corpo));
  return r.corpo;
}
const comId = (corpo, id) => corpo.ocorrencias.find((o) => o.id === id);
const soma = (contagens) => Object.values(contagens).reduce((a, b) => a + b, 0);

// Ids da unidade e de todas as que estão abaixo dela (ex.: DTRAS → SMCRADARU...).
function descendentes(sigla) {
  const ids = new Set([unidades[sigla]]);
  let cresceu = true;
  while (cresceu) {
    cresceu = false;
    for (const u of listaUnidades) {
      if (ids.has(u.unidade_mae_id) && !ids.has(u.id)) { ids.add(u.id); cresceu = true; }
    }
  }
  return ids;
}

// Executa uma ação e confirma o código HTTP; devolve o corpo.
async function acao(numero, id, caminho, corpo, estadoEsperado = 200) {
  const r = await post(numero, `/api/ocorrencias/${id}/${caminho}`, corpo);
  assert.equal(r.estado, estadoEsperado, `${caminho} por ${numero}: ${JSON.stringify(r.corpo)}`);
  return r.corpo;
}

function dadosQueixa(extra = {}) {
  return {
    assunto: 'Fuga de água no passeio', descricao: 'Água a sair junto ao lancil.', morada: 'Rua de Teste, 10',
    freguesia: 'Montijo e Afonsoeiro', prioridade: 'alta', canal: 'portal_queixa',
    municipe_nome: 'Munícipe de Teste', municipe_contacto: '910 000 000', ...extra
  };
}

async function novaQueixa(extra = {}) {
  const r = await post('1101', '/api/ocorrencias', dadosQueixa(extra));
  assert.equal(r.estado, 201, JSON.stringify(r.corpo));
  return r.corpo;
}

// Ocorrências partilhadas entre os testes (correm por ordem).
let registada;    // queixa só registada no GM
let principal;    // queixa encaminhada à DTRAS (fluxo completo)
let reencaminhada; // queixa DTRAS → UMOM

// ---------------------------------------------------------------------
// Testes
// ---------------------------------------------------------------------
test('GM regista uma queixa (registada): aparece na triagem e no acompanhamento', async () => {
  registada = await novaQueixa({ assunto: 'Válvula partida junto à escola' });
  assert.match(registada.numero, /^OC-\d{4}-\d{4}$/);
  assert.equal(registada.tipo, 'queixa');
  assert.equal(registada.estado, 'registada');
  assert.equal(registada.unidade_origem.sigla, 'GM');
  assert.equal(registada.unidade_atual.sigla, 'GM');
  assert.ok(registada.acoes_permitidas.includes('encaminhar'));

  const triagem = await lista('1101'); // trabalhador do GM → triagem por omissão
  assert.equal(triagem.vista, 'triagem');
  assert.ok(comId(triagem, registada.id));
  assert.ok(triagem.ocorrencias.every((o) => o.estado === 'registada'));
  assert.ok(triagem.contagens.registada >= 1);
  assert.deepEqual(Object.keys(triagem.contagens),
    ['registada', 'encaminhada', 'atribuida', 'em_curso', 'em_espera', 'resolvida', 'encerrada', 'arquivada']);

  assert.ok(comId(await lista('1101', '?vista=acompanhamento'), registada.id));
  assert.equal(comId(await lista('1101', '?vista=tarefas'), registada.id), undefined);

  const caixaCoord = await lista('1100'); // coordenadora do GM: chefe → caixa de entrada
  assert.equal(caixaCoord.vista, 'caixa');
  assert.ok(comId(caixaCoord, registada.id));

  // Validações e permissões na criação.
  assert.equal((await post('5011', '/api/ocorrencias', dadosQueixa())).estado, 403, 'um trabalhador sem atendimento não regista');
  assert.equal((await post('1101', '/api/ocorrencias', { descricao: 'sem assunto' })).estado, 400);
  assert.equal((await post('1101', '/api/ocorrencias', dadosQueixa({ freguesia: 'Lisboa' }))).estado, 400);
});

test('registar e encaminhar para a DTRAS: o chefe 5001 vê-a na caixa e envia a equipa', async () => {
  principal = await novaQueixa({ unidade_destino_id: unidades.DTRAS, mensagem: 'Competência dos SMAS.' });
  assert.equal(principal.estado, 'encaminhada');
  assert.equal(principal.unidade_atual.sigla, 'DTRAS');
  assert.deepEqual(principal.historico.map((h) => h.acao), ['criada', 'encaminhada']);

  assert.equal(comId(await lista('1101', '?vista=triagem'), principal.id), undefined, 'já saiu da triagem');
  const acompanhamento = await lista('1101', '?vista=acompanhamento');
  assert.equal(comId(acompanhamento, principal.id).unidade_atual_sigla, 'DTRAS');

  const caixa = await lista('5001');
  assert.equal(caixa.vista, 'caixa');
  const resumo = comId(caixa, principal.id);
  assert.ok(resumo, 'a queixa está na caixa de entrada do chefe da DTRAS');
  assert.equal(resumo.unidade_origem_sigla, 'GM');

  await acao('5001', principal.id, 'equipa', { funcionario_ids: [ids['1101']] }, 400); // não é da unidade
  await acao('1101', principal.id, 'equipa', { funcionario_ids: [ids['5011']] }, 403); // não é chefe
  const d = await acao('5001', principal.id, 'equipa', { funcionario_ids: [ids['5011'], ids['5012']], instrucoes: 'Isolar a conduta.' });
  assert.equal(d.estado, 'atribuida');
  assert.equal(d.equipa_total, 2);
});

test('tarefas do trabalhador: visto_em, progresso de ambos → resolvida → encerrada', async () => {
  const tarefas = await lista('5011'); // trabalhador → as minhas tarefas por omissão
  assert.equal(tarefas.vista, 'tarefas');
  const minha = comId(tarefas, principal.id);
  assert.ok(minha, 'a tarefa aparece na lista do canalizador');
  assert.deepEqual(minha.minha_participacao, { estado: 'notificado', ativo: 1, visto_em: null });

  // Abrir o detalhe regista "visto_em" (só para quem abriu).
  const r = await get('5011', `/api/ocorrencias/${principal.id}`);
  assert.equal(r.estado, 200);
  assert.ok(r.corpo.minha_participacao.visto_em);
  assert.ok(r.corpo.equipa.find((m) => m.funcionario_id === ids['5011']).visto_em);
  assert.equal(r.corpo.equipa.find((m) => m.funcionario_id === ids['5012']).visto_em, null);
  assert.ok(r.corpo.acoes_permitidas.includes('progresso'));
  assert.ok(comId(await lista('5011', '?vista=tarefas'), principal.id).minha_participacao.visto_em);

  let d = await acao('5011', principal.id, 'progresso', { estado: 'a_caminho' });
  assert.equal(d.estado, 'atribuida');
  d = await acao('5011', principal.id, 'progresso', { estado: 'no_local', mensagem: 'Cheguei.' });
  assert.equal(d.estado, 'em_curso');
  await acao('5011', principal.id, 'progresso', { estado: 'no_local' }, 409); // passo repetido
  d = await acao('5011', principal.id, 'progresso', { estado: 'concluido', mensagem: 'Conduta reparada.' });
  assert.equal(d.estado, 'em_curso', 'ainda falta o colega');
  assert.equal(d.equipa_concluidos, 1);
  await acao('5011', principal.id, 'progresso', { estado: 'concluido' }, 403); // já concluiu a sua parte

  for (const passo of ['a_caminho', 'no_local', 'concluido']) {
    d = await acao('5012', principal.id, 'progresso', { estado: passo });
  }
  assert.equal(d.estado, 'resolvida');

  // As resolvidas continuam nas tarefas durante 24 h.
  assert.equal(comId(await lista('5011', '?vista=tarefas'), principal.id).minha_participacao.estado, 'concluido');

  // Ação válida mas no estado errado → 409.
  const errada = await post('5001', `/api/ocorrencias/${principal.id}/resolver`, {});
  assert.equal(errada.estado, 409);
  assert.equal(errada.corpo.erro, 'Esta ação não é possível no estado atual.');

  await acao('5001', principal.id, 'encerrar', {}, 400); // as queixas exigem resposta ao munícipe
  d = await acao('5001', principal.id, 'encerrar', { resposta_municipe: 'A conduta foi reparada. Obrigado pelo aviso.' });
  assert.equal(d.estado, 'encerrada');
  assert.equal(d.resposta_municipe, 'A conduta foi reparada. Obrigado pelo aviso.');
  assert.ok(d.encerrada_em);
  await acao('5001', principal.id, 'encerrar', { resposta_municipe: 'outra vez' }, 409);

  assert.equal(comId(await lista('5011', '?vista=tarefas'), principal.id), undefined, 'encerrada sai das tarefas');
  assert.equal(comId(await lista('5001', '?vista=caixa'), principal.id), undefined, 'encerrada sai da caixa');
  assert.ok(comId(await lista('5001', '?vista=todas'), principal.id));
});

test('reencaminhar DTRAS → UMOM: os chefes da UMOM/DOSUAQV veem-na; quem não tem relação recebe 403', async () => {
  reencaminhada = await novaQueixa({
    assunto: 'Buraco na via após reparação', unidade_destino_id: unidades.DTRAS, prioridade: 'normal', morada: 'Avenida de Teste, 3'
  });
  const d = await acao('5001', reencaminhada.id, 'encaminhar', { unidade_id: unidades.UMOM, mensagem: 'Reposição do pavimento é da UMOM.' });
  assert.equal(d.estado, 'encaminhada');
  assert.equal(d.unidade_atual.sigla, 'UMOM');
  const passo = d.historico.at(-1);
  assert.equal(passo.acao, 'encaminhada');
  assert.equal(passo.unidade_de_sigla, 'DTRAS');
  assert.equal(passo.unidade_para_sigla, 'UMOM');

  assert.ok(comId(await lista('8030'), reencaminhada.id), 'caixa do chefe da UMOM');
  assert.ok(comId(await lista('8000'), reencaminhada.id), 'caixa do chefe da DOSUAQV (gere a UMOM)');
  const umom = await get('8030', `/api/ocorrencias/${reencaminhada.id}`);
  assert.equal(umom.estado, 200);
  assert.ok(umom.corpo.acoes_permitidas.includes('enviar_equipa'));

  // A DTRAS continua a poder consultar (passou por lá), mas já não é da sua caixa.
  const dtras = await get('5001', `/api/ocorrencias/${reencaminhada.id}`);
  assert.equal(dtras.estado, 200);
  assert.ok(!dtras.corpo.acoes_permitidas.includes('enviar_equipa'));
  assert.equal(comId(await lista('5001', '?vista=caixa'), reencaminhada.id), undefined);
  assert.ok(comId(await lista('5001', '?vista=todas'), reencaminhada.id));

  // Sem relação com a ocorrência: 403 no detalhe e ausente das listas.
  const alheio = await get('7011', `/api/ocorrencias/${reencaminhada.id}`);
  assert.equal(alheio.estado, 403);
  assert.equal(comId(await lista('7011', '?vista=todas'), reencaminhada.id), undefined);
  await acao('7011', reencaminhada.id, 'notas', { mensagem: 'intrusão' }, 403);

  // Visão global: o Presidente vê tudo.
  assert.ok(comId(await lista('9000', '?vista=todas'), reencaminhada.id));
  assert.equal((await get('9000', `/api/ocorrencias/${reencaminhada.id}`)).estado, 200);

  // Estado errado para a ação → 409; equipa: enviar e retirar uma pessoa.
  await acao('8030', reencaminhada.id, 'resolver', {}, 409);
  let e = await acao('8030', reencaminhada.id, 'equipa', { funcionario_ids: [ids['8031']] });
  assert.equal(e.equipa_total, 1);
  const semId = await s.api(tokens['8030'], 'DELETE', `/api/ocorrencias/${reencaminhada.id}/equipa/abc`);
  assert.equal(semId.estado, 400);
  const naoMembro = await s.api(tokens['8030'], 'DELETE', `/api/ocorrencias/${reencaminhada.id}/equipa/${ids['5011']}`);
  assert.equal(naoMembro.estado, 404);
  const retirar = await s.api(tokens['8031'], 'DELETE', `/api/ocorrencias/${reencaminhada.id}/equipa/${ids['8031']}`);
  assert.equal(retirar.estado, 403, 'só o chefe retira pessoas da equipa');
  const r = await s.api(tokens['8030'], 'DELETE', `/api/ocorrencias/${reencaminhada.id}/equipa/${ids['8031']}`);
  assert.equal(r.estado, 200);
  e = r.corpo;
  assert.equal(e.equipa_total, 0);
  assert.equal(e.estado, 'encaminhada', 'sem ninguém na equipa, volta à decisão da chefia');
  assert.equal(e.historico.at(-1).acao, 'membro_removido');
  assert.equal(e.equipa.find((m) => m.funcionario_id === ids['8031']).ativo, 0);
});

test('fotografia: envio em data URL e ficheiro servido em /uploads', async () => {
  const d = await acao('8030', reencaminhada.id, 'anexos', { imagem: `data:image/png;base64,${PNG_1X1}`, legenda: 'Buraco visto de perto' });
  assert.equal(d.anexos.length, 1);
  const anexo = d.anexos[0];
  assert.match(anexo.url, /^\/uploads\/ocorrencias\/[0-9a-f-]{36}\.png$/);
  assert.equal(anexo.legenda, 'Buraco visto de perto');
  assert.equal(d.historico.at(-1).acao, 'anexo');

  const ficheiro = await fetch(`${s.url}${anexo.url}`);
  assert.equal(ficheiro.status, 200);
  assert.equal(ficheiro.headers.get('content-type'), 'image/png');
  assert.equal(Buffer.from(await ficheiro.arrayBuffer()).length, Buffer.from(PNG_1X1, 'base64').length);

  await acao('8030', reencaminhada.id, 'anexos', { imagem: Buffer.from('não sou uma imagem').toString('base64') }, 400);
  await acao('8030', reencaminhada.id, 'anexos', {}, 400);
  await acao('7011', reencaminhada.id, 'anexos', { imagem: PNG_1X1 }, 403);

  const nota = await acao('1101', reencaminhada.id, 'notas', { mensagem: 'O munícipe voltou a ligar.' });
  assert.equal(nota.historico.at(-1).acao, 'nota');
  await acao('1101', reencaminhada.id, 'notas', {}, 400);
});

test('filtros: q sem acentos, estado em lista, prioridade, tipo, unidade_id e limite', async () => {
  const candeeiro = await novaQueixa({ assunto: 'Candeeiro apagado na Praça da República', prioridade: 'urgente', morada: 'Praça da República' });

  // Pesquisa: sem acentos, sem distinguir maiúsculas, também pelo número e pelo nome do munícipe.
  for (const q of ['praca da republica', 'PRAÇA DA REPÚBLICA', 'candeeiro']) {
    const r = await lista('1101', `?vista=acompanhamento&q=${encodeURIComponent(q)}`);
    assert.ok(comId(r, candeeiro.id), `pesquisa «${q}»`);
    assert.ok(!comId(r, registada.id), `«${q}» não deve encontrar a válvula`);
  }
  const porNumero = await lista('1101', `?vista=acompanhamento&q=${encodeURIComponent(candeeiro.numero)}`);
  assert.deepEqual(porNumero.ocorrencias.map((o) => o.id), [candeeiro.id]);
  assert.ok(comId(await lista('1101', `?vista=acompanhamento&q=${encodeURIComponent('munícipe de teste')}`), candeeiro.id));
  assert.equal((await lista('1101', '?vista=acompanhamento&q=%25%25%25')).ocorrencias.length, 0, '% é procurado à letra');

  // Estado (lista separada por vírgulas): as contagens ignoram o filtro de estado.
  const todas = await lista('1101', '?vista=acompanhamento&limite=500');
  const filtrada = await lista('1101', '?vista=acompanhamento&estado=registada,encaminhada&limite=500');
  assert.ok(comId(filtrada, registada.id) && comId(filtrada, candeeiro.id) && comId(filtrada, reencaminhada.id));
  assert.ok(filtrada.ocorrencias.every((o) => ['registada', 'encaminhada'].includes(o.estado)));
  assert.deepEqual(filtrada.contagens, todas.contagens);
  assert.ok(filtrada.contagens.encerrada >= 1, 'a queixa encerrada conta, apesar do filtro');
  assert.equal(soma(todas.contagens), todas.ocorrencias.length);
  assert.equal((await get('1101', '/api/ocorrencias?estado=voar')).estado, 400);

  // Prioridade e tipo.
  const urgentes = await lista('1101', '?vista=acompanhamento&prioridade=urgente');
  assert.ok(comId(urgentes, candeeiro.id));
  assert.ok(urgentes.ocorrencias.every((o) => o.prioridade === 'urgente'));
  assert.ok(soma(urgentes.contagens) < soma(todas.contagens), 'as contagens respeitam os outros filtros');
  const queixas = await lista('9000', '?vista=todas&tipo=queixa');
  assert.ok(queixas.ocorrencias.length >= 4 && queixas.ocorrencias.every((o) => o.tipo === 'queixa'));
  assert.equal((await get('9000', '/api/ocorrencias?vista=todas&tipo=inventado')).estado, 400);

  // Unidade: só a própria ou as que chefia (com as subunidades); visão global → qualquer uma.
  const dtras = await lista('5001', `?vista=todas&unidade_id=${unidades.DTRAS}`);
  assert.ok(dtras.ocorrencias.length >= 1);
  const daDtras = descendentes('DTRAS');
  assert.ok(dtras.ocorrencias.every((o) => daDtras.has(o.unidade_atual_id)));
  assert.ok(!comId(dtras, reencaminhada.id), 'a que foi para a UMOM não aparece no filtro DTRAS');
  assert.equal((await get('5001', `/api/ocorrencias?vista=todas&unidade_id=${unidades.UMOM}`)).estado, 403);
  assert.equal((await get('5001', '/api/ocorrencias?unidade_id=abc')).estado, 400);
  const umomGlobal = await lista('9000', `?vista=todas&unidade_id=${unidades.UMOM}`);
  assert.ok(comId(umomGlobal, reencaminhada.id));
  assert.ok(umomGlobal.ocorrencias.every((o) => o.unidade_atual_sigla === 'UMOM'));

  // Limite.
  assert.equal((await lista('9000', '?vista=todas&limite=1')).ocorrencias.length, 1);
  assert.equal((await get('9000', '/api/ocorrencias?vista=inventada')).estado, 400);
});

test('vistas por omissão e vistas sem conteúdo para quem não tem esse papel', async () => {
  const esperadas = { 1101: 'triagem', 1100: 'caixa', 5001: 'caixa', 5011: 'tarefas', 7011: 'tarefas', 8030: 'caixa', 9000: 'caixa' };
  for (const [numero, vista] of Object.entries(esperadas)) {
    assert.equal((await lista(numero)).vista, vista, `vista por omissão de ${numero}`);
  }
  const caixaTrabalhador = await lista('5011', '?vista=caixa');
  assert.equal(caixaTrabalhador.ocorrencias.length, 0);
  assert.equal(soma(caixaTrabalhador.contagens), 0);
  assert.equal((await lista('5001', '?vista=triagem')).ocorrencias.length, 0, 'a DTRAS não faz triagem');
  assert.equal((await lista('7011', '?vista=acompanhamento')).ocorrencias.length, 0);

  // Resumo com os campos da spec 02 §6.4.
  const r = comId(await lista('5011', '?vista=todas'), principal.id);
  for (const campo of ['id', 'numero', 'tipo', 'assunto', 'categoria_id', 'categoria_nome', 'categoria_grupo', 'prioridade', 'estado',
    'morada', 'freguesia', 'latitude', 'longitude', 'unidade_atual_id', 'unidade_atual_sigla', 'unidade_origem_id',
    'unidade_origem_sigla', 'criada_em', 'atualizada_em', 'previsao_conclusao', 'data_agendada', 'obra_id', 'equipa_total',
    'equipa_concluidos', 'minha_participacao']) {
    assert.ok(campo in r, `falta «${campo}» no resumo`);
  }
});

test('visibilidade: tudo o que aparece em "todas" pode ser aberto, e só isso', async () => {
  // A lista do Presidente (visão global) tem todas as ocorrências do município.
  const global = (await lista('9000', '?vista=todas&limite=500')).ocorrencias;
  for (const numero of ['1101', '5001', '5011', '7011', '8030']) {
    const { ocorrencias, contagens } = await lista(numero, '?vista=todas&limite=500');
    assert.equal(soma(contagens), ocorrencias.length);
    assert.ok(ocorrencias.length < global.length, `${numero} não vê tudo`);
    // O filtro SQL das listas e a verificação do detalhe (podeVerOcorrencia) têm de concordar nos dois sentidos.
    const visiveis = new Set(ocorrencias.map((o) => o.id));
    for (const o of global) {
      const r = await get(numero, `/api/ocorrencias/${o.id}`);
      assert.equal(r.estado, visiveis.has(o.id) ? 200 : 403, `${numero} / ${o.numero}`);
    }
  }
});

test('categorias, ids inválidos e ocorrências inexistentes', async () => {
  const r = await get('1101', '/api/ocorrencias/categorias');
  assert.equal(r.estado, 200);
  assert.ok(r.corpo.categorias.length >= 1);
  for (const c of r.corpo.categorias) {
    for (const campo of ['id', 'grupo', 'nome', 'unidade_sugerida_id', 'unidade_sugerida_sigla', 'prioridade_sugerida', 'entidade_externa']) {
      assert.ok(campo in c, `falta «${campo}» na categoria`);
    }
    if (c.unidade_sugerida_id) assert.equal(c.unidade_sugerida_sigla, Object.keys(unidades).find((sg) => unidades[sg] === c.unidade_sugerida_id));
  }

  // Criar com categoria: a prioridade sugerida é usada quando não vem prioridade.
  const categoria = r.corpo.categorias[0];
  const comCategoria = await post('1101', '/api/ocorrencias', dadosQueixa({ categoria_id: categoria.id, prioridade: undefined }));
  assert.equal(comCategoria.estado, 201);
  assert.equal(comCategoria.corpo.categoria_nome, categoria.nome);
  assert.equal(comCategoria.corpo.prioridade, categoria.prioridade_sugerida);

  assert.equal((await get('1101', '/api/ocorrencias/abc')).estado, 404);
  assert.equal((await get('1101', '/api/ocorrencias/999999')).estado, 404);
  assert.equal((await post('1101', '/api/ocorrencias/abc/notas', { mensagem: 'x' })).estado, 404);
  assert.equal((await post('1101', '/api/ocorrencias/999999/encaminhar', { unidade_id: unidades.DTRAS })).estado, 404);
  assert.equal((await s.api(null, 'GET', '/api/ocorrencias')).estado, 401, 'exige sessão');
});
