// =====================================================================
// Testes da assiduidade (/api/assiduidade) com o servidor real num processo
// separado. Usa só as personas da demonstração (spec 05 §6) e siglas reais:
//   5001 Chefe da DTRAS (SMAS) · 5011 e 5012 trabalhadores da SMCRADARU (DTRAS)
//   7000 Chefe de Divisão da DPTU (outra unidade)
// =====================================================================
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciarServidor } from './ajuda.js';
import { hoje, somarDias, somarDiasUteis, dataCurta } from '../src/utils.js';

let s;
const token = {};
const id = {};

before(async () => {
  s = await iniciarServidor();
  for (const [numero, perfil, senha] of [
    ['5001', 'direcao_smas', 'chefe123'], ['5011', 'trabalhador', 'trab123'],
    ['5012', 'trabalhador', 'trab123'], ['7000', 'chefe_divisao', 'chefe123']
  ]) {
    const r = await s.login(numero, perfil, senha);
    assert.equal(r.estado, 200, `login de ${numero}`);
    token[numero] = r.token;
    id[numero] = r.utilizador.id;
  }
});
after(async () => { await s?.parar(); });

const api = (numero, metodo, caminho, corpo) => s.api(token[numero], metodo, caminho, corpo);

async function notificacoes(numero) {
  return (await api(numero, 'GET', '/api/notificacoes?limite=200')).corpo.notificacoes;
}

test('entrada e saída do dia (409 quando repetidas)', async () => {
  const dia = hoje();
  // As personas já têm a entrada de hoje (simulação). O chefe marca o dia como folga
  // (sem horas) para o teste começar do zero.
  let r = await api('5001', 'PUT', `/api/assiduidade/${id['5011']}/${dia}`, { estado: 'folga' });
  assert.equal(r.estado, 200);
  assert.equal(r.corpo.registo.estado, 'folga');
  assert.equal(r.corpo.registo.hora_entrada, null);

  r = await api('5011', 'POST', '/api/assiduidade/saida');
  assert.equal(r.estado, 409, 'sem entrada não há saída');

  r = await api('5011', 'POST', '/api/assiduidade/entrada');
  assert.equal(r.estado, 200);
  assert.equal(r.corpo.registo.estado, 'presente', 'quem vem trabalhar num dia de folga fica "ao serviço"');
  assert.match(r.corpo.registo.hora_entrada, /^\d{2}:\d{2}$/);

  r = await api('5011', 'POST', '/api/assiduidade/entrada');
  assert.equal(r.estado, 409);
  assert.match(r.corpo.erro, /Já registou a entrada/);

  r = await api('5011', 'POST', '/api/assiduidade/saida');
  assert.equal(r.estado, 200);
  assert.match(r.corpo.registo.hora_saida, /^\d{2}:\d{2}$/);
  r = await api('5011', 'POST', '/api/assiduidade/saida');
  assert.equal(r.estado, 409);

  const eu = (await api('5011', 'GET', '/api/assiduidade/eu')).corpo;
  assert.equal(eu.mes, dia.slice(0, 7));
  assert.equal(eu.hoje.data, dia);
  assert.ok(eu.hoje.hora_saida);
  assert.equal(eu.prazo_justificacao_dias, 5);
  assert.equal(eu.prazo_justificacao_dias_uteis, 5);
  assert.ok(eu.registos.some((x) => x.data === dia));
  assert.ok(Number.isInteger(eu.totais.presente));
});

test('falta injustificada → trabalhador notificado → justifica → chefe aceita', async () => {
  const dia = somarDiasUteis(hoje(), -1);
  let r = await api('5001', 'PUT', `/api/assiduidade/${id['5012']}/${dia}`,
    { estado: 'falta_injustificada', observacoes: 'Não compareceu nem avisou.' });
  assert.equal(r.estado, 200);
  const registo = r.corpo.registo;
  assert.equal(registo.estado, 'falta_injustificada');
  assert.equal(registo.hora_entrada, null);
  assert.equal(registo.prazo_justificacao, somarDiasUteis(dia, 5), '5 dias úteis (sem fins de semana nem feriados)');
  assert.equal(registo.pode_justificar, true);
  assert.equal(registo.registado_por_nome !== null, true);

  const aviso = (await notificacoes('5012')).find((n) => n.ref_tipo === 'assiduidade' && n.ref_id === registo.id);
  assert.ok(aviso, 'o trabalhador é notificado');
  assert.equal(aviso.tipo, 'assiduidade');
  assert.equal(aviso.titulo, `Falta injustificada registada em ${dataCurta(dia)}`);
  assert.match(aviso.mensagem, /Pode apresentar a justificação na consola ou na aplicação móvel até \d{2}\/\d{2}/);

  const eu = (await api('5012', 'GET', `/api/assiduidade/eu?mes=${dia.slice(0, 7)}`)).corpo;
  assert.equal(eu.registos.find((x) => x.data === dia).pode_justificar, true);
  assert.ok(eu.por_justificar.some((x) => x.data === dia));

  r = await api('5012', 'POST', '/api/assiduidade/justificar', { data: dia, justificacao: '   ' });
  assert.equal(r.estado, 400);
  r = await api('5012', 'POST', '/api/assiduidade/justificar', { data: dia, justificacao: 'Consulta médica urgente; envio a declaração.' });
  assert.equal(r.estado, 200);
  assert.equal(r.corpo.registo.justificacao_estado, 'pendente');
  assert.equal(r.corpo.registo.pode_justificar, false);
  r = await api('5012', 'POST', '/api/assiduidade/justificar', { data: dia, justificacao: 'Outra vez.' });
  assert.equal(r.estado, 409, 'já há uma justificação pendente');

  // Os chefes recebem o pedido e veem-no na lista da equipa.
  assert.ok((await notificacoes('5001')).some((n) => n.ref_id === registo.id && n.titulo.startsWith('Justificação de falta para analisar')));
  const equipa = (await api('5001', 'GET', '/api/assiduidade/equipa')).corpo;
  assert.ok(equipa.justificacoes.some((j) => j.funcionario_id === id['5012'] && j.data === dia));
  assert.ok(equipa.resumo.justificacoes_pendentes >= 1);

  r = await api('5011', 'POST', `/api/assiduidade/${id['5012']}/${dia}/decisao`, { decisao: 'aceite' });
  assert.equal(r.estado, 403, 'um trabalhador não decide justificações');
  r = await api('5001', 'POST', `/api/assiduidade/${id['5012']}/${dia}/decisao`, { decisao: 'talvez' });
  assert.equal(r.estado, 400);
  r = await api('5001', 'POST', `/api/assiduidade/${id['5012']}/${dia}/decisao`, { decisao: 'aceite', observacoes: 'Declaração entregue.' });
  assert.equal(r.estado, 200);
  assert.equal(r.corpo.registo.estado, 'falta_justificada');
  assert.equal(r.corpo.registo.justificacao_estado, 'aceite');
  r = await api('5001', 'POST', `/api/assiduidade/${id['5012']}/${dia}/decisao`, { decisao: 'recusada' });
  assert.equal(r.estado, 409, 'já não há justificação pendente');

  const decisao = (await notificacoes('5012')).find((n) => n.titulo === `Justificação aceite — falta de ${dataCurta(dia)}`);
  assert.ok(decisao, 'o trabalhador é notificado da decisão');
  assert.match(decisao.mensagem, /justificada/);
});

test('prazo de justificação: 5 dias úteis sem contar fins de semana nem feriados', () => {
  assert.equal(somarDiasUteis('2026-12-04', 5), '2026-12-14', '8 de dezembro é feriado');
  assert.equal(somarDiasUteis('2026-10-02', 5), '2026-10-12', '5 de outubro é feriado');
  assert.equal(somarDiasUteis('2026-04-01', 5), '2026-04-09', 'Sexta-feira Santa (3 de abril de 2026) não conta');
});

test('prazo de justificação ultrapassado e outros casos 409/400', async () => {
  const antiga = somarDiasUteis(hoje(), -8);
  let r = await api('5001', 'PUT', `/api/assiduidade/${id['5012']}/${antiga}`, { estado: 'falta_injustificada' });
  assert.equal(r.estado, 200);
  assert.equal(r.corpo.registo.pode_justificar, false);
  const aviso = (await notificacoes('5012')).find((n) => n.ref_tipo === 'assiduidade' && n.ref_id === r.corpo.registo.id);
  assert.match(aviso.mensagem, /prazo .* terminou/);

  r = await api('5012', 'POST', '/api/assiduidade/justificar', { data: antiga, justificacao: 'Esqueci-me.' });
  assert.equal(r.estado, 409);
  assert.match(r.corpo.erro, /prazo/);

  r = await api('5012', 'POST', '/api/assiduidade/justificar', { data: hoje(), justificacao: 'Nada a justificar.' });
  assert.equal(r.estado, 409, 'hoje não é falta injustificada');
  r = await api('5012', 'POST', '/api/assiduidade/justificar', { data: '2026-02-31', justificacao: 'x' });
  assert.equal(r.estado, 400);

  r = await api('5001', 'PUT', `/api/assiduidade/${id['5012']}/${somarDias(hoje(), 3)}`, { estado: 'falta_injustificada' });
  assert.equal(r.estado, 400, 'não se marcam faltas no futuro');
  r = await api('5001', 'PUT', `/api/assiduidade/${id['5012']}/${hoje()}`, { estado: 'inventado' });
  assert.equal(r.estado, 400);
  r = await api('5001', 'PUT', `/api/assiduidade/${id['5012']}/${hoje()}`, { estado: 'presente', hora_entrada: '25:00' });
  assert.equal(r.estado, 400);
  r = await api('5001', 'PUT', `/api/assiduidade/${id['5012']}/${hoje()}`, { estado: 'presente', hora_entrada: '09:00', hora_saida: '08:00' });
  assert.equal(r.estado, 400);
});

test('mapa mensal e alerta de faltas injustificadas (LTFP, art. 297.º)', async () => {
  // Três dias úteis seguidos com falta injustificada → "alerta"; cinco → "critico".
  const datas = [3, 4, 5, 6, 7].map((n) => somarDiasUteis(hoje(), -n));
  for (const d of datas.slice(0, 3)) {
    const r = await api('5001', 'PUT', `/api/assiduidade/${id['5011']}/${d}`, { estado: 'falta_injustificada' });
    assert.equal(r.estado, 200);
  }
  const mes = datas[0].slice(0, 7);
  const mesmoAno = datas.every((d) => d.slice(0, 4) === datas[0].slice(0, 4));

  let r = await api('5001', 'GET', `/api/assiduidade/mapa?mes=${mes}`);
  assert.equal(r.estado, 200);
  const mapa = r.corpo;
  assert.equal(mapa.mes, mes);
  assert.equal(mapa.dias[0], `${mes}-01`);
  assert.ok(mapa.dias.length >= 28 && mapa.dias.length <= 31);
  assert.ok(mapa.dias_nao_uteis.length >= 8, 'fins de semana (e feriados) do mês');
  assert.deepEqual(mapa.limites.critico, { consecutivas: 5, interpoladas: 10 });
  assert.equal(mapa.membros[0].numero_mecanografico, '5001', 'chefe primeiro');
  const ana = mapa.membros.find((m) => m.id === id['5011']);
  assert.equal(ana.dias[datas[0]], 'falta_injustificada');
  assert.ok(ana.totais.falta_injustificada >= 1);
  if (mesmoAno) {
    assert.equal(ana.alerta_ltfp.nivel, 'alerta');
    assert.equal(ana.alerta_ltfp.consecutivas_max, 3);
    assert.equal(ana.alerta_ltfp.faltas_injustificadas_ano, 3);
    assert.match(ana.alerta_ltfp.texto, /LTFP/);
  }
  // 5012: uma falta injustificada (a do prazo ultrapassado) e uma justificada → sem alerta.
  assert.equal(mapa.membros.find((m) => m.id === id['5012']).alerta_ltfp.nivel, null);

  for (const d of datas.slice(3)) {
    await api('5001', 'PUT', `/api/assiduidade/${id['5011']}/${d}`, { estado: 'falta_injustificada' });
  }
  r = await api('5001', 'GET', `/api/assiduidade/mapa?mes=${mes}`);
  if (mesmoAno) {
    const a = r.corpo.membros.find((m) => m.id === id['5011']).alerta_ltfp;
    assert.equal(a.nivel, 'critico');
    assert.equal(a.consecutivas_max, 5);
  }

  assert.equal((await api('5001', 'GET', '/api/assiduidade/mapa?mes=2026-13')).estado, 400);
});

test('equipa do dia (resumo igual ao do painel) e permissões', async () => {
  const unidades = (await api('5001', 'GET', '/api/unidades')).corpo.unidades;
  const sigla = (x) => unidades.find((u) => u.sigla === x).id;

  const r = await api('5001', 'GET', '/api/assiduidade/equipa');
  assert.equal(r.estado, 200);
  const { resumo, membros } = r.corpo;
  assert.equal(r.corpo.data, hoje());
  assert.deepEqual(Object.keys(resumo).sort(),
    ['ausentes', 'faltas_injustificadas', 'justificacoes_pendentes', 'no_terreno', 'presentes', 'sem_registo', 'total']);
  assert.equal(resumo.total, membros.length);
  assert.equal(resumo.total, resumo.presentes + resumo.ausentes + resumo.sem_registo);
  assert.equal(membros[0].numero_mecanografico, '5001', 'chefe primeiro');
  assert.ok(membros.some((m) => m.id === id['5011'] && m.situacao?.codigo));

  // O painel usa exatamente o mesmo cálculo.
  const painel = (await api('5001', 'GET', '/api/painel')).corpo;
  const outra = (await api('5001', 'GET', '/api/assiduidade/equipa')).corpo.resumo;
  assert.ok([JSON.stringify(resumo), JSON.stringify(outra)].includes(JSON.stringify(painel.equipa)));

  const so = (await api('5001', 'GET', `/api/assiduidade/equipa?unidade_id=${sigla('SMCRADARU')}`)).corpo;
  assert.ok(so.membros.length >= 3);
  assert.ok(so.membros.every((m) => m.unidade_sigla === 'SMCRADARU'));
  assert.equal((await api('5001', 'GET', `/api/assiduidade/equipa?unidade_id=${sigla('GM')}`)).estado, 403);
  assert.equal((await api('5001', 'GET', '/api/assiduidade/equipa?data=2026-02-31')).estado, 400);

  // Quem não chefia, ou chefia outra unidade, não pode.
  assert.equal((await api('5011', 'GET', '/api/assiduidade/equipa')).estado, 403);
  assert.equal((await api('5011', 'GET', '/api/assiduidade/mapa')).estado, 403);
  assert.equal((await api('5011', 'PUT', `/api/assiduidade/${id['5012']}/${hoje()}`, { estado: 'ferias' })).estado, 403);
  assert.equal((await api('7000', 'PUT', `/api/assiduidade/${id['5011']}/${hoje()}`, { estado: 'ferias' })).estado, 403);
  assert.equal((await api('5001', 'PUT', `/api/assiduidade/${id['5001']}/${hoje()}`, { estado: 'ferias' })).estado, 403,
    'ninguém altera a própria assiduidade');
  assert.equal((await api('5001', 'PUT', `/api/assiduidade/999999/${hoje()}`, { estado: 'ferias' })).estado, 404);
  assert.equal((await api('5011', 'GET', '/api/assiduidade/eu')).estado, 200);
  assert.equal((await api('5001', 'PUT', `/api/assiduidade/${id['5012']}/${hoje()}`, { estado: 'constructor' })).estado, 400,
    'valores herdados não são estados válidos');
});

// ---------------------------------------------------------------------
// Segurança #2 e #11: pares da mesma unidade e avisos em tempo real
// ---------------------------------------------------------------------
test('pares da mesma unidade não gerem a assiduidade uns dos outros (o Presidente gere o SMPC)', async () => {
  for (const [numero, perfil, senha] of [
    ['9000', 'presidente', 'presidente123'], ['9001', 'vereador', 'vereador123'], ['9002', 'coordenador_pc', 'coord123'],
    ['5010', 'encarregado_smas', 'unidade123'], ['5000', 'direcao_smas', 'chefe123'], ['5040', 'encarregado_smas', 'unidade123']
  ]) {
    const r = await s.login(numero, perfil, senha);
    assert.equal(r.estado, 200, `login de ${numero}`);
    token[numero] = r.token;
    id[numero] = r.utilizador.id;
  }
  const dia = somarDiasUteis(hoje(), -2);
  const pedido = { estado: 'formacao', observacoes: 'Formação interna.' };
  let r = await api('9001', 'PUT', `/api/assiduidade/${id['9000']}/${dia}`, pedido);
  assert.equal(r.estado, 403, 'o Vereador não altera a assiduidade do Presidente');
  assert.match(r.corpo.erro, /par ou de uma chefia/);
  assert.equal((await api('9002', 'PUT', `/api/assiduidade/${id['9001']}/${dia}`, pedido)).estado, 403);
  assert.equal((await api('5010', 'PUT', `/api/assiduidade/${id['5040']}/${dia}`, pedido)).estado, 403,
    'um encarregado não altera a de outro encarregado da mesma unidade');
  assert.equal((await api('9000', 'PUT', `/api/assiduidade/${id['9001']}/${dia}`, pedido)).estado, 200,
    'o Presidente gere os membros do SMPC');
  assert.equal((await api('5000', 'PUT', `/api/assiduidade/${id['5001']}/${dia}`, pedido)).estado, 200,
    'o Diretor Delegado gere o chefe da DTRAS (unidades diferentes, mesmo nível)');

  // Justificação de um encarregado: avisa quem decide (DTRAS, SMAS), não os outros encarregados da unidade.
  const falta = somarDiasUteis(hoje(), -1);
  r = await api('5001', 'PUT', `/api/assiduidade/${id['5040']}/${falta}`, { estado: 'falta_injustificada' });
  assert.equal(r.estado, 200);
  const registoId = r.corpo.registo.id;
  r = await api('5040', 'POST', '/api/assiduidade/justificar', { data: falta, justificacao: 'Consulta médica; envio a declaração.' });
  assert.equal(r.estado, 200);
  const pedidoJust = (n) => n.ref_tipo === 'assiduidade' && n.ref_id === registoId && n.titulo.startsWith('Justificação de falta');
  assert.ok((await notificacoes('5001')).some(pedidoJust), 'a chefia da DTRAS decide');
  assert.ok((await notificacoes('5000')).some(pedidoJust), 'a direção dos SMAS decide');
  assert.ok(!(await notificacoes('5010')).some(pedidoJust), 'o par (outro encarregado) não é notificado');
  assert.equal((await api('5010', 'POST', `/api/assiduidade/${id['5040']}/${falta}/decisao`, { decisao: 'aceite' })).estado, 403);
  assert.equal((await api('5001', 'POST', `/api/assiduidade/${id['5040']}/${falta}/decisao`, { decisao: 'aceite' })).estado, 200);
});

test('as atualizações de assiduidade em tempo real só vão para o próprio e para as chefias', async () => {
  const ligar = (numero) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${s.porta}/ws?token=${token[numero]}`);
    const mensagens = [];
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      mensagens.push(msg);
      if (msg.tipo === 'ola') resolve({ ws, mensagens });
    };
    ws.onerror = () => reject(new Error('erro no WebSocket'));
  });
  const chefe = await ligar('5001');
  const proprio = await ligar('5012');
  const alheio = await ligar('7000');
  const r = await api('5001', 'PUT', `/api/assiduidade/${id['5012']}/${somarDiasUteis(hoje(), -4)}`, { estado: 'formacao' });
  assert.equal(r.estado, 200);
  const recebeu = ({ mensagens }) => mensagens.some((m) => m.tipo === 'atualizacao' && m.recurso === 'assiduidade' && m.id === id['5012']);
  const limite = Date.now() + 3000;
  while (!(recebeu(chefe) && recebeu(proprio)) && Date.now() < limite) await new Promise((res) => setTimeout(res, 25));
  assert.ok(recebeu(chefe), 'a chefia recebe');
  assert.ok(recebeu(proprio), 'o próprio recebe');
  await new Promise((res) => setTimeout(res, 150));
  assert.ok(!recebeu(alheio), 'uma chefia de outra unidade não recebe');
  for (const c of [chefe, proprio, alheio]) c.ws.close();
});
