// =====================================================================
// Testes das obras (/api/obras) com o servidor real num processo separado.
// O passo "o engenheiro conclui a vistoria no telemóvel" é feito chamando
// diretamente o motor das ocorrências (servicos/ocorrencias.js) sobre a MESMA
// base de dados do servidor — assim este teste não depende das rotas das ocorrências.
// Personas (spec 05 §6): 7000 Chefe de Divisão DPTU · 7010 Chefe da UMAU · 7011/7012
// engenheiros da UMAU · 8030 Chefe da UMOM · 8031 engenheira da UMOM · 1101 GM · 5011 SMAS.
// =====================================================================
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { iniciarServidor } from './ajuda.js';
import { hoje, somarDias } from '../src/utils.js';

let s;
let ligacao;
let motor;
let permissoes;
const token = {};
const id = {};

before(async () => {
  s = await iniciarServidor();
  for (const [numero, perfil, senha] of [
    ['7000', 'chefe_divisao', 'chefe123'], ['7010', 'chefe_unidade', 'unidade123'], ['7011', 'trabalhador', 'trab123'],
    ['7012', 'trabalhador', 'trab123'], ['8030', 'chefe_unidade', 'unidade123'], ['8031', 'trabalhador', 'trab123'],
    ['1101', 'trabalhador', 'trab123'], ['5011', 'trabalhador', 'trab123']
  ]) {
    const r = await s.login(numero, perfil, senha);
    assert.equal(r.estado, 200, `login de ${numero}`);
    token[numero] = r.token;
    id[numero] = r.utilizador.id;
  }
  // Os módulos do servidor leem CMM_BD quando são importados: apontamos para a BD do servidor de teste.
  process.env.CMM_BD = path.join(s.pasta, 'teste.sqlite');
  process.env.CMM_UPLOADS = path.join(s.pasta, 'uploads');
  ligacao = await import('../src/bd/ligacao.js');
  ligacao.aplicarEsquema(); // só configura a ligação (as tabelas já existem)
  motor = await import('../src/servicos/ocorrencias.js');
  permissoes = await import('../src/servicos/permissoes.js');
});
after(async () => {
  ligacao?.db.close();
  await s?.parar();
});

const api = (numero, metodo, caminho, corpo) => s.api(token[numero], metodo, caminho, corpo);
const utilizador = (numero) => permissoes.construirUtilizador(
  ligacao.umaLinha('SELECT * FROM funcionarios WHERE numero_mecanografico = ?', numero));

async function notificacoes(numero) {
  return (await api(numero, 'GET', '/api/notificacoes?limite=200')).corpo.notificacoes;
}

test('acesso e lista: filtros por estado, grupo e tipo, contagens e totais', async () => {
  assert.equal((await api('1101', 'GET', '/api/obras')).estado, 403, 'o Gabinete do Munícipe não tem o módulo de obras');
  assert.equal((await api('5011', 'GET', '/api/obras')).estado, 200, 'os SMAS veem as obras');

  const constantes = (await s.api(null, 'GET', '/api/constantes')).corpo;
  const r = await api('8030', 'GET', '/api/obras');
  assert.equal(r.estado, 200);
  const { obras, contagens, totais } = r.corpo;
  assert.deepEqual(Object.keys(contagens.por_grupo), Object.keys(constantes.grupos_obra));
  assert.deepEqual(Object.keys(contagens.por_estado), Object.keys(constantes.estados_obra));
  assert.deepEqual(Object.keys(contagens.por_tipo), Object.keys(constantes.tipos_obra));
  for (const chave of ['total', 'valor_em_curso', 'atrasadas', 'concluidas_ano', 'em_curso', 'aguarda_vistoria']) {
    assert.ok(typeof totais[chave] === 'number', `totais.${chave}`);
  }
  assert.equal(totais.total, obras.length);
  assert.equal(Object.values(contagens.por_estado).reduce((a, b) => a + b, 0), obras.length);
  if (obras.length) {
    const o = obras[0];
    for (const campo of ['codigo', 'designacao', 'tipo', 'estado', 'unidade_sigla', 'percentagem', 'vistorias_pendentes', 'atrasada']) {
      assert.ok(campo in o, `campo ${campo}`);
    }
  }

  const grupo = (await api('8030', 'GET', '/api/obras?estado=grupo:parada')).corpo;
  assert.ok(grupo.obras.every((o) => ['suspensa', 'embargada'].includes(o.estado)));
  assert.equal(grupo.obras.length, contagens.por_grupo.parada);
  assert.deepEqual(grupo.contagens, contagens, 'as contagens ignoram o filtro de estado');
  const lista = (await api('8030', 'GET', '/api/obras?estado=em_curso,aguarda_vistoria')).corpo.obras;
  assert.equal(lista.length, contagens.por_estado.em_curso + contagens.por_estado.aguarda_vistoria);
  const emp = (await api('8030', 'GET', '/api/obras?tipo=empreitada')).corpo.obras;
  assert.ok(emp.every((o) => o.tipo === 'empreitada'));

  assert.equal((await api('8030', 'GET', '/api/obras?estado=grupo:inventado')).estado, 400);
  assert.equal((await api('8030', 'GET', '/api/obras?estado=xpto')).estado, 400);
  assert.equal((await api('8030', 'GET', '/api/obras?tipo=xpto')).estado, 400);
  assert.equal((await api('8030', 'GET', '/api/obras?freguesia=Lisboa')).estado, 400);
  assert.equal((await api('8030', 'GET', '/api/obras/999999')).estado, 404);
});

let obra; // obra particular criada pela chefe da UMAU (usada nos testes seguintes)

test('criar obra e atualizar: chefe da unidade sim, chefe de outra unidade 403', async () => {
  const dados = {
    tipo: 'particular', designacao: 'Moradia de teste — Rua do Teste, 1', estado: 'em_curso', freguesia: 'Canha',
    percentagem: 70, data_fim_prevista: somarDias(hoje(), -5), tecnico_id: id['7011'], entidade: 'Requerente (fictício)',
    valor: 150000
  };
  assert.equal((await api('5011', 'POST', '/api/obras', dados)).estado, 403);
  assert.equal((await api('7010', 'POST', '/api/obras', { ...dados, tecnico_id: id['8031'] })).estado, 400,
    'o técnico tem de ser de uma unidade gerida');
  assert.equal((await api('7010', 'POST', '/api/obras', { ...dados, designacao: '' })).estado, 400);
  assert.equal((await api('7010', 'POST', '/api/obras', { ...dados, percentagem: 150 })).estado, 400);

  let r = await api('7010', 'POST', '/api/obras', dados);
  assert.equal(r.estado, 201);
  obra = r.corpo;
  assert.match(obra.codigo, /^PROC-\d{2,}\/\d{4}$/);
  assert.equal(obra.unidade.sigla, 'UMAU');
  assert.equal(obra.freguesia, 'Canha');
  assert.ok(obra.latitude && obra.longitude, 'sem coordenadas usa o centro da freguesia');
  assert.equal(obra.atrasada, true);
  assert.equal(obra.tecnico.id, id['7011']);
  assert.deepEqual(obra.acoes_permitidas, ['editar', 'agendar_vistoria']);
  assert.equal(obra.historico.length, 1);
  assert.deepEqual(obra.vistorias, []);
  assert.ok((await notificacoes('7011')).some((n) => n.ref_tipo === 'obra' && n.ref_id === obra.id && n.titulo === `Nova obra atribuída: ${obra.codigo}`));
  assert.equal((await api('7010', 'POST', '/api/obras', { ...dados, codigo: obra.codigo })).estado, 409, 'código repetido');

  const pesquisa = (await api('7000', 'GET', `/api/obras?q=${encodeURIComponent('Rua do Teste')}&atrasadas=1`)).corpo;
  assert.deepEqual(pesquisa.obras.map((o) => o.id), [obra.id]);
  assert.ok(pesquisa.totais.atrasadas >= 1);

  // Outra unidade só consulta; o Chefe de Divisão da DPTU gere a UMAU.
  assert.deepEqual((await api('8030', 'GET', `/api/obras/${obra.id}`)).corpo.acoes_permitidas, []);
  assert.deepEqual((await api('7000', 'GET', `/api/obras/${obra.id}`)).corpo.acoes_permitidas, ['editar', 'agendar_vistoria']);
  assert.equal((await api('8030', 'PUT', `/api/obras/${obra.id}`, { percentagem: 80, mensagem: 'x' })).estado, 403);
  assert.equal((await api('7011', 'PUT', `/api/obras/${obra.id}`, { percentagem: 80, mensagem: 'x' })).estado, 403);

  assert.equal((await api('7010', 'PUT', `/api/obras/${obra.id}`, { percentagem: 80 })).estado, 400, 'mensagem obrigatória');
  assert.equal((await api('7010', 'PUT', `/api/obras/${obra.id}`, { estado: 'xpto', mensagem: 'x' })).estado, 400);
  assert.equal((await api('7010', 'PUT', `/api/obras/${obra.id}`, { percentagem: 101, mensagem: 'x' })).estado, 400);
  assert.equal((await api('7010', 'PUT', `/api/obras/${obra.id}`, { data_fim_prevista: '2026-02-30', mensagem: 'x' })).estado, 400);

  r = await api('7010', 'PUT', `/api/obras/${obra.id}`,
    { percentagem: 85, data_fim_prevista: somarDias(hoje(), 30), mensagem: 'Acabamentos interiores em curso.' });
  assert.equal(r.estado, 200);
  assert.equal(r.corpo.percentagem, 85);
  assert.equal(r.corpo.atrasada, false);
  const ultimo = r.corpo.historico.at(-1);
  assert.equal(ultimo.percentagem, 85);
  assert.equal(ultimo.estado, null, 'o estado não mudou');
  assert.match(ultimo.mensagem, /^Acabamentos interiores em curso\. \(Alterado: fim previsto\.\)$/);
  assert.ok((await notificacoes('7011')).some((n) => n.ref_id === obra.id && n.titulo === `Obra atualizada: ${obra.codigo}`),
    'o técnico responsável é notificado');
});

test('vistoria: engenheiros notificados, obra a aguardar vistoria e resultado aplicado à obra', async () => {
  const pedido = {
    tipo_vistoria: 'vistoria_utilizacao', data_agendada: `${somarDias(hoje(), 1)} 10:00`,
    funcionario_ids: [id['7011'], id['7012']], instrucoes: 'Levar o projeto aprovado.'
  };
  assert.equal((await api('8030', 'POST', `/api/obras/${obra.id}/vistorias`, pedido)).estado, 403, 'obra de outra unidade');
  assert.equal((await api('7010', 'POST', `/api/obras/${obra.id}/vistorias`, { ...pedido, tipo_vistoria: 'xpto' })).estado, 400);
  assert.equal((await api('7010', 'POST', `/api/obras/${obra.id}/vistorias`, { ...pedido, tipo_vistoria: 'constructor' })).estado, 400);
  const passado = await api('7010', 'POST', `/api/obras/${obra.id}/vistorias`, { ...pedido, data_agendada: `${somarDias(hoje(), -1)} 10:00` });
  assert.equal(passado.estado, 400);
  assert.equal(passado.corpo.erro, 'A data da vistoria não pode ser no passado.');
  // As vistorias não se criam pela rota das ocorrências (aí não havia verificação da unidade da obra).
  const pelaOcorrencia = await api('8030', 'POST', '/api/ocorrencias',
    { tipo: 'vistoria', obra_id: obra.id, assunto: 'x', descricao: 'y', ...pedido });
  assert.equal(pelaOcorrencia.estado, 400);
  assert.equal(pelaOcorrencia.corpo.erro, 'As vistorias agendam-se em /api/obras/:id/vistorias.');

  const r = await api('7010', 'POST', `/api/obras/${obra.id}/vistorias`, pedido);
  assert.equal(r.estado, 201);
  const { vistoria } = r.corpo;
  assert.match(vistoria.numero, /^VT-\d{4}-\d{4}$/);
  assert.equal(vistoria.estado, 'atribuida');
  assert.equal(r.corpo.obra.estado, 'aguarda_vistoria');
  assert.equal(r.corpo.obra.vistorias.length, 1);
  assert.equal(r.corpo.obra.vistorias[0].tipo_vistoria, 'vistoria_utilizacao');
  assert.equal(r.corpo.obra.vistorias[0].equipa.length, 2);
  assert.equal(r.corpo.obra.vistorias_pendentes, 1);

  for (const numero of ['7011', '7012']) {
    const tarefa = (await notificacoes(numero)).find((n) => n.ref_tipo === 'ocorrencia' && n.ref_id === vistoria.id);
    assert.ok(tarefa, `${numero} recebe a tarefa`);
    assert.equal(tarefa.tipo, 'tarefa');
    assert.equal(tarefa.titulo, `Vistoria agendada: ${vistoria.numero}`);
  }
  const aguardam = (await api('7010', 'GET', '/api/obras?estado=grupo:vistoria')).corpo.obras;
  assert.ok(aguardam.some((o) => o.id === obra.id));

  // O engenheiro conclui a vistoria (como faria na app) com o resultado "aprovada".
  motor.executarAcao('progresso', vistoria.id, utilizador('7011'),
    { estado: 'concluido', resultado_vistoria: 'aprovada', mensagem: 'Obra conforme o projeto aprovado.' });
  let detalhe = (await api('7010', 'GET', `/api/obras/${obra.id}`)).corpo;
  assert.equal(detalhe.estado, 'aguarda_vistoria', 'a obra só muda quando toda a equipa concluiu a vistoria');
  assert.equal(detalhe.vistorias[0].resultado_vistoria, 'aprovada');
  assert.ok(!detalhe.historico.some((h) => h.mensagem.startsWith('Vistoria aprovada')));

  motor.executarAcao('progresso', vistoria.id, utilizador('7012'), { estado: 'concluido', resultado_vistoria: 'aprovada' });
  detalhe = (await api('7010', 'GET', `/api/obras/${obra.id}`)).corpo;
  assert.equal(detalhe.vistorias[0].estado, 'resolvida');
  assert.equal(detalhe.vistorias_pendentes, 0);
  assert.equal(detalhe.estado, 'concluida', 'aprovada + autorização de utilização → concluída');
  assert.equal(detalhe.percentagem, 100);
  assert.equal(detalhe.data_conclusao, hoje());
  const entradas = detalhe.historico.filter((h) => h.mensagem.startsWith('Vistoria aprovada'));
  assert.equal(entradas.length, 1, 'uma só entrada com o resultado da vistoria');
  assert.equal(entradas[0].mensagem, `Vistoria aprovada (${vistoria.numero}): Obra conforme o projeto aprovado.`);
});

test('dados de demonstração: a vistoria aprovada da EMP-27/2025 deixa a obra em receção provisória', async () => {
  const lista = (await api('8030', 'GET', '/api/obras?q=EMP-27')).corpo.obras;
  const emp27 = lista.find((o) => o.codigo === 'EMP-27/2025');
  assert.ok(emp27, 'a obra EMP-27/2025 existe');
  const detalhe = (await api('8030', 'GET', `/api/obras/${emp27.id}`)).corpo;
  assert.equal(detalhe.estado, 'rececao_provisoria');
  assert.equal(detalhe.historico.filter((h) => h.mensagem.startsWith('Vistoria aprovada')).length, 1);
});

test('receção provisória → receção definitiva e conclusão manual', async () => {
  const base = { tipo: 'empreitada', designacao: 'Empreitada de teste — Parque Infantil', freguesia: 'Pegões', valor: 90000 };
  let r = await api('8030', 'POST', '/api/obras', { ...base, estado: 'rececao_provisoria' });
  assert.equal(r.estado, 201);
  const emGarantia = r.corpo;
  assert.match(emGarantia.codigo, /^EMP-\d{2,}\/\d{4}$/);
  assert.equal(emGarantia.percentagem, 100);

  // Uma vistoria de conservação durante a garantia não muda o estado.
  r = await api('8030', 'POST', `/api/obras/${emGarantia.id}/vistorias`,
    { tipo_vistoria: 'conservacao', data_agendada: `${somarDias(hoje(), 1)} 15:00`, funcionario_ids: [id['8031']] });
  assert.equal(r.estado, 201);
  assert.equal(r.corpo.obra.estado, 'rececao_provisoria');

  // A vistoria de receção definitiva põe a obra "a aguardar vistoria"; aprovada → concluída.
  r = await api('8030', 'POST', `/api/obras/${emGarantia.id}/vistorias`,
    { tipo_vistoria: 'rececao_definitiva', data_agendada: `${somarDias(hoje(), 2)} 09:30`, funcionario_ids: [id['8031']] });
  assert.equal(r.estado, 201);
  assert.equal(r.corpo.obra.estado, 'aguarda_vistoria');
  motor.executarAcao('progresso', r.corpo.vistoria.id, utilizador('8031'), { estado: 'concluido', resultado_vistoria: 'aprovada' });
  assert.equal((await api('8030', 'GET', `/api/obras/${emGarantia.id}`)).corpo.estado, 'concluida');

  // Conclusão manual: percentagem 100 e data de conclusão = hoje.
  r = await api('8030', 'POST', '/api/obras', { ...base, designacao: 'Empreitada de teste — Muro', estado: 'em_curso', percentagem: 40 });
  r = await api('8030', 'PUT', `/api/obras/${r.corpo.id}`, { estado: 'concluida', mensagem: 'Receção da obra.' });
  assert.equal(r.estado, 200);
  assert.equal(r.corpo.percentagem, 100);
  assert.equal(r.corpo.data_conclusao, hoje());
  assert.equal(r.corpo.historico.at(-1).estado, 'concluida');
});
