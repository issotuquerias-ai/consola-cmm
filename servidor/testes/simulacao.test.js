// =====================================================================
// Testes da simulação da assiduidade (src/bd/simulacao-dia.js), chamada
// diretamente — sem HTTP — sobre uma base de dados temporária e com o relógio
// do servidor fixado (CMM_AGORA), para os resultados não dependerem do dia
// em que os testes correm. Dias usados (2026):
//   quarta 14/10 (semente às 08:00 e dia de trabalho às 10:30)
//   quinta 15/10 (dia seguinte) · sábado 17/10 (fim de semana; sexta 16/10 fica "em falta")
// Chefias da demonstração: 1100 (GM), 5001 (DTRAS), 7000 (DPTU), 7010 (UMAU),
// 8000 (DOSUAQV) e 8030 (UMOM).
// =====================================================================
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'cmm-simulacao-'));
process.env.CMM_BD = path.join(pasta, 'simulacao.sqlite');
process.env.CMM_UPLOADS = path.join(pasta, 'uploads');
process.env.CMM_AGORA = '2026-10-14 08:00';

const { db, aplicarEsquema, umaLinha, todasLinhas } = await import('../src/bd/ligacao.js');
const { semear, avisoSementeAntiga } = await import('../src/bd/semente.js');
const simulacao = await import('../src/bd/simulacao-dia.js');
const { construirUtilizador } = await import('../src/servicos/permissoes.js');
const { equipaDoDia, mapaMensal } = await import('../src/servicos/assiduidade.js');
const { PERSONAS_DEMO, PRAZO_JUSTIFICACAO_DIAS_UTEIS } = await import('../src/constantes.js');
const { hoje, horaAtual, somarDiasUteis } = await import('../src/utils.js');

aplicarEsquema();
await semear();

after(() => {
  db.close();
  fs.rmSync(pasta, { recursive: true, force: true });
});

// ---------------------------------------------------------------------
// Ajudas
// ---------------------------------------------------------------------
const CHEFIAS = ['1100', '5001', '7000', '7010', '8000', '8030'];

// Muda o relógio do servidor (o relógio anda a partir daí).
function relogio(dataHora) {
  process.env.CMM_AGORA = dataHora;
}

const pessoa = (numero) => construirUtilizador(umaLinha('SELECT * FROM funcionarios WHERE numero_mecanografico = ?', numero));

const registosDe = (data) => todasLinhas(
  `SELECT a.*, f.numero_mecanografico FROM assiduidade a JOIN funcionarios f ON f.id = a.funcionario_id WHERE a.data = ?`, data);

const ativos = () => todasLinhas('SELECT id, numero_mecanografico, trabalho_terreno, unidade_id, perfil FROM funcionarios WHERE ativo = 1');

// ---------------------------------------------------------------------
// Testes
// ---------------------------------------------------------------------
test('às 08:00: ainda não há faltas de hoje e as personas entram à sua hora (07:45–08:45), não "agora"', () => {
  assert.equal(hoje(), '2026-10-14');
  assert.ok(horaAtual() >= '08:00' && horaAtual() < '08:05');
  const deHoje = registosDe(hoje());
  assert.equal(deHoje.filter((r) => r.estado === 'falta_injustificada').length, 0, 'antes das 09:30 não há faltas de hoje');
  for (const r of deHoje.filter((x) => PERSONAS_DEMO.includes(x.numero_mecanografico))) {
    assert.equal(r.estado, 'presente');
    assert.ok(r.hora_entrada >= '07:45' && r.hora_entrada <= '08:00', `${r.numero_mecanografico} entrou às ${r.hora_entrada}`);
  }
  // Ninguém tem uma hora de entrada no futuro.
  assert.ok(deHoje.every((r) => !r.hora_entrada || r.hora_entrada <= horaAtual()));
});

test('histórico: dias passados com hora de saída; cada chefia tem uma justificação por decidir e uma indicação LTFP «alerta»', () => {
  const semSaida = umaLinha(
    `SELECT COUNT(*) AS n FROM assiduidade WHERE data < ? AND hora_entrada IS NOT NULL AND hora_saida IS NULL`, hoje()).n;
  assert.equal(semSaida, 0, 'todos os dias passados têm saída');
  assert.equal(umaLinha("SELECT COUNT(*) AS n FROM assiduidade WHERE estado = 'falta_injustificada' AND data IN (?, ?)",
    '2026-10-10', '2026-10-11').n, 0, 'nunca há faltas ao fim de semana');

  const limitePendentes = somarDiasUteis(hoje(), -PRAZO_JUSTIFICACAO_DIAS_UTEIS);
  for (const numero of CHEFIAS) {
    const u = pessoa(numero);
    const equipa = equipaDoDia(u, { data: hoje() });
    assert.ok(equipa.justificacoes.some((j) => j.data >= limitePendentes),
      `${numero}: justificação por decidir dos últimos ${PRAZO_JUSTIFICACAO_DIAS_UTEIS} dias úteis`);
    const mapa = mapaMensal(u, { mes: hoje().slice(0, 7) });
    const niveis = mapa.membros.map((m) => m.alerta_ltfp.nivel);
    assert.ok(niveis.includes('alerta'), `${numero}: alguém com a indicação LTFP «alerta» no mapa mensal`);
    assert.ok(!niveis.includes('critico'), `${numero}: ninguém passa a «crítico» com os dados da semente`);
  }
});

test('às 10:30: cada chefia vê pelo menos uma falta injustificada de hoje e alguém "No terreno"', () => {
  relogio('2026-10-14 10:30');
  const criados = simulacao.garantirAssiduidadeDoDia();
  assert.ok(criados > 0, 'as entradas e as faltas do dia aparecem ao longo da manhã');
  for (const numero of CHEFIAS) {
    const { resumo, membros } = equipaDoDia(pessoa(numero), { data: hoje() });
    assert.ok(resumo.faltas_injustificadas >= 1, `${numero}: falta injustificada hoje`);
    assert.ok(membros.some((m) => m.situacao.codigo === 'no_terreno'), `${numero}: alguém no terreno`);
    assert.ok(resumo.justificacoes_pendentes >= 1, `${numero}: justificação pendente`);
  }
  // Personas: todas ao serviço, com a sua hora habitual (nunca a hora "atual").
  const personas = registosDe(hoje()).filter((r) => PERSONAS_DEMO.includes(r.numero_mecanografico));
  assert.equal(personas.length, PERSONAS_DEMO.length);
  for (const r of personas) {
    assert.equal(r.estado, 'presente');
    assert.ok(r.hora_entrada >= '07:45' && r.hora_entrada <= '08:45', `${r.numero_mecanografico}: ${r.hora_entrada}`);
  }
  // As faltas de hoje ficam registadas às 09:30 (fim da tolerância).
  for (const r of registosDe(hoje()).filter((x) => x.estado === 'falta_injustificada')) {
    assert.equal(r.atualizado_em, `${hoje()} 09:30:00`);
  }
});

test('determinismo: o plano de cada pessoa depende só da pessoa e do dia; repetir não cria nada', () => {
  assert.equal(simulacao.garantirAssiduidadeDoDia(), 0, 'chamar de novo não muda nada');
  for (const f of ativos()) {
    for (const data of ['2026-10-14', '2026-10-17', '2026-09-30']) {
      assert.deepEqual(simulacao.planoDoDia(f, data), simulacao.planoDoDia(f, data));
      assert.deepEqual(simulacao.planoDoDia(f, data, { historico: true }), simulacao.planoDoDia(f, data, { historico: true }));
    }
  }
  // Os grupos da demonstração cobrem as unidades das chefias (a mais pequena de cada uma).
  const siglas = simulacao.gruposDaDemonstracao().map((g) => g.sigla);
  for (const sigla of ['GM', 'UMAU', 'UMOM', 'SMCRADARU']) assert.ok(siglas.includes(sigla), `grupo ${sigla}`);
  assert.ok(!siglas.includes('DPTU') && !siglas.includes('DTRAS'), 'as unidades maiores não multiplicam as faltas');
});

test('dia seguinte: o dia anterior fica com hora de saída; faltas só depois das 09:30 e sem sequências novas', () => {
  const ontem = hoje();
  relogio('2026-10-15 09:00');
  simulacao.garantirAssiduidadeDoDia();
  assert.equal(umaLinha(
    `SELECT COUNT(*) AS n FROM assiduidade WHERE data = ? AND registado_por IS NULL AND hora_entrada IS NOT NULL AND hora_saida IS NULL`,
    ontem).n, 0, 'as saídas do dia anterior foram preenchidas');
  assert.equal(registosDe(hoje()).filter((r) => r.estado === 'falta_injustificada').length, 0, '09:00: ainda dentro da tolerância');

  relogio('2026-10-15 10:30');
  simulacao.garantirAssiduidadeDoDia();
  const faltasHoje = registosDe(hoje()).filter((r) => r.estado === 'falta_injustificada');
  assert.ok(faltasHoje.length >= 4);
  // Ninguém fica com 3 faltas seguidas novas (a indicação LTFP só vem do histórico da semente).
  const anteontem = somarDiasUteis(ontem, -1);
  for (const r of faltasHoje) {
    const antes = todasLinhas("SELECT data FROM assiduidade WHERE funcionario_id = ? AND estado = 'falta_injustificada' AND data IN (?, ?)",
      r.funcionario_id, ontem, anteontem);
    assert.ok(antes.length < 2, `${r.numero_mecanografico} faltou três dias seguidos`);
  }
  for (const numero of CHEFIAS) {
    assert.ok(equipaDoDia(pessoa(numero), { data: hoje() }).resumo.faltas_injustificadas >= 1, `${numero}: falta hoje`);
  }
});

test('fim de semana: os dias em falta são preenchidos, as personas ficam de piquete e não há faltas; aviso de dados antigos', () => {
  relogio('2026-10-17 11:00');
  simulacao.garantirAssiduidadeDoDia();
  const sexta = registosDe('2026-10-16');
  assert.equal(sexta.length, ativos().length, 'a sexta-feira (servidor "desligado") foi preenchida');
  assert.ok(sexta.every((r) => !r.hora_entrada || r.hora_saida), 'com hora de saída');

  const sabado = registosDe(hoje());
  assert.equal(sabado.filter((r) => r.estado === 'falta_injustificada').length, 0);
  const personas = sabado.filter((r) => PERSONAS_DEMO.includes(r.numero_mecanografico));
  assert.equal(personas.length, PERSONAS_DEMO.length);
  assert.ok(personas.every((r) => r.estado === 'piquete'), 'personas de piquete (presença) ao fim de semana');
  // Quem chefia continua a ver alguém disponível no terreno (piquete conta como presença).
  assert.ok(equipaDoDia(pessoa('5001'), { data: hoje() }).membros.some((m) => m.situacao.codigo === 'no_terreno'));

  const aviso = avisoSementeAntiga();
  assert.equal(aviso, 'A base de dados foi criada em 14/10. Para uma demonstração com dados frescos: npm run reset');
});

test('a indicação LTFP «alerta» vem de 3 faltas seguidas da semente e essas pessoas não recebem faltas novas', () => {
  for (const numero of CHEFIAS) {
    const mapa = mapaMensal(pessoa(numero), { mes: '2026-10' });
    const seguidas = mapa.membros.filter((m) => m.alerta_ltfp.consecutivas_max >= 3);
    assert.ok(seguidas.length >= 1, `${numero}: alguém com 3 faltas seguidas`);
    for (const m of seguidas) {
      assert.equal(m.alerta_ltfp.consecutivas_max, 3, `${m.numero_mecanografico}: só as 3 faltas seguidas da semente`);
      assert.equal(m.alerta_ltfp.faltas_injustificadas_ano, 3, `${m.numero_mecanografico}: sem faltas novas`);
      assert.equal(m.alerta_ltfp.nivel, 'alerta');
      assert.match(m.alerta_ltfp.texto, /3 faltas injustificadas no ano, 3 seguidas/);
    }
  }
});
