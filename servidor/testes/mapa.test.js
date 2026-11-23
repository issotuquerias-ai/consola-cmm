// =====================================================================
// Testes do «Mapa do concelho»: permissões ver_mapa / mapa_concelho e GET /api/mapa
// (servidor real num processo separado), e a migração da coluna unidades.ver_mapa
// para as bases de dados criadas antes dela (chamada diretamente, sem HTTP, sobre
// outra base de dados temporária).
// Pessoas: as personas da demonstração (spec 05 §6) e, na tabela de permissões, pessoas
// procuradas pela UNIDADE e pela ABA do login (não pelo número). As ocorrências usadas
// nas verificações são criadas aqui — os testes não dependem dos cenários da semente.
// O teste do limite de 500 insere centenas de ocorrências diretamente na base de dados
// do servidor de teste (pela API seria muito mais lento) e apaga-as no fim.
// Correr com: npm test
// =====================================================================
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { iniciarServidor, apagarPasta } from './ajuda.js';
import { SENHAS_DEMO } from '../src/constantes.js';
import { agora, somarMinutos } from '../src/utils.js';

let s;
let bd;                 // ligação direta à base de dados do servidor de teste
let estrutura;          // GET /api/login/estrutura
const tokens = {};      // número mecanográfico → token
const ids = {};         // número mecanográfico → id do funcionário
let unidades = {};      // sigla → id
let listaUnidades = []; // linhas de GET /api/unidades

// Personas que fazem os passos dos testes (número, aba do login).
const CONTAS = [
  ['1101', 'trabalhador'],      // GM — regista as queixas (não tem mapa)
  ['5001', 'direcao_smas'],     // chefe da DTRAS — mapa da unidade
  ['5010', 'encarregado_smas'], // encarregado do SMCRADARU (subunidade da DTRAS) — chefia a sua unidade
  ['5011', 'trabalhador'],      // canalizadora (SMCRADARU) — só as suas tarefas
  ['5012', 'trabalhador'],      // cabouqueiro (SMCRADARU)
  ['8030', 'chefe_unidade'],    // chefe da UMOM — outra unidade de rua
  ['9000', 'presidente'],       // visão global
  ['9002', 'coordenador_pc'],   // Coordenador Municipal de Proteção Civil
  ['9003', 'tecnico_pc']        // técnica do SMPC — concelho inteiro, sem visão global
];

// As unidades que trabalham sobretudo na rua (decisão tomada com o aluno).
const UNIDADES_COM_MAPA = ['UMFC', 'DPTU', 'UMAU', 'UMPT-SIG', 'DOSUAQV', 'UMS', 'UMGO', 'UMOM', 'GSV', 'GTF', 'SMPC',
  'DTRAS', 'SMCRADARU', 'SECE', 'SCQAAPARU', 'SPORPASGC', 'SGFS'];

// Campos de cada ocorrência do mapa — nem mais um (minimização de dados).
const CAMPOS_OCORRENCIA = ['id', 'numero', 'tipo', 'tipo_vistoria', 'assunto', 'categoria_nome', 'categoria_grupo', 'prioridade',
  'estado', 'morada', 'freguesia', 'latitude', 'longitude', 'unidade_atual_id', 'unidade_atual_sigla', 'unidade_atual_nome',
  'criada_em', 'atualizada_em', 'encerrada_em', 'previsao_conclusao', 'data_agendada', 'equipa', 'minha_tarefa', 'pode_abrir'];

// Textos fictícios que NUNCA podem sair no mapa (dados pessoais e texto livre).
const MUNICIPE = 'Munícipe Fictício do Mapa';
const CONTACTO = 'Tlm. 9xx xxx 990 (fictício)';
const DESCRICAO = 'Descrição de teste do mapa: este texto não pode sair em GET /api/mapa.';
const RESPOSTA = 'Resposta de teste do mapa ao munícipe (fictícia).';

before(async () => {
  s = await iniciarServidor();
  estrutura = (await s.api(null, 'GET', '/api/login/estrutura')).corpo;
  for (const [numero, perfil] of CONTAS) {
    const r = await s.login(numero, perfil, SENHAS_DEMO[perfil]);
    assert.equal(r.estado, 200, `login de ${numero}: ${JSON.stringify(r.corpo)}`);
    tokens[numero] = r.token;
    ids[numero] = r.utilizador.id;
  }
  listaUnidades = (await s.api(tokens['1101'], 'GET', '/api/unidades')).corpo.unidades;
  unidades = Object.fromEntries(listaUnidades.map((u) => [u.sigla, u.id]));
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
const get = (numero, caminho) => s.api(tokens[numero], 'GET', caminho);
const post = (numero, caminho, corpo = {}) => s.api(tokens[numero], 'POST', caminho, corpo);
const comId = (corpo, id) => corpo.ocorrencias.find((o) => o.id === id);
const temCoordenadas = (o) => o.latitude !== null && o.longitude !== null;

// GET /api/mapa (falha o teste se não for 200).
async function mapaDe(numero, query = '') {
  const r = await get(numero, `/api/mapa${query}`);
  assert.equal(r.estado, 200, `mapa de ${numero}: ${JSON.stringify(r.corpo)}`);
  return r.corpo;
}

// GET /api/ocorrencias?... (falha o teste se não for 200).
async function lista(numero, query) {
  const r = await get(numero, `/api/ocorrencias${query}`);
  assert.equal(r.estado, 200, JSON.stringify(r.corpo));
  return r.corpo;
}

// Executa uma ação sobre a ocorrência e confirma o código HTTP; devolve o corpo.
async function acao(numero, id, caminho, corpo, estadoEsperado = 200) {
  const r = await post(numero, `/api/ocorrencias/${id}/${caminho}`, corpo);
  assert.equal(r.estado, estadoEsperado, `${caminho} por ${numero}: ${JSON.stringify(r.corpo)}`);
  return r.corpo;
}

// Queixa registada pelo GM (com coordenadas por omissão; latitude/longitude: undefined → sem localização).
async function novaQueixa(extra = {}) {
  const r = await post('1101', '/api/ocorrencias', {
    assunto: 'Mapa — fuga de água no passeio', descricao: DESCRICAO, morada: 'Rua Almirante Cândido dos Reis',
    freguesia: 'Montijo e Afonsoeiro', latitude: 38.7059, longitude: -8.9733, prioridade: 'normal', canal: 'telefone',
    municipe_nome: MUNICIPE, municipe_contacto: CONTACTO, ...extra
  });
  assert.equal(r.estado, 201, JSON.stringify(r.corpo));
  return r.corpo;
}

// Ids da unidade e de todas as que estão abaixo dela (ex.: DTRAS → SMCRADARU, SECE...).
function descendentes(sigla) {
  const conjunto = new Set([unidades[sigla]]);
  let cresceu = true;
  while (cresceu) {
    cresceu = false;
    for (const u of listaUnidades) {
      if (conjunto.has(u.unidade_mae_id) && !conjunto.has(u.id)) { conjunto.add(u.id); cresceu = true; }
    }
  }
  return conjunto;
}

// Procura uma pessoa na estrutura do login: pelo número ou pela unidade e pela aba (perfil).
function procurarPessoa({ numero, sigla, perfil }) {
  for (const grupo of estrutura.grupos) {
    for (const entrada of grupo.entradas) {
      for (const aba of entrada.abas) {
        if (perfil && aba.perfil !== perfil) continue;
        const p = aba.pessoas.find((x) => (numero ? x.numero_mecanografico === numero : x.unidade_sigla === sigla));
        if (p) return { numero: p.numero_mecanografico, perfil: aba.perfil };
      }
    }
  }
  throw new Error(`Pessoa não encontrada na estrutura do login: ${JSON.stringify({ numero, sigla, perfil })}`);
}

// Posição de cada prioridade na ORDEM_PADRAO (urgente, alta, as restantes).
const ordemPrioridade = (o) => ({ urgente: 0, alta: 1 })[o.prioridade] ?? 2;

// A ORDEM_PADRAO escrita em JavaScript, para calcular sem SQL o que o mapa devia devolver:
// urgentes, altas, as restantes; depois a atualizada mais recentemente; no empate, o id maior.
function pelaOrdemPadrao(a, b) {
  if (ordemPrioridade(a) !== ordemPrioridade(b)) return ordemPrioridade(a) - ordemPrioridade(b);
  if (a.atualizada_em !== b.atualizada_em) return a.atualizada_em > b.atualizada_em ? -1 : 1;
  return b.id - a.id;
}

// Encerrada ou arquivada.
const estaFechada = (o) => ['encerrada', 'arquivada'].includes(o.estado);

// Ocorrências partilhadas entre os testes (correm por ordem).
let naDtras;   // queixa encaminhada à DTRAS, com coordenadas
let naUmom;    // queixa encaminhada à UMOM, com coordenadas
let doSmpc;    // ocorrência de proteção civil registada pela 9003 (EXERCÍCIO)

// ---------------------------------------------------------------------
// Permissões
// ---------------------------------------------------------------------

// [quem, como encontrar, ver_mapa, mapa_concelho]
const MATRIZ = [
  ['trabalhador(a) da UMFC (fiscalização)', { sigla: 'UMFC', perfil: 'trabalhador' }, true, false],
  ['chefe da DAO (gere a UMFC)', { sigla: 'DAO', perfil: 'chefe_divisao' }, true, false],
  ['trabalhador(a) da UMA (atendimento)', { sigla: 'UMA', perfil: 'trabalhador' }, false, false],
  ['5001 — chefe da DTRAS', { numero: '5001' }, true, false],
  ['5000 — Diretor Delegado (gere a DTRAS)', { numero: '5000' }, true, false],
  ['5011 — SMCRADARU', { numero: '5011' }, true, false],
  ['5020 — SGQR (reclamações dos SMAS)', { numero: '5020' }, false, false],
  ['chefe da DCFA (gere a DCFA e o SGCA)', { sigla: 'DCFA', perfil: 'direcao_smas' }, false, false],
  ['trabalhador(a) do SGCA', { sigla: 'SGCA', perfil: 'trabalhador' }, false, false],
  ['1101 — Gabinete do Munícipe', { numero: '1101' }, false, false],
  ['7000 — chefe da DPTU', { numero: '7000' }, true, false],
  ['7011 — UMAU', { numero: '7011' }, true, false],
  ['8030 — chefe da UMOM', { numero: '8030' }, true, false],
  ['9000 — Presidente da Câmara', { numero: '9000' }, true, true],
  ['9001 — Vereadora da Proteção Civil', { numero: '9001' }, true, true],
  ['9002 — Coordenador Municipal de Proteção Civil', { numero: '9002' }, true, true],
  ['9003 — técnica do SMPC', { numero: '9003' }, true, true],
  ['chefe da DGRH', { sigla: 'DGRH', perfil: 'chefe_divisao' }, false, false],
  ['trabalhador(a) da UMARH (DGRH)', { sigla: 'UMARH', perfil: 'trabalhador' }, false, false]
];

test('permissões ver_mapa e mapa_concelho: unidades de rua, chefias que as gerem e Proteção Civil', async () => {
  for (const [quem, procura, verMapa, mapaConcelho] of MATRIZ) {
    const p = procurarPessoa(procura);
    const sessao = await s.login(p.numero, p.perfil, SENHAS_DEMO[p.perfil]);
    assert.equal(sessao.estado, 200, `login — ${quem}`);
    const eu = (await s.api(sessao.token, 'GET', '/api/auth/eu')).corpo.utilizador;
    assert.equal(eu.permissoes.ver_mapa, verMapa, `ver_mapa — ${quem}`);
    assert.equal(eu.permissoes.mapa_concelho, mapaConcelho, `mapa_concelho — ${quem}`);
    assert.deepEqual(sessao.utilizador.permissoes, eu.permissoes, 'o login devolve as mesmas permissões');

    // A rota segue a permissão: 200 com o âmbito certo ou 403.
    const r = await s.api(sessao.token, 'GET', '/api/mapa');
    assert.equal(r.estado, verMapa ? 200 : 403, `GET /api/mapa — ${quem}`);
    if (verMapa) assert.equal(r.corpo.ambito, mapaConcelho ? 'concelho' : 'unidade', `âmbito — ${quem}`);
  }
});

test('semente: só as unidades que trabalham na rua têm ver_mapa (GET /api/unidades)', async () => {
  for (const u of listaUnidades) assert.ok([0, 1].includes(u.ver_mapa), `${u.sigla}: ver_mapa = ${u.ver_mapa}`);
  const marcadas = listaUnidades.filter((u) => u.ver_mapa === 1).map((u) => u.sigla).sort();
  assert.deepEqual(marcadas, [...UNIDADES_COM_MAPA].sort());
});

test('401 sem sessão e 403 sem permissão (antes de qualquer dado)', async () => {
  const semSessao = await s.api(null, 'GET', '/api/mapa');
  assert.equal(semSessao.estado, 401);
  assert.equal(semSessao.corpo.erro, 'Sessão inválida ou expirada.');
  assert.equal((await s.api('token-falso', 'GET', '/api/mapa?fechadas=1')).estado, 401);

  const semPermissao = await get('1101', '/api/mapa');
  assert.equal(semPermissao.estado, 403);
  assert.deepEqual(semPermissao.corpo, { erro: 'Não tem permissão para esta operação.' });
  assert.equal((await get('1101', '/api/mapa?fechadas=1')).estado, 403);

  // Caminhos desconhecidos: primeiro a sessão e a permissão, depois o 404 da API.
  assert.equal((await s.api(null, 'GET', '/api/mapa/outra')).estado, 401);
  assert.equal((await get('1101', '/api/mapa/outra')).estado, 403);
  const desconhecida = await get('5001', '/api/mapa/outra');
  assert.equal(desconhecida.estado, 404);
  assert.equal(desconhecida.corpo.erro, 'Rota não encontrada.');
});

// ---------------------------------------------------------------------
// Âmbito "unidade"
// ---------------------------------------------------------------------

test('âmbito unidade (5001): as abertas da DTRAS e subunidades; as de outras unidades não aparecem', async () => {
  const antes = await mapaDe('5001');
  naDtras = await novaQueixa({ assunto: 'Mapa — fuga de água junto ao mercado', unidade_destino_id: unidades.DTRAS });
  naUmom = await novaQueixa({
    assunto: 'Mapa — passeio levantado junto à paragem', unidade_destino_id: unidades.UMOM,
    morada: 'Avenida de Olivença', latitude: 38.7047, longitude: -8.9701
  });
  // Sem localização (ou só com metade dela): contam em sem_localizacao, mas não vão para o mapa.
  const semCoordenadas = await novaQueixa({ unidade_destino_id: unidades.DTRAS, latitude: undefined, longitude: undefined });
  const soLatitude = await novaQueixa({ unidade_destino_id: unidades.DTRAS, longitude: undefined });

  const mapa = await mapaDe('5001');
  assert.equal(mapa.ambito, 'unidade');
  assert.deepEqual(Object.keys(mapa).sort(), ['ambito', 'ocorrencias', 'sem_localizacao', 'total', 'unidades']);
  assert.ok(comId(mapa, naDtras.id), 'a queixa encaminhada à DTRAS está no mapa');
  assert.equal(comId(mapa, naUmom.id), undefined, 'a da UMOM não é da DTRAS');
  assert.equal(comId(mapa, semCoordenadas.id), undefined);
  assert.equal(comId(mapa, soLatitude.id), undefined, 'é preciso latitude E longitude');
  assert.equal(mapa.sem_localizacao, antes.sem_localizacao + 2);
  assert.equal(mapa.total, antes.total + 1);

  const daDtras = descendentes('DTRAS');
  for (const o of mapa.ocorrencias) {
    assert.ok(daDtras.has(o.unidade_atual_id) || o.minha_tarefa, `${o.numero} está na DTRAS (ou é uma tarefa do chefe)`);
    assert.equal(o.pode_abrir, true, 'no âmbito da unidade abre-se sempre');
    assert.ok(!['encerrada', 'arquivada'].includes(o.estado));
    assert.equal(typeof o.latitude, 'number');
    assert.equal(typeof o.longitude, 'number');
  }
  assert.ok(mapa.unidades.every((u) => daDtras.has(u.id)));
  assert.ok(mapa.unidades.some((u) => u.sigla === 'DTRAS'));

  // As mesmas da caixa de entrada (abertas nas unidades que chefia) que têm coordenadas.
  const caixa = await lista('5001', '?vista=caixa&limite=500');
  const daCaixa = new Set(caixa.ocorrencias.filter(temCoordenadas).map((o) => o.id));
  for (const id of daCaixa) assert.ok(comId(mapa, id), `ocorrência ${id} da caixa está no mapa`);
  for (const o of mapa.ocorrencias) assert.ok(daCaixa.has(o.id) || o.minha_tarefa, `${o.numero} do mapa está na caixa`);

  // Outra unidade de rua (UMOM): vê a sua e não a da DTRAS.
  const umom = await mapaDe('8030');
  assert.equal(umom.ambito, 'unidade');
  assert.equal(comId(umom, naUmom.id).pode_abrir, true);
  assert.equal(comId(umom, naDtras.id), undefined);
});

test('trabalhadora (5011): só as tarefas em que é elemento ATIVO da equipa, com o resumo da equipa', async () => {
  assert.equal(comId(await mapaDe('5011'), naDtras.id), undefined, 'antes de ser enviada não a vê');
  await acao('5001', naDtras.id, 'equipa', { funcionario_ids: [ids['5011'], ids['5012']], instrucoes: 'Isolar a conduta.' });

  let mapa = await mapaDe('5011');
  assert.equal(mapa.ambito, 'unidade');
  let oc = comId(mapa, naDtras.id);
  assert.deepEqual(oc.minha_tarefa, { estado: 'notificado' });
  assert.deepEqual(oc.equipa, { total: 2, notificados: 2, a_caminho: 0, no_local: 0, concluidos: 0 });
  assert.equal(oc.pode_abrir, true);
  for (const o of mapa.ocorrencias) assert.ok(o.minha_tarefa, `${o.numero}: sem chefia, só as tarefas`);

  await acao('5011', naDtras.id, 'progresso', { estado: 'a_caminho' });
  for (const passo of ['a_caminho', 'no_local']) await acao('5012', naDtras.id, 'progresso', { estado: passo });
  oc = comId(await mapaDe('5011'), naDtras.id);
  assert.deepEqual(oc.minha_tarefa, { estado: 'a_caminho' });
  assert.deepEqual(oc.equipa, { total: 2, notificados: 0, a_caminho: 1, no_local: 1, concluidos: 0 });
  assert.equal(oc.estado, 'em_curso');

  // As tarefas da lista que têm coordenadas estão todas no mapa.
  const tarefas = await lista('5011', '?vista=tarefas&limite=500');
  mapa = await mapaDe('5011');
  for (const t of tarefas.ocorrencias.filter(temCoordenadas)) assert.ok(comId(mapa, t.id), `tarefa ${t.numero} no mapa`);

  // Retirada da equipa (fica no histórico com ativo = 0): deixa de a ver; a equipa conta só os ativos.
  const r = await s.api(tokens['5001'], 'DELETE', `/api/ocorrencias/${naDtras.id}/equipa/${ids['5011']}`);
  assert.equal(r.estado, 200, JSON.stringify(r.corpo));
  assert.equal(comId(await mapaDe('5011'), naDtras.id), undefined);
  assert.deepEqual(comId(await mapaDe('5012'), naDtras.id).minha_tarefa, { estado: 'no_local' });
  const doChefe = comId(await mapaDe('5001'), naDtras.id);
  assert.deepEqual(doChefe.equipa, { total: 1, notificados: 0, a_caminho: 0, no_local: 1, concluidos: 0 });
  assert.equal(doChefe.minha_tarefa, null);
});

test('minha_tarefa só conta a equipa ATIVA: o encarregado (5010) que saiu da equipa continua a ver a ocorrência pela unidade que chefia', async () => {
  // A DTRAS envia o encarregado do SMCRADARU e depois encaminha a ocorrência ao SMCRADARU:
  // a equipa anterior fica inativa (no histórico) e o 5010 passa a vê-la por chefiar a unidade.
  const oc = await novaQueixa({ assunto: 'Mapa — conduta partida (reencaminhada)', unidade_destino_id: unidades.DTRAS });
  await acao('5001', oc.id, 'equipa', { funcionario_ids: [ids['5010']] });
  let doEncarregado = comId(await mapaDe('5010'), oc.id);
  assert.deepEqual(doEncarregado.minha_tarefa, { estado: 'notificado' }, 'na equipa ativa: é a sua tarefa');
  assert.equal(doEncarregado.equipa.total, 1);

  await acao('5001', oc.id, 'encaminhar', { unidade_id: unidades.SMCRADARU, mensagem: 'Para o serviço de redes (teste do mapa).' });
  doEncarregado = comId(await mapaDe('5010'), oc.id);
  assert.ok(doEncarregado, 'continua no mapa: está agora na unidade que ele chefia');
  assert.equal(doEncarregado.unidade_atual_sigla, 'SMCRADARU');
  assert.equal(doEncarregado.minha_tarefa, null, 'a linha inativa da equipa não é «a minha tarefa» (nos clientes seria um anel falso)');
  assert.deepEqual(doEncarregado.equipa, { total: 0, notificados: 0, a_caminho: 0, no_local: 0, concluidos: 0 });
  assert.equal(doEncarregado.pode_abrir, true);
});

// ---------------------------------------------------------------------
// Âmbito "concelho" (Proteção Civil e visão global)
// ---------------------------------------------------------------------

test('Proteção Civil (9003): o concelho inteiro, pode_abrir pelas regras de sempre e sem dados pessoais', async () => {
  const r = await post('9003', '/api/ocorrencias', {
    assunto: 'EXERCÍCIO — Árvore caída sobre a via (teste do mapa)', descricao: `EXERCÍCIO. ${DESCRICAO}`,
    morada: 'Estrada Nacional 4, Pegões', freguesia: 'Pegões', latitude: 38.6510, longitude: -8.6400, prioridade: 'alta'
  });
  assert.equal(r.estado, 201, JSON.stringify(r.corpo));
  doSmpc = r.corpo;
  assert.equal(doSmpc.tipo, 'protecao_civil');

  const mapa = await mapaDe('9003');
  assert.equal(mapa.ambito, 'concelho');
  assert.equal(comId(mapa, doSmpc.id).pode_abrir, true, 'registada pelo SMPC');
  assert.equal(comId(mapa, naDtras.id).pode_abrir, false, 'tratada pela DTRAS, sem relação com o SMPC');
  assert.equal(comId(mapa, naUmom.id).pode_abrir, false);
  assert.ok(new Set(mapa.ocorrencias.map((o) => o.unidade_atual_id)).size >= 3, 'ocorrências de várias unidades');

  // pode_abrir é a MESMA regra do detalhe (200 / 403), ocorrência a ocorrência.
  for (const o of mapa.ocorrencias) {
    const detalhe = await get('9003', `/api/ocorrencias/${o.id}`);
    assert.equal(detalhe.estado, o.pode_abrir ? 200 : 403, `${o.numero}: pode_abrir = ${o.pode_abrir}`);
  }

  // Só dados operacionais: os campos combinados e nada do munícipe, da descrição ou da equipa.
  const comFechadas = await mapaDe('9003', '?fechadas=1');
  for (const corpo of [mapa, comFechadas]) {
    for (const o of corpo.ocorrencias) {
      assert.deepEqual(Object.keys(o).sort(), [...CAMPOS_OCORRENCIA].sort(), `campos de ${o.numero}`);
      assert.deepEqual(Object.keys(o.equipa).sort(), ['a_caminho', 'concluidos', 'no_local', 'notificados', 'total']);
      assert.ok(o.minha_tarefa === null || Object.keys(o.minha_tarefa).join() === 'estado');
      assert.equal(typeof o.pode_abrir, 'boolean');
    }
    const texto = JSON.stringify(corpo);
    for (const proibido of [MUNICIPE, CONTACTO, DESCRICAO, 'municipe_nome', 'municipe_contacto', 'descricao', 'resposta_municipe',
      'funcionario_id']) {
      assert.ok(!texto.includes(proibido), `«${proibido}» não pode sair no mapa`);
    }
  }

  // Coordenador e Presidente: o mesmo concelho; o Presidente (visão global) pode abrir tudo.
  const coordenador = await mapaDe('9002');
  const presidente = await mapaDe('9000');
  const idsDe = (corpo) => corpo.ocorrencias.map((o) => o.id);
  assert.equal(coordenador.ambito, 'concelho');
  assert.equal(presidente.ambito, 'concelho');
  assert.deepEqual(idsDe(coordenador), idsDe(mapa));
  assert.deepEqual(idsDe(presidente), idsDe(mapa));
  assert.ok(presidente.ocorrencias.every((o) => o.pode_abrir === true));
  assert.equal(presidente.sem_localizacao, mapa.sem_localizacao);
  assert.ok(mapa.sem_localizacao >= 2, 'as duas sem localização criadas acima contam no concelho');
});

test('por omissão só as abertas (a resolvida conta); fechadas=1 junta as encerradas/arquivadas dos últimos 30 dias', async () => {
  // Resolvida: continua no mapa.
  const resolvida = await novaQueixa({ assunto: 'Mapa — tampa de saneamento resolvida', unidade_destino_id: unidades.DTRAS });
  await acao('5001', resolvida.id, 'equipa', { funcionario_ids: [ids['5012']] });
  assert.equal((await acao('5001', resolvida.id, 'resolver', {})).estado, 'resolvida');

  // Encerrada agora, arquivada agora, encerrada há 29 dias e encerrada há 31 dias.
  const encerrada = await novaQueixa({ assunto: 'Mapa — encerrada hoje', unidade_destino_id: unidades.DTRAS });
  await acao('5001', encerrada.id, 'encerrar', { resposta_municipe: RESPOSTA });
  const arquivada = await novaQueixa({ assunto: 'Mapa — arquivada (duplicada)', unidade_destino_id: unidades.DTRAS });
  await acao('5001', arquivada.id, 'arquivar', { motivo: 'Duplicada de outra ocorrência (teste).' });
  const ha29 = await novaQueixa({ assunto: 'Mapa — encerrada há 29 dias', unidade_destino_id: unidades.DTRAS });
  const ha31 = await novaQueixa({ assunto: 'Mapa — encerrada há 31 dias', unidade_destino_id: unidades.DTRAS });
  for (const oc of [ha29, ha31]) await acao('5001', oc.id, 'encerrar', { resposta_municipe: RESPOSTA });
  const mudarEncerramento = bd.prepare('UPDATE ocorrencias SET encerrada_em = ? WHERE id = ?');
  mudarEncerramento.run(somarMinutos(agora(), -29 * 24 * 60), ha29.id);
  mudarEncerramento.run(somarMinutos(agora(), -31 * 24 * 60), ha31.id);

  for (const numero of ['5001', '9003']) {
    const abertas = await mapaDe(numero);
    assert.ok(comId(abertas, resolvida.id), `${numero}: a resolvida conta como aberta`);
    for (const oc of [encerrada, arquivada, ha29, ha31]) assert.equal(comId(abertas, oc.id), undefined, `${numero}: ${oc.assunto}`);
    assert.ok(abertas.ocorrencias.every((o) => !['encerrada', 'arquivada'].includes(o.estado)));
    assert.deepEqual(await mapaDe(numero, '?fechadas=0'), abertas, 'fechadas=0 é o mesmo que por omissão');

    const comFechadas = await mapaDe(numero, '?fechadas=1');
    for (const oc of [resolvida, encerrada, arquivada, ha29]) assert.ok(comId(comFechadas, oc.id), `${numero} (fechadas): ${oc.assunto}`);
    assert.equal(comId(comFechadas, ha31.id), undefined, `${numero}: encerrada há mais de 30 dias`);
    assert.equal(comId(comFechadas, encerrada.id).estado, 'encerrada');
    assert.equal(comId(comFechadas, arquivada.id).estado, 'arquivada');
    const limite = somarMinutos(agora(), -30 * 24 * 60 - 5);
    for (const o of comFechadas.ocorrencias.filter((x) => ['encerrada', 'arquivada'].includes(x.estado))) {
      assert.ok(o.encerrada_em && o.encerrada_em >= limite, `${o.numero} fechou nos últimos 30 dias (${o.encerrada_em})`);
    }
    assert.ok(abertas.ocorrencias.every((o) => comId(comFechadas, o.id)), 'as abertas continuam todas lá');
    assert.ok(!JSON.stringify(comFechadas).includes(RESPOSTA), 'a resposta ao munícipe não sai no mapa');
  }

  // sem_localizacao segue o mesmo filtro: uma encerrada sem coordenadas só conta com fechadas=1.
  const diferenca = async () => (await mapaDe('5001', '?fechadas=1')).sem_localizacao - (await mapaDe('5001')).sem_localizacao;
  const antes = await diferenca();
  const fechadaSemLocal = await novaQueixa({ unidade_destino_id: unidades.DTRAS, latitude: undefined, longitude: undefined });
  await acao('5001', fechadaSemLocal.id, 'encerrar', { resposta_municipe: RESPOSTA });
  assert.equal(await diferenca(), antes + 1);
});

test('ordem das listas (urgentes, altas, as mais recentes), unidades distintas por sigla e total', async () => {
  const baixa = await novaQueixa({ assunto: 'Mapa — pedido de prioridade baixa', unidade_destino_id: unidades.DTRAS, prioridade: 'baixa' });
  const urgente = await novaQueixa({ assunto: 'Mapa — rotura urgente', unidade_destino_id: unidades.DTRAS, prioridade: 'urgente' });

  for (const numero of ['9000', '5001']) {
    const mapa = await mapaDe(numero);
    const l = mapa.ocorrencias;
    const posicao = (oc) => l.findIndex((o) => o.id === oc.id);
    assert.ok(posicao(urgente) >= 0 && posicao(baixa) > posicao(urgente), `${numero}: a urgente vem antes da baixa`);
    for (let i = 1; i < l.length; i++) {
      const [a, b] = [l[i - 1], l[i]];
      assert.ok(ordemPrioridade(a) <= ordemPrioridade(b), `${numero}: ${a.numero} (${a.prioridade}) antes de ${b.numero} (${b.prioridade})`);
      if (ordemPrioridade(a) === ordemPrioridade(b)) {
        assert.ok(a.atualizada_em > b.atualizada_em || (a.atualizada_em === b.atualizada_em && a.id > b.id),
          `${numero}: ${a.numero} é mais recente do que ${b.numero}`);
      }
    }
    // unidades = as unidades distintas das ocorrências do mapa, por sigla.
    const distintas = [...new Map(l.map((o) => [o.unidade_atual_id,
      { id: o.unidade_atual_id, sigla: o.unidade_atual_sigla, nome: o.unidade_atual_nome }])).values()]
      .sort((a, b) => a.sigla.localeCompare(b.sigla, 'pt'));
    assert.deepEqual(mapa.unidades, distintas);
    assert.equal(mapa.total, l.length);
  }

  // Visão global: exatamente a lista "todas" (mesma ordem), sem as fechadas e sem as que não têm coordenadas.
  const todas = await lista('9000', '?vista=todas&limite=500');
  const esperadas = todas.ocorrencias.filter((o) => !['encerrada', 'arquivada'].includes(o.estado) && temCoordenadas(o)).map((o) => o.id);
  assert.deepEqual((await mapaDe('9000')).ocorrencias.map((o) => o.id), esperadas);
});

// ---------------------------------------------------------------------
// Limite de 500 ocorrências
// ---------------------------------------------------------------------

test('no máximo 500: as primeiras pela ORDEM_PADRAO, sem_localizacao sem corte e «Incluir encerradas» nunca tira abertas', async () => {
  // Antes: são poucas e cabem todas no mapa.
  const antes = await mapaDe('9000');
  const antesComFechadas = await mapaDe('9000', '?fechadas=1');
  const antesDoChefe = await mapaDe('5001');
  assert.ok(antesComFechadas.total < 400, 'a base de dados de teste começa com poucas ocorrências');

  // Inseridas diretamente na base de dados (centenas de pedidos à API seriam lentos): queixas
  // registadas pelo GM e encaminhadas à DTRAS. As horas repetem-se (13 valores diferentes),
  // para haver empates que a ORDEM_PADRAO desempata pelo id.
  const inserir = bd.prepare(
    `INSERT INTO ocorrencias (numero, tipo, assunto, descricao, morada, freguesia, latitude, longitude, prioridade,
                              estado, canal, unidade_origem_id, unidade_atual_id, criada_em, atualizada_em, encerrada_em)
     VALUES (?, 'queixa', ?, 'Inserida pelo teste do limite do mapa.', 'Rua do Teste', 'Montijo e Afonsoeiro', ?, ?, ?,
             ?, 'telefone', ?, ?, ?, ?, ?)`);
  let quantas = 0;
  const inserida = ({ prioridade, estado = 'encaminhada', minutosAtras, comLocalizacao = true }) => {
    quantas++;
    const quando = somarMinutos(agora(), -minutosAtras);
    const r = inserir.run(`MAPA-LIM-${String(quantas).padStart(4, '0')}`, `Mapa — limite n.º ${quantas}`,
      comLocalizacao ? 38.70 + (quantas % 50) / 1000 : null, comLocalizacao ? -8.97 : null, prioridade,
      estado, unidades.GM, unidades.DTRAS, quando, quando, estaFechada({ estado }) ? quando : null);
    return { id: Number(r.lastInsertRowid), prioridade, estado, atualizada_em: quando };
  };
  const CICLO_PRIORIDADES = ['urgente', 'alta', 'normal', 'baixa'];
  const abertas = []; // as abertas COM localização inseridas aqui
  const juntarAbertas = (n) => {
    for (let i = 0; i < n; i++) {
      abertas.push(inserida({ prioridade: CICLO_PRIORIDADES[abertas.length % 4], minutosAtras: 30 + (abertas.length % 13) * 60 }));
    }
  };
  const emTransacao = (fazer) => {
    bd.exec('BEGIN');
    try {
      fazer();
      bd.exec('COMMIT');
    } catch (erro) {
      bd.exec('ROLLBACK');
      throw erro;
    }
  };
  const idsDe = (linhas) => linhas.map((o) => o.id);
  const ordenadas = (linhas) => [...linhas].sort(pelaOrdemPadrao);

  try {
    // 1) 495 abertas com localização (abaixo do limite), 10 fechadas urgentes ontem e 9 sem localização.
    const fechadas = [];
    emTransacao(() => {
      juntarAbertas(495 - antes.total);
      for (let i = 0; i < 10; i++) {
        fechadas.push(inserida({ prioridade: 'urgente', estado: i % 2 ? 'arquivada' : 'encerrada', minutosAtras: 24 * 60 + i }));
      }
      for (let i = 0; i < 9; i++) inserida({ prioridade: 'baixa', minutosAtras: 20 * 24 * 60, comLocalizacao: false });
    });
    const todasAbertas = [...antes.ocorrencias, ...abertas];
    let mapa = await mapaDe('9000');
    assert.equal(mapa.total, 495);
    assert.deepEqual(idsDe(mapa.ocorrencias), idsDe(ordenadas(todasAbertas)));

    // Com fechadas=1 são mais de 500: entram as 495 abertas e só as 5 fechadas mais importantes,
    // e a resposta continua pela ORDEM_PADRAO (as fechadas urgentes não vão para o fim).
    const todasFechadas = ordenadas([...antesComFechadas.ocorrencias.filter(estaFechada), ...fechadas]);
    let comFechadas = await mapaDe('9000', '?fechadas=1');
    assert.equal(comFechadas.total, 500);
    assert.deepEqual(idsDe(comFechadas.ocorrencias), idsDe(ordenadas([...todasAbertas, ...todasFechadas.slice(0, 5)])));

    // 2) Mais abertas, até o chefe da DTRAS ter 520 com localização no seu âmbito (o concelho
    //    tem ainda mais) → só as 500 primeiras pela ORDEM_PADRAO.
    emTransacao(() => juntarAbertas(520 - antesDoChefe.total - abertas.length));
    mapa = await mapaDe('9000');
    assert.equal(mapa.total, 500);
    assert.deepEqual(idsDe(mapa.ocorrencias), idsDe(ordenadas([...antes.ocorrencias, ...abertas]).slice(0, 500)));
    assert.deepEqual(mapa.unidades.map((u) => u.id).sort((a, b) => a - b),
      [...new Set(mapa.ocorrencias.map((o) => o.unidade_atual_id))].sort((a, b) => a - b), 'as unidades das 500 devolvidas');
    // sem_localizacao conta todas as do filtro: não é cortado pelo limite.
    assert.equal(mapa.sem_localizacao, antes.sem_localizacao + 9);
    // A lista «todas» (limite=500) tem a mesma ordem: as abertas com localização dessa lista são o início do mapa.
    const todas = await lista('9000', '?vista=todas&limite=500');
    const daLista = idsDe(todas.ocorrencias.filter((o) => !estaFechada(o) && temCoordenadas(o)));
    assert.deepEqual(idsDe(mapa.ocorrencias).slice(0, daLista.length), daLista);
    // Âmbito da unidade (chefe da DTRAS): o mesmo limite.
    const doChefe = await mapaDe('5001');
    assert.equal(doChefe.total, 500);
    assert.deepEqual(idsDe(doChefe.ocorrencias), idsDe(ordenadas([...antesDoChefe.ocorrencias, ...abertas]).slice(0, 500)));

    // Mais de 500 abertas: fechadas=1 devolve exatamente as mesmas 500 (nenhuma aberta sai para dar lugar às fechadas).
    comFechadas = await mapaDe('9000', '?fechadas=1');
    assert.deepEqual(idsDe(comFechadas.ocorrencias), idsDe(mapa.ocorrencias));
    assert.equal(comFechadas.sem_localizacao, antesComFechadas.sem_localizacao + 9);
  } finally {
    // A base de dados do servidor de teste volta a ficar como estava.
    bd.prepare("DELETE FROM ocorrencias WHERE numero LIKE 'MAPA-LIM-%'").run();
  }
  assert.deepEqual(await mapaDe('9000'), antes, 'sem as inseridas, o mapa volta a ser o de antes');
});

// ---------------------------------------------------------------------
// Migração (bases de dados criadas antes da coluna ver_mapa)
// ---------------------------------------------------------------------

test('migração: uma base de dados sem unidades.ver_mapa recupera a coluna e as marcas, sem "npm run reset"', async () => {
  // Outra base de dados temporária, neste processo. A configuração lê CMM_BD quando é importada.
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'cmm-mapa-migracao-'));
  process.env.CMM_BD = path.join(pasta, 'antiga.sqlite');
  process.env.CMM_UPLOADS = path.join(pasta, 'uploads');
  const ligacao = await import('../src/bd/ligacao.js');
  try {
    const { semear } = await import('../src/bd/semente.js');
    const { construirUtilizador } = await import('../src/servicos/permissoes.js');
    // Definição da coluna (pragma_table_info: uma linha por coluna; "notnull" entre aspas por ser palavra reservada).
    const coluna = () => ligacao.umaLinha(
      'SELECT name, type, "notnull", dflt_value FROM pragma_table_info(?) WHERE name = ?', 'unidades', 'ver_mapa');
    const marcadas = () => ligacao.todasLinhas('SELECT sigla FROM unidades WHERE ver_mapa = 1 ORDER BY sigla').map((l) => l.sigla);
    const pessoa = (numero) =>
      construirUtilizador(ligacao.umaLinha('SELECT * FROM funcionarios WHERE numero_mecanografico = ?', numero));

    // Base de dados nova: a coluna vem do schema.sql e a migração não faz nada (nem estraga).
    ligacao.aplicarEsquema();
    await semear();
    const definicao = coluna();
    assert.deepEqual({ ...definicao }, { name: 'ver_mapa', type: 'INTEGER', notnull: 1, dflt_value: '0' });
    ligacao.aplicarEsquema();
    assert.deepEqual(marcadas(), [...UNIDADES_COM_MAPA].sort());

    // "Base de dados antiga": sem a coluna (como as criadas antes desta versão).
    ligacao.db.exec('ALTER TABLE unidades DROP COLUMN ver_mapa');
    assert.equal(coluna(), null);
    const totalUnidades = ligacao.umaLinha('SELECT COUNT(*) AS n FROM unidades').n;

    // 1.º arranque depois da atualização: o server.js e o reset.js só chamam aplicarEsquema(),
    // que aplica sozinho a migração.
    ligacao.aplicarEsquema();
    assert.deepEqual({ ...coluna() }, { ...definicao }, 'a mesma definição de uma base de dados nova');
    assert.deepEqual(marcadas(), [...UNIDADES_COM_MAPA].sort());
    assert.equal(ligacao.umaLinha('SELECT COUNT(*) AS n FROM unidades WHERE ver_mapa = 0').n, totalUnidades - UNIDADES_COM_MAPA.length);

    // 2.º arranque (e a migração chamada outra vez à mão): nada muda.
    ligacao.aplicarEsquema();
    ligacao.migrarEsquema();
    assert.deepEqual({ ...coluna() }, { ...definicao });
    assert.deepEqual(marcadas(), [...UNIDADES_COM_MAPA].sort());

    // As permissões funcionam sobre a base de dados migrada.
    assert.equal(pessoa('5000').permissoes.ver_mapa, true, 'o Diretor Delegado gere a DTRAS');
    assert.equal(pessoa('5011').permissoes.ver_mapa, true);
    assert.equal(pessoa('5020').permissoes.ver_mapa, false);
    assert.equal(pessoa('1101').permissoes.ver_mapa, false);
    assert.equal(pessoa('9003').permissoes.mapa_concelho, true);

    // Depois de migrada, a migração já não mexe nas marcas (uma alteração feita à mão fica).
    ligacao.executar("UPDATE unidades SET ver_mapa = 0 WHERE sigla = 'GSV'");
    ligacao.aplicarEsquema();
    assert.ok(!marcadas().includes('GSV'));
  } finally {
    ligacao.db.close();
    await apagarPasta(pasta);
  }
});
