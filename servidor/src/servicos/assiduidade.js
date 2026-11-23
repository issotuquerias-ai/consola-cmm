// =====================================================================
// Serviço de assiduidade (LTFP — Lei n.º 35/2014): registo de entrada e de
// saída, alterações feitas pela chefia, justificação de faltas (prazo de
// 5 dias úteis) e decisão da chefia, resumo da equipa e mapa mensal com os
// limites disciplinares das faltas injustificadas (alínea g) do n.º 3 do art. 297.º da LTFP).
// As rotas /api/assiduidade são uma camada fina por cima destas funções.
// =====================================================================
import { umaLinha, todasLinhas, executar, transacao, marcadores } from '../bd/ligacao.js';
import { ESTADOS_ASSIDUIDADE, PRAZO_JUSTIFICACAO_DIAS_UTEIS, LIMITES_FALTAS_INJUSTIFICADAS } from '../constantes.js';
import {
  agora, hoje, horaAtual, somarDias, somarDiasUteis, diaNaoUtil, dataValida, dataCurta, texto, inteiro, ErroHttp, nomeCurto,
  ehChave, pluralizar
} from '../utils.js';
import { podeGerirFuncionario, chefesDaUnidade, chefiasQueDecidem, ehParNaUnidade } from './permissoes.js';
import { membrosDaUnidade } from './ocorrencias.js';
import { notificar, avisarAtualizacaoPara } from './notificacoes.js';

// Avisa em tempo real que a assiduidade da pessoa mudou — só ao próprio e às chefias
// (as únicas pessoas que a veem), e não a todo o município.
function avisarAssiduidade(funcionarioId, unidadeId) {
  avisarAtualizacaoPara([funcionarioId, ...chefesDaUnidade(unidadeId)], 'assiduidade', funcionarioId);
}

// Registo com o nome de quem o registou/alterou (o mesmo SELECT em todo o lado).
const SELECT_REGISTO = `
  SELECT a.id, a.funcionario_id, a.data, a.estado, a.hora_entrada, a.hora_saida, a.justificacao,
         a.justificacao_estado, a.observacoes, a.registado_por, r.nome AS registado_por_nome, a.atualizado_em
  FROM assiduidade a LEFT JOIN funcionarios r ON r.id = a.registado_por`;

// ---------------------------------------------------------------------
// Ajudas
// ---------------------------------------------------------------------

// Como conta um estado: 'presenca' | 'ausencia_justificada' | 'ausencia_injustificada' | 'folga'.
function contaComo(estado) {
  return ESTADOS_ASSIDUIDADE[estado]?.conta_como ?? null;
}

/** Último dia para justificar uma falta: data da falta + 5 dias úteis (sem fins de semana nem feriados). */
export function prazoJustificacao(data) {
  return somarDiasUteis(data, PRAZO_JUSTIFICACAO_DIAS_UTEIS);
}

/**
 * Acrescenta ao registo o prazo de justificação e se ainda pode ser justificado
 * (só faltas injustificadas, dentro do prazo e sem uma justificação à espera de decisão).
 */
export function formatarRegisto(linha) {
  if (!linha) return null;
  const ehFalta = linha.estado === 'falta_injustificada';
  const prazo = ehFalta ? prazoJustificacao(linha.data) : null;
  return {
    ...linha,
    prazo_justificacao: prazo,
    pode_justificar: ehFalta && linha.justificacao_estado !== 'pendente' && hoje() <= prazo
  };
}

function lerRegisto(funcionarioId, data) {
  return formatarRegisto(umaLinha(`${SELECT_REGISTO} WHERE a.funcionario_id = ? AND a.data = ?`, funcionarioId, data));
}

// 'HH:MM' válido. undefined = campo não enviado (mantém), null = limpar.
// "rotulo" é o nome do campo na mensagem de erro (ex.: 'hora de entrada').
function lerHora(valor, rotulo) {
  if (valor === undefined) return undefined;
  if (valor === null || String(valor).trim() === '') return null;
  const hora = String(valor).trim();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) throw new ErroHttp(400, `Hora inválida em «${rotulo}» (use HH:MM).`);
  return hora;
}

/** Valida uma data 'AAAA-MM-DD' vinda do pedido (por omissão, hoje). */
export function lerData(valor, porOmissao = hoje()) {
  if (valor === undefined || valor === null || valor === '') return porOmissao;
  const data = String(valor).trim();
  if (!dataValida(data)) throw new ErroHttp(400, 'Data inválida (use AAAA-MM-DD).');
  return data;
}

/** Valida um mês 'AAAA-MM' (por omissão, o mês atual). */
export function lerMes(valor) {
  if (valor === undefined || valor === null || valor === '') return hoje().slice(0, 7);
  const mes = String(valor).trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new ErroHttp(400, 'Mês inválido (use AAAA-MM).');
  return mes;
}

// Todos os dias de um mês: ['2026-10-01', ..., '2026-10-31'].
function diasDoMes(mes) {
  const dias = [];
  for (let d = `${mes}-01`; d.startsWith(mes); d = somarDias(d, 1)) dias.push(d);
  return dias;
}

// Conta os registos por estado: { presente: 18, ferias: 2, ... }.
function contarPorEstado(registos) {
  const totais = {};
  for (const r of registos) totais[r.estado] = (totais[r.estado] ?? 0) + 1;
  return totais;
}

// A chefia pode gerir a assiduidade desta pessoa? Nunca a própria, nunca a de um par
// (ou de uma chefia acima) da mesma unidade, e só nas unidades que chefia.
function verificarChefia(chefe, funcionarioId) {
  const id = inteiro(funcionarioId);
  const funcionario = id === null ? null : umaLinha('SELECT id, nome, perfil, unidade_id FROM funcionarios WHERE id = ?', id);
  if (!funcionario) throw new ErroHttp(404, 'Trabalhador não encontrado.');
  if (funcionario.id === chefe.id) {
    throw new ErroHttp(403, 'Não pode alterar a sua própria assiduidade: peça à sua chefia.');
  }
  if (ehParNaUnidade({ perfil: chefe.perfil, unidade_id: chefe.unidade.id }, funcionario)) {
    throw new ErroHttp(403, 'Não pode gerir a assiduidade de um par ou de uma chefia da sua unidade: compete à chefia acima.');
  }
  if (!podeGerirFuncionario(chefe, funcionario.id)) {
    throw new ErroHttp(403, 'Só pode gerir a assiduidade de quem trabalha nas unidades que chefia.');
  }
  return funcionario;
}

// ---------------------------------------------------------------------
// Trabalhador: entrada, saída e justificação
// ---------------------------------------------------------------------

/**
 * Regista a entrada de hoje (POST /entrada). Regras:
 *  - sem registo → cria "presente" com a hora atual;
 *  - já tem hora de entrada → 409;
 *  - registo de presença sem hora (teletrabalho, piquete...) → acrescenta a hora;
 *  - folga/tolerância → passa a "presente" (veio trabalhar num dia de descanso);
 *  - ausência (férias, doença, falta...) → 409: a chefia tem de corrigir o registo.
 */
export function registarEntrada(utilizador) {
  const data = hoje();
  const hora = horaAtual();
  const quando = agora();
  transacao(() => {
    const atual = umaLinha('SELECT * FROM assiduidade WHERE funcionario_id = ? AND data = ?', utilizador.id, data);
    if (!atual) {
      executar(
        `INSERT INTO assiduidade (funcionario_id, data, estado, hora_entrada, registado_por, atualizado_em)
         VALUES (?, ?, 'presente', ?, ?, ?)`,
        utilizador.id, data, hora, utilizador.id, quando
      );
      return;
    }
    if (atual.hora_entrada) throw new ErroHttp(409, `Já registou a entrada hoje, às ${atual.hora_entrada}.`);
    const conta = contaComo(atual.estado);
    if (conta === 'presenca') {
      executar('UPDATE assiduidade SET hora_entrada = ?, atualizado_em = ? WHERE id = ?', hora, quando, atual.id);
    } else if (conta === 'folga') {
      executar("UPDATE assiduidade SET estado = 'presente', hora_entrada = ?, registado_por = ?, atualizado_em = ? WHERE id = ?",
        hora, utilizador.id, quando, atual.id);
    } else {
      const rotulo = ESTADOS_ASSIDUIDADE[atual.estado]?.rotulo ?? atual.estado;
      throw new ErroHttp(409, `Hoje está registado(a) como «${rotulo}». Peça à sua chefia para corrigir o registo.`);
    }
  });
  avisarAssiduidade(utilizador.id, utilizador.unidade.id);
  return lerRegisto(utilizador.id, data);
}

/** Regista a saída de hoje (POST /saida): exige a entrada registada e ainda sem saída (409). */
export function registarSaida(utilizador) {
  const data = hoje();
  const atual = umaLinha('SELECT * FROM assiduidade WHERE funcionario_id = ? AND data = ?', utilizador.id, data);
  if (!atual?.hora_entrada) throw new ErroHttp(409, 'Ainda não registou a entrada hoje.');
  if (atual.hora_saida) throw new ErroHttp(409, `Já registou a saída hoje, às ${atual.hora_saida}.`);
  executar('UPDATE assiduidade SET hora_saida = ?, atualizado_em = ? WHERE id = ?', horaAtual(), agora(), atual.id);
  avisarAssiduidade(utilizador.id, utilizador.unidade.id);
  return lerRegisto(utilizador.id, data);
}

/**
 * O trabalhador envia a justificação de uma falta injustificada (POST /justificar).
 * 409 se o dia não for falta injustificada, se já houver uma justificação pendente
 * ou se o prazo de 5 dias úteis já tiver terminado. São notificadas as chefias que podem
 * decidir (não os pares da mesma unidade).
 * @param {{data:string, justificacao:string}} dados
 */
export function justificarFalta(utilizador, dados = {}) {
  const data = lerData(dados.data, null);
  if (!data) throw new ErroHttp(400, 'Indique o dia da falta.');
  const justificacao = texto(dados.justificacao, 2000);
  if (!justificacao) throw new ErroHttp(400, 'Escreva a justificação (motivo e documento comprovativo).');

  const atual = lerRegisto(utilizador.id, data);
  if (!atual || atual.estado !== 'falta_injustificada') {
    throw new ErroHttp(409, 'Nesse dia não tem nenhuma falta injustificada para justificar.');
  }
  if (atual.justificacao_estado === 'pendente') {
    throw new ErroHttp(409, 'Já enviou uma justificação para esse dia; aguarde a decisão da chefia.');
  }
  if (hoje() > atual.prazo_justificacao) {
    throw new ErroHttp(409, `O prazo para justificar esta falta (${PRAZO_JUSTIFICACAO_DIAS_UTEIS} dias úteis) terminou a ${dataCurta(atual.prazo_justificacao)}.`);
  }

  executar("UPDATE assiduidade SET justificacao = ?, justificacao_estado = 'pendente', atualizado_em = ? WHERE id = ?",
    justificacao, agora(), atual.id);

  const chefias = chefiasQueDecidem({ id: utilizador.id, perfil: utilizador.perfil, unidade_id: utilizador.unidade.id });
  notificar(chefias, {
    tipo: 'assiduidade',
    titulo: `Justificação de falta para analisar: ${nomeCurto(utilizador.nome)} (${dataCurta(data)})`,
    mensagem: justificacao.slice(0, 200),
    ref_tipo: 'assiduidade', ref_id: atual.id
  });
  avisarAssiduidade(utilizador.id, utilizador.unidade.id);
  return lerRegisto(utilizador.id, data);
}

// ---------------------------------------------------------------------
// Chefia: alterar o estado de um dia e decidir justificações
// ---------------------------------------------------------------------

/**
 * O chefe define o estado de um funcionário num dia (PUT /:funcionarioId/:data).
 * Cria o registo se não existir. Nos estados de ausência/folga não há horas.
 * Marcar "falta injustificada" notifica o trabalhador (com o prazo para justificar).
 * @param {{estado:string, observacoes?:string, hora_entrada?:string|null, hora_saida?:string|null}} dados
 */
export function definirEstado(chefe, funcionarioId, dataTexto, dados = {}) {
  const funcionario = verificarChefia(chefe, funcionarioId);
  const data = lerData(dataTexto, null);
  if (!data) throw new ErroHttp(400, 'Data inválida (use AAAA-MM-DD).');
  const estado = texto(dados.estado);
  if (!ehChave(ESTADOS_ASSIDUIDADE, estado)) throw new ErroHttp(400, 'Estado de assiduidade inválido.');
  if (data > hoje() && ['falta_injustificada', 'falta_justificada'].includes(estado)) {
    throw new ErroHttp(400, 'Não pode registar uma falta num dia futuro.');
  }
  const horaEntrada = lerHora(dados.hora_entrada, 'hora de entrada');
  const horaSaida = lerHora(dados.hora_saida, 'hora de saída');

  const atual = umaLinha('SELECT * FROM assiduidade WHERE funcionario_id = ? AND data = ?', funcionario.id, data);
  const presenca = contaComo(estado) === 'presenca';
  // Horas: só nos estados de presença; se não vierem no pedido, mantêm-se as que existiam.
  const entrada = presenca ? (horaEntrada !== undefined ? horaEntrada : atual?.hora_entrada ?? null) : null;
  const saida = presenca ? (horaSaida !== undefined ? horaSaida : atual?.hora_saida ?? null) : null;
  if (saida && !entrada) throw new ErroHttp(400, 'Indique a hora de entrada antes da hora de saída.');
  if (entrada && saida && saida < entrada) throw new ErroHttp(400, 'A hora de saída não pode ser anterior à hora de entrada.');
  const observacoes = dados.observacoes !== undefined ? texto(dados.observacoes, 1000) : atual?.observacoes ?? null;

  // Justificação: uma falta nova começa sem justificação; se a falta deixar de ser
  // injustificada, uma justificação pendente fica resolvida (aceite se passou a justificada).
  let justificacao = atual?.justificacao ?? null;
  let justificacaoEstado = atual?.justificacao_estado ?? null;
  const novaFalta = estado === 'falta_injustificada' && atual?.estado !== 'falta_injustificada';
  if (novaFalta) {
    justificacao = null;
    justificacaoEstado = null;
  } else if (estado !== 'falta_injustificada' && justificacaoEstado === 'pendente') {
    justificacaoEstado = estado === 'falta_justificada' ? 'aceite' : null;
  }

  const quando = agora();
  transacao(() => {
    if (atual) {
      executar(
        `UPDATE assiduidade SET estado = ?, hora_entrada = ?, hora_saida = ?, justificacao = ?, justificacao_estado = ?,
           observacoes = ?, registado_por = ?, atualizado_em = ? WHERE id = ?`,
        estado, entrada, saida, justificacao, justificacaoEstado, observacoes, chefe.id, quando, atual.id
      );
    } else {
      executar(
        `INSERT INTO assiduidade (funcionario_id, data, estado, hora_entrada, hora_saida, observacoes, registado_por, atualizado_em)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        funcionario.id, data, estado, entrada, saida, observacoes, chefe.id, quando
      );
    }
  });

  const registo = lerRegisto(funcionario.id, data);
  if (novaFalta) {
    const prazo = registo.prazo_justificacao;
    notificar(funcionario.id, {
      tipo: 'assiduidade',
      titulo: `Falta injustificada registada em ${dataCurta(data)}`,
      mensagem: registo.pode_justificar
        ? `Pode apresentar a justificação na consola ou na aplicação móvel até ${dataCurta(prazo)} (prazo de ${PRAZO_JUSTIFICACAO_DIAS_UTEIS} dias úteis).`
        : `O prazo para justificar (${PRAZO_JUSTIFICACAO_DIAS_UTEIS} dias úteis) terminou a ${dataCurta(prazo)}. Fale com a sua chefia.`,
      ref_tipo: 'assiduidade', ref_id: registo.id
    });
  }
  avisarAssiduidade(funcionario.id, funcionario.unidade_id);
  return registo;
}

/**
 * A chefia decide uma justificação pendente (POST /:funcionarioId/:data/decisao).
 * aceite → o dia passa a "falta justificada"; recusada → continua injustificada.
 * O trabalhador é notificado da decisão.
 * @param {{decisao:'aceite'|'recusada', observacoes?:string}} dados
 */
export function decidirJustificacao(chefe, funcionarioId, dataTexto, dados = {}) {
  const funcionario = verificarChefia(chefe, funcionarioId);
  const data = lerData(dataTexto, null);
  if (!data) throw new ErroHttp(400, 'Data inválida (use AAAA-MM-DD).');
  const decisao = dados.decisao;
  if (!['aceite', 'recusada'].includes(decisao)) throw new ErroHttp(400, 'Indique a decisão: aceite ou recusada.');
  const observacoes = texto(dados.observacoes, 1000);

  const atual = umaLinha('SELECT * FROM assiduidade WHERE funcionario_id = ? AND data = ?', funcionario.id, data);
  if (!atual || atual.justificacao_estado !== 'pendente') {
    throw new ErroHttp(409, 'Não há nenhuma justificação pendente para esse dia.');
  }
  executar(
    `UPDATE assiduidade SET estado = ?, justificacao_estado = ?, observacoes = COALESCE(?, observacoes),
       registado_por = ?, atualizado_em = ? WHERE id = ?`,
    decisao === 'aceite' ? 'falta_justificada' : 'falta_injustificada', decisao, observacoes, chefe.id, agora(), atual.id
  );

  const efeito = decisao === 'aceite' ? 'A falta passou a justificada.' : 'A falta mantém-se injustificada.';
  notificar(funcionario.id, {
    tipo: 'assiduidade',
    titulo: `Justificação ${decisao} — falta de ${dataCurta(data)}`,
    mensagem: observacoes ? `${efeito} ${observacoes}` : efeito,
    ref_tipo: 'assiduidade', ref_id: atual.id
  });
  avisarAssiduidade(funcionario.id, funcionario.unidade_id);
  return lerRegisto(funcionario.id, data);
}

// ---------------------------------------------------------------------
// Consultas da chefia: equipa do dia e mapa mensal
// ---------------------------------------------------------------------

/**
 * Membros das unidades que o chefe gere (ou só de uma delas), no formato "membro"
 * de membrosDaUnidade (spec 02 §6.3), chefes primeiro.
 * @param {object} utilizador
 * @param {number|null} unidadeId opcional; tem de ser uma das unidades geridas (403)
 * @param {string} data 'AAAA-MM-DD'
 */
export function membrosGeridos(utilizador, unidadeId = null, data = hoje()) {
  const geridas = utilizador.unidades_geridas;
  if (unidadeId !== null) {
    if (!umaLinha('SELECT id FROM unidades WHERE id = ?', unidadeId)) throw new ErroHttp(404, 'Unidade não encontrada.');
    if (!geridas.includes(unidadeId)) throw new ErroHttp(403, 'Só pode consultar as unidades que chefia.');
    return membrosDaUnidade(unidadeId, data);
  }
  if (!geridas.length) return [];
  // "Raízes" = unidades geridas cuja mãe não é gerida (normalmente só a própria unidade).
  const raizes = todasLinhas(`SELECT id, unidade_mae_id FROM unidades WHERE id IN (${marcadores(geridas.length)})`, ...geridas)
    .filter((u) => !geridas.includes(u.unidade_mae_id))
    .map((u) => u.id);
  const vistos = new Set();
  const membros = [];
  for (const raiz of raizes) {
    for (const m of membrosDaUnidade(raiz, data)) {
      if (!vistos.has(m.id)) { vistos.add(m.id); membros.push(m); }
    }
  }
  return membros;
}

/**
 * Justificações por decidir (de qualquer dia) das pessoas indicadas, mais antigas primeiro.
 * A própria chefia é excluída (não decide a sua justificação).
 */
export function justificacoesPendentes(funcionarioIds, excluirId = null) {
  const ids = funcionarioIds.filter((id) => id !== excluirId);
  if (!ids.length) return [];
  return todasLinhas(
    `SELECT a.funcionario_id, f.nome, f.numero_mecanografico, u.sigla AS unidade_sigla, a.data, a.estado,
            a.justificacao, a.atualizado_em
     FROM assiduidade a JOIN funcionarios f ON f.id = a.funcionario_id JOIN unidades u ON u.id = f.unidade_id
     WHERE a.justificacao_estado = 'pendente' AND a.funcionario_id IN (${marcadores(ids.length)})
     ORDER BY a.data, f.nome`,
    ...ids
  );
}

/**
 * Resumo da equipa — os MESMOS números na página "Equipa e assiduidade" e no painel:
 *   total = presentes + ausentes + sem_registo
 *   presentes = estados de presença (presente, serviço externo, teletrabalho, piquete, formação);
 *               no_terreno é uma parte dos presentes (tarefa "a caminho"/"no local")
 *   ausentes = qualquer outro registo (férias, doença, faltas, folga...);
 *              faltas_injustificadas é uma parte dos ausentes
 *   sem_registo = sem registo nesse dia
 *   justificacoes_pendentes = justificações por decidir, de QUALQUER dia
 * @param {object[]} membros lista de objetos "membro" (membrosDaUnidade)
 * @param {number} pendentes número de justificações por decidir
 */
export function resumoEquipa(membros, pendentes = 0) {
  const resumo = {
    total: membros.length, presentes: 0, no_terreno: 0, ausentes: 0, faltas_injustificadas: 0,
    sem_registo: 0, justificacoes_pendentes: pendentes
  };
  for (const m of membros) {
    if (!m.registo) { resumo.sem_registo++; continue; }
    if (contaComo(m.registo.estado) === 'presenca') resumo.presentes++;
    else resumo.ausentes++;
    if (m.situacao?.codigo === 'no_terreno') resumo.no_terreno++;
    if (m.registo.estado === 'falta_injustificada') resumo.faltas_injustificadas++;
  }
  return resumo;
}

/** Equipa do dia (GET /equipa): membros, resumo e justificações por decidir. */
export function equipaDoDia(utilizador, { data, unidadeId = null }) {
  const membros = membrosGeridos(utilizador, unidadeId, data);
  const pendentes = justificacoesPendentes(membros.map((m) => m.id), utilizador.id);
  return { data, unidade_id: unidadeId, resumo: resumoEquipa(membros, pendentes.length), membros, justificacoes: pendentes };
}

/**
 * Resumo de hoje de todas as unidades que o chefe gere (usado pelo painel, GET /api/painel).
 * Devolve null para quem não chefia. É o mesmo cálculo de GET /api/assiduidade/equipa.
 */
export function resumoEquipaDoChefe(utilizador, data = hoje()) {
  if (!utilizador.permissoes.chefiar || !utilizador.unidades_geridas.length) return null;
  return equipaDoDia(utilizador, { data }).resumo;
}

// true se entre as duas datas (exclusive) só houver fins de semana e feriados.
function soDiasNaoUteisEntre(inicio, fim) {
  for (let d = somarDias(inicio, 1); d < fim; d = somarDias(d, 1)) {
    if (!diaNaoUtil(d)) return false;
  }
  return true;
}

/**
 * Indicação disciplinar (alínea g) do n.º 3 do art. 297.º da LTFP): 5 faltas injustificadas seguidas
 * ou 10 interpoladas no mesmo ano civil. Aviso a partir de 3 seguidas / 5 interpoladas.
 * Duas faltas são "seguidas" quando entre elas só há fins de semana ou feriados.
 * @param {string[]} datas datas (ordenadas) das faltas injustificadas no ano
 */
export function alertaFaltasInjustificadas(datas) {
  let maiorSequencia = 0;
  let sequencia = 0;
  let anterior = null;
  for (const data of datas) {
    const seguida = anterior !== null && soDiasNaoUteisEntre(anterior, data);
    sequencia = seguida ? sequencia + 1 : 1;
    maiorSequencia = Math.max(maiorSequencia, sequencia);
    anterior = data;
  }
  const total = datas.length;
  const { alerta, critico } = LIMITES_FALTAS_INJUSTIFICADAS;
  let nivel = null;
  if (maiorSequencia >= critico.consecutivas || total >= critico.interpoladas) nivel = 'critico';
  else if (maiorSequencia >= alerta.consecutivas || total >= alerta.interpoladas) nivel = 'alerta';

  let textoAlerta = null;
  const resumo = `${pluralizar(total, 'falta injustificada', 'faltas injustificadas')} no ano, ` +
    `${pluralizar(maiorSequencia, 'seguida', 'seguidas')}`;
  if (nivel === 'critico') {
    textoAlerta = `Limite legal atingido: ${resumo}. ` +
      'Pode fundamentar procedimento disciplinar (alínea g) do n.º 3 do art. 297.º da LTFP).';
  } else if (nivel === 'alerta') {
    textoAlerta = `Atenção: ${resumo}. ` +
      `O limite legal é de ${critico.consecutivas} seguidas ou ${critico.interpoladas} interpoladas ` +
      '(alínea g) do n.º 3 do art. 297.º da LTFP).';
  }
  return { nivel, faltas_injustificadas_ano: total, consecutivas_max: maiorSequencia, texto: textoAlerta };
}

/**
 * Mapa mensal (GET /mapa): pessoas × dias com o estado de cada dia, totais por estado
 * e a indicação disciplinar das faltas injustificadas no ano civil do mês pedido.
 */
export function mapaMensal(utilizador, { mes, unidadeId = null }) {
  const dias = diasDoMes(mes);
  const ano = mes.slice(0, 4);
  const pessoas = membrosGeridos(utilizador, unidadeId, hoje());
  const ids = pessoas.map((p) => p.id);

  const doMes = ids.length ? todasLinhas(
    `SELECT funcionario_id, data, estado, justificacao_estado FROM assiduidade
     WHERE data BETWEEN ? AND ? AND funcionario_id IN (${marcadores(ids.length)}) ORDER BY data`,
    dias[0], dias[dias.length - 1], ...ids
  ) : [];
  const faltasDoAno = ids.length ? todasLinhas(
    `SELECT funcionario_id, data FROM assiduidade
     WHERE estado = 'falta_injustificada' AND data BETWEEN ? AND ? AND funcionario_id IN (${marcadores(ids.length)})
     ORDER BY data`,
    `${ano}-01-01`, `${ano}-12-31`, ...ids
  ) : [];

  const membros = pessoas.map((p) => {
    const registos = doMes.filter((r) => r.funcionario_id === p.id);
    return {
      id: p.id, nome: p.nome, numero_mecanografico: p.numero_mecanografico, cargo: p.cargo,
      unidade_id: p.unidade_id, unidade_sigla: p.unidade_sigla,
      dias: Object.fromEntries(registos.map((r) => [r.data, r.estado])),
      pendentes: registos.filter((r) => r.justificacao_estado === 'pendente').map((r) => r.data),
      totais: contarPorEstado(registos),
      alerta_ltfp: alertaFaltasInjustificadas(faltasDoAno.filter((f) => f.funcionario_id === p.id).map((f) => f.data))
    };
  });
  return {
    mes, ano: Number(ano), dias,
    dias_nao_uteis: dias.filter(diaNaoUtil),
    limites: LIMITES_FALTAS_INJUSTIFICADAS,
    membros
  };
}

/**
 * A minha assiduidade (GET /eu): registo de hoje, registos do mês, totais, prazo de
 * justificação e as faltas que ainda posso justificar (de qualquer mês).
 */
export function minhaAssiduidade(utilizador, { mes }) {
  const dias = diasDoMes(mes);
  const registos = todasLinhas(
    `${SELECT_REGISTO} WHERE a.funcionario_id = ? AND a.data BETWEEN ? AND ? ORDER BY a.data`,
    utilizador.id, dias[0], dias[dias.length - 1]
  ).map(formatarRegisto);
  // Faltas injustificadas recentes (o prazo nunca passa de ~10 dias de calendário).
  const porJustificar = todasLinhas(
    `${SELECT_REGISTO} WHERE a.funcionario_id = ? AND a.estado = 'falta_injustificada' AND a.data >= ? ORDER BY a.data`,
    utilizador.id, somarDias(hoje(), -20)
  ).map(formatarRegisto).filter((r) => r.pode_justificar);
  return {
    mes,
    hoje: lerRegisto(utilizador.id, hoje()),
    registos,
    totais: contarPorEstado(registos),
    prazo_justificacao_dias: PRAZO_JUSTIFICACAO_DIAS_UTEIS,
    prazo_justificacao_dias_uteis: PRAZO_JUSTIFICACAO_DIAS_UTEIS,
    por_justificar: porJustificar
  };
}
