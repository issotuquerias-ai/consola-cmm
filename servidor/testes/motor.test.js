// =====================================================================
// Testes do motor das ocorrências (servicos/ocorrencias.js), chamado
// diretamente — sem HTTP — sobre uma base de dados temporária e com o
// relógio fixo dos testes (AGORA_TESTES, em ajuda.js: um dia útil às 10:30).
// Usa apenas as personas da demonstração (números fixos na spec 05 §6)
// e siglas reais, para continuar válido quando os dados forem substituídos.
// =====================================================================
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AGORA_TESTES } from './ajuda.js';

// A configuração lê estas variáveis quando os módulos são importados,
// por isso têm de ser definidas ANTES dos imports dinâmicos abaixo.
// CMM_AGORA: a semente e a assiduidade do dia são geradas para esse momento
// (num dia útil antes das 08:45 ainda ninguém tinha entrado ao serviço e a
// Ana não aparecia "no terreno").
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'cmm-motor-'));
process.env.CMM_BD = path.join(pasta, 'motor.sqlite');
process.env.CMM_UPLOADS = path.join(pasta, 'uploads');
process.env.CMM_AGORA = AGORA_TESTES;

const { db, aplicarEsquema, umaLinha, todasLinhas, executar } = await import('../src/bd/ligacao.js');
const { semear } = await import('../src/bd/semente.js');
const { construirUtilizador, chefesDaUnidade } = await import('../src/servicos/permissoes.js');
const motor = await import('../src/servicos/ocorrencias.js');
const { aplicarResultadoVistoria } = await import('../src/servicos/obras.js');
const { agora, hoje, somarDias, dataLegivel } = await import('../src/utils.js');

aplicarEsquema();
await semear();

after(() => {
  db.close();
  fs.rmSync(pasta, { recursive: true, force: true });
});

// ---------------------------------------------------------------------
// Ajudas
// ---------------------------------------------------------------------
const pessoa = (numero) => construirUtilizador(umaLinha('SELECT * FROM funcionarios WHERE numero_mecanografico = ?', numero));
const unidade = (sigla) => umaLinha('SELECT * FROM unidades WHERE sigla = ?', sigla);

// Notificações de uma pessoa sobre uma ocorrência.
const notificacoesDe = (numero, ocorrenciaId) => todasLinhas(
  `SELECT n.* FROM notificacoes n JOIN funcionarios f ON f.id = n.funcionario_id
   WHERE f.numero_mecanografico = ? AND n.ref_tipo = 'ocorrencia' AND n.ref_id = ? ORDER BY n.id`,
  numero, ocorrenciaId
);

// Confirma que a função lança ErroHttp com o código indicado.
function falhaCom(estado, fn) {
  assert.throws(fn, (e) => {
    assert.equal(e.estado, estado, `esperava ${estado} mas recebeu ${e.estado}: ${e.message}`);
    return true;
  });
}

const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

function novaQueixa(autor, extra = {}) {
  return motor.criarOcorrencia(autor, {
    assunto: 'Teste — fuga de água', descricao: 'Água a sair do pavimento.', morada: 'Rua de Teste, 1',
    freguesia: 'Montijo e Afonsoeiro', prioridade: 'alta', canal: 'portal_queixa', municipe_nome: 'Munícipe de teste', ...extra
  });
}

// ---------------------------------------------------------------------
// Testes
// ---------------------------------------------------------------------
test('fluxo completo: GM regista → DTRAS → equipa → progresso → resolvida → encerrada', () => {
  const gm = pessoa('1101');
  const chefe = pessoa('5001');
  const ana = pessoa('5011');
  const tiago = pessoa('5012');
  const dtras = unidade('DTRAS');

  let d = novaQueixa(gm);
  assert.match(d.numero, /^OC-\d{4}-\d{4}$/);
  assert.equal(d.tipo, 'queixa');
  assert.equal(d.estado, 'registada');
  assert.equal(d.unidade_origem.sigla, 'GM');
  assert.equal(d.unidade_atual.sigla, 'GM');
  assert.equal(d.freguesia, 'União das Freguesias de Montijo e Afonsoeiro', 'freguesia guardada com o nome oficial');
  assert.ok(d.acoes_permitidas.includes('encaminhar'));
  assert.ok(d.acoes_permitidas.includes('arquivar'));

  // Quem não pode ver a ocorrência não pode agir (403).
  falhaCom(403, () => motor.executarAcao('encaminhar', d.id, ana, { unidade_id: dtras.id }));

  d = motor.executarAcao('encaminhar', d.id, gm, { unidade_id: dtras.id, mensagem: 'Competência dos SMAS.' });
  assert.equal(d.estado, 'encaminhada');
  assert.equal(d.unidade_atual.sigla, 'DTRAS');
  // Notificações: os chefes da unidade de destino (e não quem encaminhou).
  const chefes = chefesDaUnidade(dtras.id);
  assert.ok(chefes.includes(chefe.id));
  assert.ok(chefes.includes(pessoa('5000').id), 'o Diretor Delegado gere todo o SMAS');
  assert.match(notificacoesDe('5001', d.id)[0].titulo, new RegExp(`Nova ocorrência encaminhada: ${d.numero}`));
  assert.equal(notificacoesDe('1101', d.id).length, 0);

  // Permissões e estados.
  falhaCom(403, () => motor.executarAcao('enviar_equipa', d.id, gm, { funcionario_ids: [ana.id] }));
  falhaCom(409, () => motor.executarAcao('marcar_resolvida', d.id, chefe, {}));
  falhaCom(400, () => motor.executarAcao('enviar_equipa', d.id, chefe, { funcionario_ids: [gm.id] }));
  falhaCom(400, () => motor.executarAcao('enviar_equipa', d.id, chefe, { funcionario_ids: [] }));

  d = motor.executarAcao('enviar_equipa', d.id, chefe, { funcionario_ids: [ana.id, tiago.id], instrucoes: 'Isolar a conduta.' });
  assert.equal(d.estado, 'atribuida');
  assert.equal(d.equipa_total, 2);
  const tarefa = notificacoesDe('5011', d.id)[0];
  assert.equal(tarefa.tipo, 'tarefa');
  assert.equal(tarefa.titulo, `Nova tarefa: ${d.numero}`);
  assert.equal(tarefa.urgente, 1, 'prioridade alta → urgente');
  falhaCom(400, () => motor.executarAcao('enviar_equipa', d.id, chefe, { funcionario_ids: [ana.id] }));

  const vistaAna = motor.carregarDetalhe(d.id, ana, { marcarVisto: true });
  assert.ok(vistaAna.acoes_permitidas.includes('progresso'));
  assert.ok(vistaAna.equipa.find((m) => m.funcionario_id === ana.id).visto_em, 'visto_em preenchido ao abrir');
  assert.deepEqual(vistaAna.minha_participacao.estado, 'notificado');

  d = motor.executarAcao('progresso', d.id, ana, { estado: 'a_caminho' });
  assert.equal(d.estado, 'atribuida');
  assert.ok(notificacoesDe('5001', d.id).some((n) => n.titulo.includes('está a caminho')));
  falhaCom(409, () => motor.executarAcao('progresso', d.id, ana, { estado: 'a_caminho' }));
  falhaCom(400, () => motor.executarAcao('progresso', d.id, ana, { estado: 'voar' }));

  d = motor.executarAcao('progresso', d.id, ana, { estado: 'no_local', mensagem: 'Cheguei.' });
  assert.equal(d.estado, 'em_curso');
  const membrosHoje = motor.membrosDaUnidade(dtras.id);
  assert.equal(membrosHoje.find((m) => m.id === ana.id).situacao.codigo, 'no_terreno');

  d = motor.executarAcao('progresso', d.id, ana, { estado: 'concluido', mensagem: 'Conduta reparada.' });
  assert.equal(d.estado, 'em_curso', 'ainda falta o Tiago');
  assert.equal(d.equipa_concluidos, 1);
  falhaCom(403, () => motor.executarAcao('progresso', d.id, ana, { estado: 'concluido' }));

  motor.executarAcao('progresso', d.id, tiago, { estado: 'a_caminho' });
  motor.executarAcao('progresso', d.id, tiago, { estado: 'no_local' });
  d = motor.executarAcao('progresso', d.id, tiago, { estado: 'concluido' });
  assert.equal(d.estado, 'resolvida');
  assert.ok(notificacoesDe('5001', d.id).some((n) => n.titulo === `Trabalho concluído em ${d.numero} — ocorrência pronta para encerramento`));

  falhaCom(400, () => motor.executarAcao('encerrar', d.id, chefe, {}));
  d = motor.executarAcao('encerrar', d.id, chefe, { resposta_municipe: 'A conduta foi reparada. Obrigado.' });
  assert.equal(d.estado, 'encerrada');
  assert.ok(d.encerrada_em);
  assert.equal(d.resposta_municipe, 'A conduta foi reparada. Obrigado.');
  assert.ok(notificacoesDe('1101', d.id).some((n) => n.titulo === `Ocorrência encerrada: ${d.numero}`));
  falhaCom(409, () => motor.executarAcao('encerrar', d.id, chefe, { resposta_municipe: 'outra vez' }));

  assert.deepEqual(d.historico.map((h) => h.acao), [
    'criada', 'encaminhada', 'equipa_enviada', 'a_caminho', 'no_local', 'trabalho_concluido',
    'a_caminho', 'no_local', 'trabalho_concluido', 'resolvida', 'encerrada'
  ]);
  assert.equal(d.historico[1].unidade_de_sigla, 'GM');
  assert.equal(d.historico[1].unidade_para_sigla, 'DTRAS');

  // Reabrir: volta a "encaminhada" e a equipa anterior deixa de estar ativa.
  d = motor.executarAcao('reabrir', d.id, chefe, { motivo: 'O munícipe diz que a fuga voltou.' });
  assert.equal(d.estado, 'encaminhada');
  assert.equal(d.encerrada_em, null);
  assert.equal(d.equipa_total, 0);
  d = motor.executarAcao('enviar_equipa', d.id, chefe, { funcionario_ids: [ana.id] });
  assert.equal(d.estado, 'atribuida', 'a mesma pessoa pode voltar a ser enviada');
});

test('registar e encaminhar + informar estado com previsão', () => {
  const gm = pessoa('1101');
  const chefe = pessoa('5001');
  let d = novaQueixa(gm, { unidade_destino_id: unidade('DTRAS').id });
  assert.equal(d.estado, 'encaminhada');
  assert.deepEqual(d.historico.map((h) => h.acao), ['criada', 'encaminhada']);

  falhaCom(400, () => motor.executarAcao('informar_estado', d.id, chefe, { estado: 'em_espera' }));
  falhaCom(400, () => motor.executarAcao('informar_estado', d.id, chefe, { estado: 'em_espera', mensagem: 'x', previsao_conclusao: '2026-13-40' }));
  const previsao = somarDias(hoje(), 4);
  d = motor.executarAcao('informar_estado', d.id, chefe, {
    estado: 'em_espera', mensagem: 'Reparação exige abertura de vala.', previsao_conclusao: previsao
  });
  assert.equal(d.estado, 'em_espera');
  assert.equal(d.previsao_conclusao, previsao);
  // Destinatários: quem criou e os chefes da origem (GM).
  const [, mes] = previsao.split('-');
  for (const numero of ['1101', '1100']) {
    const n = notificacoesDe(numero, d.id).find((x) => x.titulo.startsWith('Atualização'));
    assert.ok(n, `falta a notificação de atualização para ${numero}`);
    assert.match(n.titulo, new RegExp(`Em espera \\(previsão \\d{2}/${mes}\\)`));
  }
  assert.equal(notificacoesDe('5001', d.id).filter((n) => n.titulo.startsWith('Atualização')).length, 0, 'quem informou não é notificado');
  falhaCom(409, () => motor.executarAcao('devolver', d.id, chefe, { motivo: 'não é nosso' }));
});

test('devolver à triagem e arquivar', () => {
  const gm = pessoa('1101');
  const chefe = pessoa('5001');
  let d = novaQueixa(gm, { unidade_destino_id: unidade('DTRAS').id });
  falhaCom(400, () => motor.executarAcao('devolver', d.id, chefe, {}));
  d = motor.executarAcao('devolver', d.id, chefe, { motivo: 'Não é da competência dos SMAS.' });
  assert.equal(d.estado, 'registada');
  assert.equal(d.unidade_atual.sigla, 'GM');
  assert.ok(notificacoesDe('1101', d.id).some((n) => n.titulo.startsWith('Ocorrência devolvida à triagem')));
  assert.ok(motor.carregarDetalhe(d.id, chefe), 'o chefe que devolveu continua a poder ver');

  falhaCom(400, () => motor.executarAcao('arquivar', d.id, gm, {}));
  d = motor.executarAcao('arquivar', d.id, gm, { motivo: 'Competência da PSP.' });
  assert.equal(d.estado, 'arquivada');
  falhaCom(409, () => motor.guardarAnexo(d.id, gm, { imagem: PNG_1X1 }));
});

test('tipo de ocorrência conforme quem cria (interna, proteção civil) e 403 para trabalhadores', () => {
  const chefeObras = pessoa('8030');
  let d = motor.criarOcorrencia(chefeObras, { assunto: 'Passeio levantado', descricao: 'Detetado pela equipa.' });
  assert.equal(d.tipo, 'interna');
  assert.equal(d.estado, 'encaminhada');
  assert.equal(d.unidade_atual.sigla, 'UMOM');
  assert.equal(d.canal, 'interno');

  d = motor.criarOcorrencia(chefeObras, { assunto: 'Tampa de saneamento solta', descricao: 'Na via.', unidade_destino_id: unidade('DTRAS').id });
  assert.equal(d.unidade_atual.sigla, 'DTRAS');
  assert.ok(notificacoesDe('5001', d.id).length >= 1);

  const tecnicoPC = pessoa('9003');
  d = motor.criarOcorrencia(tecnicoPC, { assunto: 'Árvore caída', descricao: 'Bloqueia a estrada.', prioridade: 'urgente' });
  assert.equal(d.tipo, 'protecao_civil');
  assert.match(d.numero, /^PC-\d{4}-\d{4}$/);
  assert.equal(d.unidade_atual.sigla, 'SMPC');
  assert.ok(notificacoesDe('9002', d.id).length >= 1, 'o coordenador municipal é chefe do SMPC');
  assert.ok(notificacoesDe('9002', d.id).every((n) => n.titulo.startsWith('EXERCÍCIO · ')), 'ocorrências PC são de exercício');
  d = motor.criarOcorrencia(tecnicoPC, { assunto: 'Cabo caído', descricao: 'Risco.', unidade_destino_id: unidade('UMOM').id });
  assert.equal(d.unidade_atual.sigla, 'UMOM');

  falhaCom(403, () => motor.criarOcorrencia(pessoa('5011'), { assunto: 'x', descricao: 'y' }));
  falhaCom(400, () => motor.criarOcorrencia(pessoa('1101'), { assunto: 'x', descricao: 'y', freguesia: 'Lisboa' }));
  falhaCom(400, () => motor.criarOcorrencia(pessoa('1101'), { descricao: 'sem assunto' }));
});

test('vistoria: agenda, exige resultado e aplica-o à obra', () => {
  const umau = unidade('UMAU');
  const eng1 = pessoa('7011');
  const eng2 = pessoa('7012');
  const { lastInsertRowid: obraId } = executar(
    `INSERT INTO obras (codigo, designacao, tipo, estado, percentagem, unidade_id, tecnico_id, criada_em, atualizada_em, freguesia)
     VALUES ('TESTE-1/2026', 'Obra de teste', 'loteamento', 'em_curso', 90, ?, ?, ?, ?, 'Canha')`,
    umau.id, eng1.id, agora(), agora()
  );

  falhaCom(403, () => motor.criarVistoria(eng1, obraId, { tipo_vistoria: 'rececao_provisoria', data_agendada: `${hoje()} 10:00`, funcionario_ids: [eng1.id] }));
  falhaCom(400, () => motor.criarVistoria(pessoa('7000'), obraId, { tipo_vistoria: 'inventada', data_agendada: `${hoje()} 10:00`, funcionario_ids: [eng1.id] }));

  const { obra, vistoria } = motor.criarVistoria(pessoa('7000'), obraId, {
    tipo_vistoria: 'rececao_provisoria', data_agendada: `${somarDias(hoje(), 1)} 10:00`, funcionario_ids: [eng1.id, eng2.id]
  });
  assert.match(vistoria.numero, /^VT-\d{4}-\d{4}$/);
  assert.equal(vistoria.estado, 'atribuida');
  assert.equal(vistoria.tipo_vistoria, 'rececao_provisoria');
  assert.equal(vistoria.assunto, 'Vistoria de receção provisória — Obra de teste');
  assert.equal(vistoria.obra.codigo, 'TESTE-1/2026');
  assert.equal(vistoria.freguesia, 'Canha');
  assert.equal(obra.estado, 'aguarda_vistoria');
  const aviso = notificacoesDe('7011', vistoria.id)[0];
  assert.equal(aviso.titulo, `Vistoria agendada: ${vistoria.numero}`);
  // sem repetir "Vistoria" nem a morada: tipo, obra e data
  assert.equal(aviso.mensagem, `Vistoria de receção provisória — obra TESTE-1/2026, ${dataLegivel(`${somarDias(hoje(), 1)} 10:00`)}`);

  falhaCom(400, () => motor.executarAcao('progresso', vistoria.id, eng1, { estado: 'concluido' }));
  const historicoObra = () => todasLinhas('SELECT mensagem FROM obra_historico WHERE obra_id = ? ORDER BY id', obraId).map((h) => h.mensagem);
  let d = motor.executarAcao('progresso', vistoria.id, eng1, { estado: 'concluido', resultado_vistoria: 'aprovada', mensagem: 'Tudo conforme.' });
  assert.equal(d.resultado_vistoria, 'aprovada', 'resultado provisório (o do 1.º elemento)');
  assert.equal(d.estado, 'atribuida');
  let o = umaLinha('SELECT * FROM obras WHERE id = ?', obraId);
  assert.equal(o.estado, 'aguarda_vistoria', 'a obra só muda quando toda a equipa concluiu');
  assert.ok(!historicoObra().some((m) => m.startsWith('Vistoria aprovada')));
  d = motor.executarAcao('progresso', vistoria.id, eng2, { estado: 'concluido', resultado_vistoria: 'aprovada', mensagem: 'Auto lavrado.' });
  assert.equal(d.estado, 'resolvida');
  assert.equal(d.resultado_vistoria, 'aprovada');
  o = umaLinha('SELECT * FROM obras WHERE id = ?', obraId);
  assert.equal(o.estado, 'rececao_provisoria');
  assert.equal(o.percentagem, 100);
  const historico = historicoObra();
  assert.ok(historico.some((m) => m.startsWith('Vistoria agendada')));
  assert.equal(historico.filter((m) => m.startsWith('Vistoria aprovada')).length, 1, 'o resultado é aplicado uma só vez');
  assert.ok(historico.some((m) => m === `Vistoria aprovada (${vistoria.numero}): Auto lavrado.`));
  // cada elemento continua com o seu resultado no histórico da ocorrência
  const resultados = todasLinhas("SELECT mensagem FROM ocorrencia_historico WHERE ocorrencia_id = ? AND acao = 'vistoria_resultado' ORDER BY id", vistoria.id);
  assert.deepEqual(resultados.map((h) => h.mensagem), ['Aprovada: Tudo conforme.', 'Aprovada: Auto lavrado.']);
  assert.match(d.historico.find((h) => h.acao === 'resolvida').mensagem, /Resultado da vistoria: Aprovada\.$/);

  // Resultados diferentes na equipa: prevalece o mais grave (reprovada > com reservas > aprovada).
  executar("UPDATE obras SET estado = 'em_curso' WHERE id = ?", obraId);
  const eng3 = pessoa('7014');
  const v2 = motor.criarVistoria(pessoa('7000'), obraId, {
    tipo_vistoria: 'vistoria_utilizacao', data_agendada: `${somarDias(hoje(), 1)} 11:00`, funcionario_ids: [eng1.id, eng2.id, eng3.id]
  }).vistoria;
  motor.executarAcao('progresso', v2.id, eng1, { estado: 'concluido', resultado_vistoria: 'aprovada', mensagem: 'Conforme.' });
  d = motor.executarAcao('progresso', v2.id, eng2, { estado: 'concluido', resultado_vistoria: 'aprovada_reservas', mensagem: 'Falta a sinalética.' });
  assert.equal(d.resultado_vistoria, 'aprovada_reservas');
  assert.equal(umaLinha('SELECT estado FROM obras WHERE id = ?', obraId).estado, 'aguarda_vistoria');
  d = motor.executarAcao('progresso', v2.id, eng3, { estado: 'concluido', resultado_vistoria: 'aprovada', mensagem: 'Sem reparos.' });
  assert.equal(d.estado, 'resolvida');
  assert.equal(d.resultado_vistoria, 'aprovada_reservas');
  assert.match(d.historico.find((h) => h.acao === 'resolvida').mensagem, /Aprovada com reservas \(resultados diferentes na equipa/);
  o = umaLinha('SELECT * FROM obras WHERE id = ?', obraId);
  assert.equal(o.estado, 'em_curso', 'aprovada com reservas + autorização de utilização → em curso');
  const entradas = historicoObra().filter((m) => m.includes(`(${v2.numero})`) && m.startsWith('Vistoria aprovada com reservas'));
  assert.equal(entradas.length, 1);
  assert.match(entradas[0], /resultados diferentes na equipa \(.*aprovada com reservas.*\) — prevalece o mais grave\. Falta a sinalética\.$/);

  // Regra completa (spec 05 "OBRAS"), aplicada diretamente.
  const casos = [
    ['reprovada', 'rececao_provisoria', 'em_curso'],
    ['aprovada_reservas', 'vistoria_utilizacao', 'em_curso'],
    ['aprovada', 'fiscalizacao', 'em_curso'],
    ['aprovada', 'rececao_definitiva', 'concluida'],
    ['aprovada', 'vistoria_utilizacao', 'concluida']
  ];
  for (const [resultado, tipo, esperado] of casos) {
    executar("UPDATE obras SET estado = 'aguarda_vistoria', percentagem = 95, data_conclusao = NULL WHERE id = ?", obraId);
    const r = aplicarResultadoVistoria(obraId, { resultado, tipo_vistoria: tipo, relatorio: 'teste' });
    assert.equal(r.estado_novo, esperado, `${resultado} + ${tipo}`);
    const linha = umaLinha('SELECT * FROM obras WHERE id = ?', obraId);
    if (esperado === 'concluida') {
      assert.equal(linha.percentagem, 100);
      assert.equal(linha.data_conclusao, hoje());
    }
  }
  executar("UPDATE obras SET estado = 'suspensa' WHERE id = ?", obraId);
  assert.equal(aplicarResultadoVistoria(obraId, { resultado: 'aprovada', tipo_vistoria: 'rececao_definitiva' }).estado_novo, 'suspensa');
});

test('fotografias: grava com nome aleatório e rejeita formatos inválidos', () => {
  const gm = pessoa('1101');
  const d0 = novaQueixa(gm);
  const d = motor.guardarAnexo(d0.id, gm, { imagem: `data:image/png;base64,${PNG_1X1}`, legenda: 'Vista geral' });
  assert.equal(d.anexos.length, 1);
  assert.match(d.anexos[0].url, /^\/uploads\/ocorrencias\/[0-9a-f-]{36}\.png$/);
  const ficheiro = path.join(process.env.CMM_UPLOADS, d.anexos[0].url.replace('/uploads/', ''));
  assert.ok(fs.existsSync(ficheiro));
  assert.equal(d.historico.at(-1).acao, 'anexo');

  falhaCom(400, () => motor.guardarAnexo(d0.id, gm, { imagem: Buffer.from('olá, não sou uma imagem').toString('base64') }));
  falhaCom(400, () => motor.guardarAnexo(d0.id, gm, { imagem: 'isto não é base64!' }));
  falhaCom(400, () => motor.guardarAnexo(d0.id, gm, {}));
  falhaCom(403, () => motor.guardarAnexo(d0.id, pessoa('5011'), { imagem: PNG_1X1 }));
});

test('membros da unidade: chefes primeiro, subunidades incluídas, situação calculada', () => {
  const membros = motor.membrosDaUnidade(unidade('DTRAS').id);
  assert.equal(membros[0].numero_mecanografico, '5001');
  const enc = membros.find((m) => m.numero_mecanografico === '5010');
  assert.equal(enc.unidade_sigla, 'SMCRADARU');
  for (const m of membros) {
    assert.ok(m.situacao.codigo && m.situacao.rotulo && m.situacao.cor, `situação incompleta para ${m.nome}`);
  }
  const resumo = motor.listarResumo('o.unidade_atual_id = ?', [unidade('DTRAS').id], motor.ORDEM_PADRAO, 50, pessoa('5011').id);
  assert.ok(resumo.length >= 1);
  assert.ok('minha_participacao' in resumo[0]);
});

// ---------------------------------------------------------------------
// Correções da revisão (B1–B6) e segurança (#1 e #8)
// ---------------------------------------------------------------------
const titulos = (numero, id) => notificacoesDe(numero, id).map((n) => n.titulo);

test('B1/B2: reabrir avisa a chefia da unidade atual; queixa arquivada na triagem volta a «registada»', () => {
  const gm = pessoa('1101');
  const chefe = pessoa('5001');
  let d = novaQueixa(gm, { unidade_destino_id: unidade('DTRAS').id });
  d = motor.executarAcao('enviar_equipa', d.id, chefe, { funcionario_ids: [pessoa('5011').id] });
  d = motor.executarAcao('encerrar', d.id, chefe, { resposta_municipe: 'A fuga foi reparada.' });
  // O atendimento (unidade de origem) reabre: a chefia da DTRAS, onde a ocorrência está, é avisada.
  d = motor.executarAcao('reabrir', d.id, gm, { motivo: 'O munícipe diz que a fuga voltou.' });
  assert.equal(d.estado, 'encaminhada');
  assert.equal(d.unidade_atual.sigla, 'DTRAS');
  assert.ok(titulos('5001', d.id).includes(`Ocorrência reaberta: ${d.numero}`));

  let q = novaQueixa(gm, { assunto: 'Queixa duplicada' });
  q = motor.executarAcao('arquivar', q.id, gm, { motivo: 'Duplicada.' });
  q = motor.executarAcao('reabrir', q.id, gm, { motivo: 'Afinal não era duplicada.' });
  assert.equal(q.estado, 'registada', 'volta à triagem e não fica «encaminhada» no atendimento');
  assert.equal(q.unidade_atual.sigla, 'GM');
  assert.ok(q.acoes_permitidas.includes('encaminhar'));
});

test('B3: retirar elementos recalcula o estado e avisa quem deixa a equipa', () => {
  const gm = pessoa('1101');
  const chefe = pessoa('5001');
  const ana = pessoa('5011');
  const tiago = pessoa('5012');
  const dtras = unidade('DTRAS').id;

  // Todos os que ficam já concluíram → resolvida.
  let d = novaQueixa(gm, { unidade_destino_id: dtras });
  motor.executarAcao('enviar_equipa', d.id, chefe, { funcionario_ids: [ana.id, tiago.id] });
  motor.executarAcao('progresso', d.id, ana, { estado: 'concluido', mensagem: 'Feito.' });
  d = motor.executarAcao('remover_membro', d.id, chefe, { funcionario_id: tiago.id });
  assert.equal(d.estado, 'resolvida');
  assert.ok(titulos('5012', d.id).includes(`Tarefa terminada: ${d.numero}`), 'quem sai é avisado');

  // Ninguém fica na equipa → volta a «encaminhada» (a chefia decide quem envia).
  let e = novaQueixa(gm, { unidade_destino_id: dtras });
  motor.executarAcao('enviar_equipa', e.id, chefe, { funcionario_ids: [ana.id] });
  e = motor.executarAcao('remover_membro', e.id, chefe, { funcionario_id: ana.id });
  assert.equal(e.estado, 'encaminhada');
  assert.equal(e.equipa_total, 0);

  // «Em espera» sem equipa continua em espera (ex.: à espera de material).
  let w = novaQueixa(gm, { unidade_destino_id: dtras });
  motor.executarAcao('enviar_equipa', w.id, chefe, { funcionario_ids: [ana.id] });
  motor.executarAcao('informar_estado', w.id, chefe, { estado: 'em_espera', mensagem: 'Aguarda material.' });
  w = motor.executarAcao('remover_membro', w.id, chefe, { funcionario_id: ana.id });
  assert.equal(w.estado, 'em_espera');

  // Encaminhar para outra unidade avisa a equipa que deixa a ocorrência.
  let x = novaQueixa(gm, { unidade_destino_id: dtras });
  motor.executarAcao('enviar_equipa', x.id, chefe, { funcionario_ids: [tiago.id] });
  x = motor.executarAcao('encaminhar', x.id, chefe, { unidade_id: unidade('UMOM').id });
  assert.ok(notificacoesDe('5012', x.id).some((n) => n.titulo === `Tarefa terminada: ${x.numero}` && /UMOM/.test(n.mensagem)));
});

test('B4/B5: previsão no passado → 400; encaminhar e reabrir limpam a previsão; chegar ao local tira de «em espera»', () => {
  const gm = pessoa('1101');
  const chefe = pessoa('5001');
  const ana = pessoa('5011');
  let d = novaQueixa(gm, { unidade_destino_id: unidade('DTRAS').id });
  falhaCom(400, () => motor.executarAcao('informar_estado', d.id, chefe,
    { estado: 'em_espera', mensagem: 'Aguarda material.', previsao_conclusao: somarDias(hoje(), -1) }));
  motor.executarAcao('enviar_equipa', d.id, chefe, { funcionario_ids: [ana.id] });
  d = motor.executarAcao('informar_estado', d.id, chefe,
    { estado: 'em_espera', mensagem: 'Aguarda material.', previsao_conclusao: somarDias(hoje(), 3) });
  assert.equal(d.previsao_conclusao, somarDias(hoje(), 3));
  motor.executarAcao('progresso', d.id, ana, { estado: 'a_caminho' });
  d = motor.executarAcao('progresso', d.id, ana, { estado: 'no_local' });
  assert.equal(d.estado, 'em_curso', 'o trabalho recomeçou');
  d = motor.executarAcao('encaminhar', d.id, chefe, { unidade_id: unidade('UMOM').id });
  assert.equal(d.previsao_conclusao, null, 'a nova unidade dará a sua previsão');

  const umom = pessoa('8030');
  d = motor.executarAcao('informar_estado', d.id, umom, { estado: 'em_curso', mensagem: 'Em análise.', previsao_conclusao: hoje() });
  assert.equal(d.previsao_conclusao, hoje(), 'hoje ainda é aceite');
  d = motor.executarAcao('encerrar', d.id, umom, { resposta_municipe: 'Concluído.' });
  d = motor.executarAcao('reabrir', d.id, umom, { motivo: 'Voltou a acontecer.' });
  assert.equal(d.previsao_conclusao, null);
});

test('B6 e segurança #1: vistorias só para obras das unidades geridas, não arquivadas, e nunca no passado', () => {
  const umau = unidade('UMAU');
  const eng = pessoa('7011');
  const { lastInsertRowid: obraId } = executar(
    `INSERT INTO obras (codigo, designacao, tipo, estado, percentagem, unidade_id, criada_em, atualizada_em)
     VALUES ('TESTE-2/2026', 'Obra de teste 2', 'particular', 'em_curso', 50, ?, ?, ?)`,
    umau.id, agora(), agora()
  );
  const pedido = (extra = {}) => ({
    tipo_vistoria: 'fiscalizacao', data_agendada: `${somarDias(hoje(), 2)} 10:00`, funcionario_ids: [eng.id], ...extra
  });
  falhaCom(400, () => motor.criarVistoria(pessoa('7000'), obraId, pedido({ data_agendada: `${somarDias(hoje(), -1)} 10:00` })));
  falhaCom(403, () => motor.criarVistoria(pessoa('8030'), obraId, pedido()));   // a UMOM não gere a obra da UMAU
  falhaCom(400, () => motor.criarOcorrencia(pessoa('7000'),
    { tipo: 'vistoria', obra_id: obraId, assunto: 'x', descricao: 'y', ...pedido() }));
  executar("UPDATE obras SET estado = 'arquivada' WHERE id = ?", obraId);
  falhaCom(409, () => motor.criarVistoria(pessoa('7000'), obraId, pedido()));

  // O tipo de vistoria continua a ser reconhecido no formato antigo do assunto.
  executar("UPDATE obras SET estado = 'em_curso' WHERE id = ?", obraId);
  const { vistoria } = motor.criarVistoria(pessoa('7000'), obraId, pedido());
  assert.equal(vistoria.tipo_vistoria, 'fiscalizacao');
  assert.match(vistoria.assunto, /^Vistoria de fiscalização — /);
  executar("UPDATE ocorrencias SET assunto = 'Vistoria (Fiscalização de obra) — Obra de teste 2' WHERE id = ?", vistoria.id);
  assert.equal(motor.carregarDetalhe(vistoria.id, null).tipo_vistoria, 'fiscalizacao');
});

test('segurança #8: valores herdados (constructor, toString) não passam nas validações', () => {
  const gm = pessoa('1101');
  const chefe = pessoa('5001');
  const ana = pessoa('5011');
  falhaCom(400, () => novaQueixa(gm, { prioridade: 'constructor' }));
  falhaCom(400, () => novaQueixa(gm, { canal: 'toString' }));
  const d = novaQueixa(gm, { unidade_destino_id: unidade('DTRAS').id });
  motor.executarAcao('enviar_equipa', d.id, chefe, { funcionario_ids: [ana.id] });
  falhaCom(400, () => motor.executarAcao('progresso', d.id, ana, { estado: 'constructor' }));
  falhaCom(400, () => motor.executarAcao('constructor', d.id, chefe, {}));
  falhaCom(400, () => motor.executarAcao('toString', d.id, chefe, {}));
  const obra = umaLinha("SELECT id FROM obras WHERE unidade_id = ? AND estado <> 'arquivada' LIMIT 1", unidade('UMAU').id);
  falhaCom(400, () => motor.criarVistoria(pessoa('7000'), obra.id,
    { tipo_vistoria: 'constructor', data_agendada: `${somarDias(hoje(), 1)} 10:00`, funcionario_ids: [pessoa('7011').id] }));
});
