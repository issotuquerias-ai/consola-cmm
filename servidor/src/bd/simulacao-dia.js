// =====================================================================
// Simulação da assiduidade (MODO_DEMO). Como ninguém "pica o ponto" a sério
// nesta demonstração, o servidor gera registos realistas para que a lista da
// chefia (quem está ao serviço, de férias, de baixa, faltou...) faça sentido.
//
// Os valores são pseudoaleatórios mas DETERMINÍSTICOS: dependem só do
// trabalhador e da data (e, nas faltas do dia, de quem faltou no dia útil
// anterior), por isso o resultado é sempre o mesmo para o mesmo dia.
//
// Regras principais:
//  - As pessoas da apresentação (PERSONAS_DEMO) e quem tem uma tarefa no terreno
//    estão sempre ao serviço: entram entre as 07:45 e as 08:45 (cada uma à sua
//    hora); ao fim de semana e nos feriados ficam de "piquete" (presença).
//  - Nas unidades chefiadas pelas personas (GM, UMAU, UMOM, SMCRADARU...) há, em
//    cada dia útil, uma falta injustificada — que só aparece depois das 09:30
//    (HORA_LIMITE_ATRASO): antes disso a pessoa está apenas "sem registo".
//  - O histórico (semente) garante em cada uma dessas unidades: uma pessoa com
//    3 faltas injustificadas seguidas (indicação LTFP «alerta» no mapa mensal),
//    uma justificação por decidir (falta dos últimos dias úteis) e outra falta.
//  - Os dias passados têm hora de saída. Ao arrancar (ou quando muda o dia) os
//    dias em que o servidor esteve desligado são preenchidos.
// =====================================================================
import { umaLinha, todasLinhas, executar, transacao, marcadores } from './ligacao.js';
import { PERSONAS_DEMO, PERFIS, PRAZO_JUSTIFICACAO_DIAS_UTEIS, HORA_LIMITE_ATRASO } from '../constantes.js';
import { hoje, horaAtual, somarDias, somarDiasUteis, diaNaoUtil } from '../utils.js';
import { unidadesDescendentes } from '../servicos/permissoes.js';

// O calendário (fins de semana e feriados) está em utils.js; reexportado por compatibilidade.
export { diaNaoUtil };

// Os dias em falta só são preenchidos até este limite (o resto do mapa fica vazio).
const MAX_DIAS_EM_FALTA = 60;

// ---------------------------------------------------------------------
// Números pseudoaleatórios determinísticos (hash FNV-1a → número entre 0 e 1)
// ---------------------------------------------------------------------
function aleatorio(...partes) {
  const s = partes.join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  // mistura final para espalhar melhor os bits
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

// Número da semana (conta semanas desde 1970, a começar à segunda-feira):
// serve para gerar férias e baixas em blocos de uma semana inteira.
function numeroDaSemana(data) {
  const [a, m, d] = data.split('-').map(Number);
  return Math.floor((Date.UTC(a, m - 1, d) / 86_400_000 + 3) / 7);
}

// 465 → '07:45'
function horaDeMinutos(minutos) {
  return `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;
}

// '07:45' → 465
function minutosDeHora(hora) {
  const [h, m] = String(hora).split(':').map(Number);
  return h * 60 + m;
}

function ehPersona(funcionario) {
  return PERSONAS_DEMO.includes(funcionario.numero_mecanografico);
}

/**
 * Minuto de entrada de uma pessoa num dia.
 *  - "pontual" (personas e quem está no terreno): cada pessoa tem a sua hora habitual
 *    entre as 07:45 e as 08:45, com uma variação de poucos minutos de dia para dia;
 *  - restantes: entre as 07:45 e as 09:15.
 */
function minutosEntrada(f, data, pontual) {
  if (pontual) {
    const habitual = 465 + Math.floor(aleatorio(f.numero_mecanografico, 'entrada-habitual') * 61);
    const variacao = Math.floor(aleatorio(f.id, data, 'variacao') * 9) - 4;
    return Math.min(525, Math.max(465, habitual + variacao));
  }
  return 465 + Math.floor(aleatorio(f.id, data, 'entrada') * 91);
}

// Saída: 8 h de trabalho + 30 a 70 min de almoço depois da entrada (nunca depois das 23:59).
function minutosSaida(funcionarioId, data, entrada) {
  return Math.min(entrada + 510 + Math.floor(aleatorio(funcionarioId, data, 'saida') * 40), 23 * 60 + 59);
}

/**
 * Plano de um trabalhador para um dia: { estado, hora_entrada?, hora_saida? } ou null (fica sem registo).
 * @param {{id:number, numero_mecanografico:string, trabalho_terreno:number}} f
 * @param {string} data 'AAAA-MM-DD'
 * @param {{historico?:boolean, faltas?:Set<number>, sempreAoServico?:boolean}} [opcoes]
 *   historico: dias passados (têm saída e nunca ficam sem registo)
 *   faltas: ids com falta injustificada nesse dia
 *   sempreAoServico: hoje, a pessoa tem uma tarefa no terreno (fica ao serviço como as personas)
 */
export function planoDoDia(f, data, { historico = false, faltas = new Set(), sempreAoServico = false } = {}) {
  const naoUtil = diaNaoUtil(data);
  const pontual = ehPersona(f) || (sempreAoServico && !historico);
  const presente = () => {
    const entrada = minutosEntrada(f, data, pontual);
    return {
      estado: 'presente',
      hora_entrada: horaDeMinutos(entrada),
      hora_saida: historico ? horaDeMinutos(minutosSaida(f.id, data, entrada)) : null
    };
  };

  // Personas (e, hoje, quem está no terreno): sempre ao serviço. Ao fim de semana/feriado
  // ficam de piquete no próprio dia (para a demonstração funcionar); no histórico, folga.
  if (pontual) {
    if (naoUtil) return historico ? { estado: 'folga' } : { estado: 'piquete' };
    return presente();
  }
  // Fim de semana/feriado: folga; quem trabalha no terreno pode estar de piquete. Nunca há faltas.
  if (naoUtil) {
    return f.trabalho_terreno && aleatorio(f.id, data, 'piquete') < 0.15 ? { estado: 'piquete' } : { estado: 'folga' };
  }
  const semana = numeroDaSemana(data);
  if (aleatorio(f.id, semana, 'ferias') < 0.03) return { estado: 'ferias' };
  if (aleatorio(f.id, semana, 'baixa') < 0.008) return { estado: 'baixa_medica' };
  if (faltas.has(f.id)) return { estado: 'falta_injustificada' };

  const r = aleatorio(f.id, data, 'dia');
  if (r < 0.02) return { estado: 'formacao' };
  if (r < 0.05) return { estado: 'servico_externo' };
  if (r < 0.08 && !f.trabalho_terreno) return { estado: 'teletrabalho' };
  if (r < 0.085) return { estado: 'falta_justificada' };
  if (r < 0.09) return { estado: 'assistencia_familia' };
  // Hoje: cerca de 5 % ficam sem registo, para a chefia ver "Sem registo".
  if (!historico && aleatorio(f.id, data, 'sem-registo') < 0.05) return null;
  return presente();
}

// Grava um registo de assiduidade (se ainda não existir para esse dia).
function inserirRegisto(funcionarioId, data, plano, atualizadoEm) {
  executar(
    `INSERT OR IGNORE INTO assiduidade
       (funcionario_id, data, estado, hora_entrada, hora_saida, justificacao, justificacao_estado, observacoes, registado_por, atualizado_em)
     VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?)`,
    funcionarioId, data, plano.estado, plano.hora_entrada ?? null, plano.hora_saida ?? null, atualizadoEm
  );
}

function funcionariosAtivos() {
  return todasLinhas(
    'SELECT id, numero_mecanografico, trabalho_terreno, unidade_id, perfil FROM funcionarios WHERE ativo = 1 ORDER BY id'
  );
}

// Ordena as pessoas (sem as personas) por um valor pseudoaleatório da "semente" indicada.
function sortear(funcionarios, ...semente) {
  return funcionarios
    .filter((f) => !ehPersona(f))
    .map((f) => ({ f, r: aleatorio(f.id, ...semente) }))
    .sort((a, b) => a.r - b.r)
    .map((x) => x.f);
}

// Quem tem agora uma tarefa no terreno ("a caminho" ou "no local") numa ocorrência a decorrer.
function pessoasNoTerreno() {
  return new Set(todasLinhas(
    `SELECT DISTINCT e.funcionario_id FROM ocorrencia_equipa e JOIN ocorrencias o ON o.id = e.ocorrencia_id
     WHERE e.ativo = 1 AND e.estado IN ('a_caminho', 'no_local')
       AND o.estado IN ('encaminhada', 'atribuida', 'em_curso', 'em_espera')`
  ).map((l) => l.funcionario_id));
}

// ---------------------------------------------------------------------
// Unidades da demonstração
// ---------------------------------------------------------------------

/**
 * Unidades chefiadas pelas personas (GM, UMAU, UMOM, SMCRADARU, SGQR, SMPC...), cada
 * uma com os seus membros (incluindo as subunidades). Quando uma unidade contém outra
 * já escolhida (DPTU ⊃ UMAU, DTRAS ⊃ SMCRADARU), fica só a mais pequena: assim cada
 * chefia vê pelo menos um caso, sem multiplicar as faltas nas unidades maiores.
 * @returns {{sigla:string, membros:object[], pessoas:object[]}[]} pessoas = membros sem as personas
 */
export function gruposDaDemonstracao() {
  const nivelChefia = Object.keys(PERFIS).filter((p) => PERFIS[p].nivel <= 2);
  const chefias = todasLinhas(
    `SELECT DISTINCT f.unidade_id, u.sigla FROM funcionarios f JOIN unidades u ON u.id = f.unidade_id
     WHERE f.ativo = 1 AND f.numero_mecanografico IN (${marcadores(PERSONAS_DEMO.length)})
       AND f.perfil IN (${marcadores(nivelChefia.length)})`,
    ...PERSONAS_DEMO, ...nivelChefia
  );
  const todos = funcionariosAtivos();
  const candidatos = chefias.map((c) => {
    const ids = new Set(unidadesDescendentes(c.unidade_id));
    const membros = todos.filter((f) => ids.has(f.unidade_id));
    return { sigla: c.sigla, membros, pessoas: membros.filter((f) => !ehPersona(f)) };
  }).sort((a, b) => a.membros.length - b.membros.length || a.sigla.localeCompare(b.sigla));

  const grupos = [];
  const cobertos = new Set();
  for (const g of candidatos) {
    if (g.membros.some((f) => cobertos.has(f.id))) continue;
    for (const f of g.membros) cobertos.add(f.id);
    grupos.push(g);
  }
  return grupos;
}

// Pessoa do grupo com 3 faltas injustificadas seguidas no histórico (indicação LTFP «alerta»).
// É sempre a mesma (não depende da data), para não receber mais faltas e não passar a «crítico».
function pessoaComAlerta(grupo) {
  return sortear(grupo.pessoas, 'alerta-ltfp', grupo.sigla)[0] ?? null;
}

// Ids de quem teve falta injustificada nesse dia.
function faltaramEm(data) {
  return new Set(todasLinhas(
    "SELECT funcionario_id FROM assiduidade WHERE data = ? AND estado = 'falta_injustificada'", data
  ).map((l) => l.funcionario_id));
}

/**
 * Faltas injustificadas de um dia útil: uma em cada unidade da demonstração e 1 a 3 no
 * resto do município. Nunca calham a quem está no terreno, a quem nesse dia estaria de
 * férias, de baixa, em formação... nem a quem faltou nos dois dias úteis anteriores
 * (não se criam sequências novas de 3 faltas). Nas unidades da demonstração escolhe-se,
 * por esta ordem de preferência: quem não faltou ontem e não tem a indicação LTFP;
 * quem não tem a indicação LTFP; qualquer pessoa (as unidades pequenas têm poucas pessoas).
 */
function faltasDoDia(data, todos, excluir) {
  const faltas = new Set();
  if (diaNaoUtil(data)) return faltas;
  const ontem = faltaramEm(somarDiasUteis(data, -1));
  const anteontem = faltaramEm(somarDiasUteis(data, -2));
  const podeFaltar = (f) => {
    if (excluir.has(f.id) || (ontem.has(f.id) && anteontem.has(f.id))) return false;
    const plano = planoDoDia(f, data);
    return plano === null || plano.estado === 'presente';
  };

  const grupos = gruposDaDemonstracao();
  const nosGrupos = new Set();
  for (const g of grupos) {
    for (const f of g.membros) nosGrupos.add(f.id);
    const alerta = pessoaComAlerta(g);
    const ordem = sortear(g.pessoas, data, 'falta-do-dia', g.sigla).filter(podeFaltar);
    const escolhida = ordem.find((f) => f.id !== alerta?.id && !ontem.has(f.id))
      ?? ordem.find((f) => f.id !== alerta?.id)
      ?? ordem[0];
    if (escolhida) faltas.add(escolhida.id);
  }
  const quantas = 1 + Math.floor(aleatorio(data, 'numero-faltas') * 3);
  sortear(todos.filter((f) => !nosGrupos.has(f.id)), data, 'falta')
    .filter((f) => podeFaltar(f) && !ontem.has(f.id))
    .slice(0, quantas)
    .forEach((f) => faltas.add(f.id));
  return faltas;
}

// ---------------------------------------------------------------------
// Dias anteriores: dias em falta e horas de saída
// ---------------------------------------------------------------------

/**
 * Prepara os dias anteriores a "dataHoje" (no arranque e quando muda o dia):
 *  1. preenche os dias em que o servidor esteve desligado (desde o último dia com
 *     registos até ontem; no máximo 60 dias), como no histórico;
 *  2. dá hora de saída aos registos simulados que ficaram só com a entrada.
 * Os registos feitos por pessoas (registado_por preenchido) não são alterados.
 * @returns {{dias:number, saidas:number}}
 */
export function prepararDiasAnteriores(dataHoje = hoje()) {
  let dias = 0;
  let saidas = 0;
  transacao(() => {
    const ultimo = umaLinha('SELECT MAX(data) AS d FROM assiduidade WHERE data < ?', dataHoje)?.d;
    if (ultimo) {
      const limite = somarDias(dataHoje, -MAX_DIAS_EM_FALTA);
      const todos = funcionariosAtivos();
      for (let d = ultimo < limite ? limite : ultimo; d < dataHoje; d = somarDias(d, 1)) {
        for (const f of todos) {
          const plano = planoDoDia(f, d, { historico: true });
          inserirRegisto(f.id, d, plano, `${d} ${plano.hora_saida ?? plano.hora_entrada ?? '09:00'}:00`);
        }
        if (d !== ultimo) dias++;
      }
    }
    const semSaida = todasLinhas(
      `SELECT id, funcionario_id, data, hora_entrada FROM assiduidade
       WHERE data < ? AND registado_por IS NULL AND hora_entrada IS NOT NULL AND hora_saida IS NULL`, dataHoje
    );
    for (const r of semSaida) {
      const saida = horaDeMinutos(minutosSaida(r.funcionario_id, r.data, minutosDeHora(r.hora_entrada)));
      executar('UPDATE assiduidade SET hora_saida = ?, atualizado_em = ? WHERE id = ?', saida, `${r.data} ${saida}:00`, r.id);
      saidas++;
    }
  });
  return { dias, saidas };
}

// ---------------------------------------------------------------------
// Assiduidade de hoje
// ---------------------------------------------------------------------
let ultimaData = null;
let ultimaExecucao = 0;

/**
 * Cria o registo de hoje para quem ainda não o tem. Quem tem hora de entrada
 * depois da hora atual ainda "não chegou": é criado numa verificação seguinte
 * (assim as entradas vão aparecendo ao longo da manhã). As faltas injustificadas
 * só são criadas depois das 09:30. No primeiro uso do dia prepara também os
 * dias anteriores (prepararDiasAnteriores). Devolve quantos registos criou.
 */
export function garantirAssiduidadeDoDia() {
  const data = hoje();
  const hora = horaAtual();
  let criados = 0;
  transacao(() => {
    if (ultimaData !== data) prepararDiasAnteriores(data);
    const todos = funcionariosAtivos();
    const comRegisto = new Set(todasLinhas('SELECT funcionario_id FROM assiduidade WHERE data = ?', data).map((l) => l.funcionario_id));
    const noTerreno = pessoasNoTerreno();
    const faltas = faltasDoDia(data, todos, noTerreno);

    for (const f of todos) {
      if (comRegisto.has(f.id)) continue;
      const plano = planoDoDia(f, data, { faltas, sempreAoServico: noTerreno.has(f.id) });
      if (!plano) continue;                                                              // fica "sem registo"
      if (plano.estado === 'falta_injustificada' && hora < HORA_LIMITE_ATRASO) continue;  // ainda dentro da tolerância
      if (plano.hora_entrada && plano.hora_entrada > hora) continue;                     // ainda não chegou
      const momento = plano.hora_entrada ?? (plano.estado === 'falta_injustificada' ? HORA_LIMITE_ATRASO : hora);
      inserirRegisto(f.id, data, plano, `${data} ${momento}:00`);
      criados++;
    }
  });
  ultimaData = data;
  ultimaExecucao = Date.now();
  return criados;
}

/**
 * Middleware (MODO_DEMO): volta a correr a simulação quando muda o dia
 * ou a cada 5 minutos (para as entradas irem aparecendo).
 */
export function manterAssiduidadeAtualizada(req, res, next) {
  if (ultimaData !== hoje() || Date.now() - ultimaExecucao > 5 * 60_000) {
    try {
      garantirAssiduidadeDoDia();
    } catch (erro) {
      console.error('Falha na simulação da assiduidade:', erro);
    }
  }
  next();
}

// ---------------------------------------------------------------------
// Histórico (usado pela semente): os últimos N dias
// ---------------------------------------------------------------------
const JUSTIFICACOES_EXEMPLO = [
  'Consulta médica urgente do meu filho; junto a declaração do centro de saúde.',
  'Avaria do carro a caminho do serviço; envio o comprovativo da assistência em viagem.',
  'Acompanhei a minha mãe a uma consulta hospitalar; anexo a declaração de presença.'
];

/**
 * Gera a assiduidade dos últimos "dias" dias (sem hoje) para todos os trabalhadores ativos
 * e marca as faltas injustificadas do período (ver marcarFaltasDoPeriodo).
 * @returns {number} número de registos criados
 */
export function gerarHistoricoAssiduidade(dias = 30) {
  const todos = funcionariosAtivos();
  const dataHoje = hoje();
  let criados = 0;
  transacao(() => {
    for (let d = dias; d >= 1; d--) {
      const data = somarDias(dataHoje, -d);
      for (const f of todos) {
        const plano = planoDoDia(f, data, { historico: true });
        inserirRegisto(f.id, data, plano, `${data} ${plano.hora_saida ?? plano.hora_entrada ?? '09:00'}:00`);
        criados++;
      }
    }
    marcarFaltasDoPeriodo(todos, dataHoje, dias);
  });
  return criados;
}

// Grava (ou substitui) o registo do dia como falta injustificada; com justificação → "pendente".
function marcarFalta(funcionarioId, data, justificacao = null) {
  executar(
    `INSERT INTO assiduidade (funcionario_id, data, estado, hora_entrada, hora_saida, justificacao, justificacao_estado,
       observacoes, registado_por, atualizado_em)
     VALUES (?, ?, 'falta_injustificada', NULL, NULL, ?, ?, NULL, NULL, ?)
     ON CONFLICT (funcionario_id, data) DO UPDATE SET estado = 'falta_injustificada', hora_entrada = NULL, hora_saida = NULL,
       justificacao = excluded.justificacao, justificacao_estado = excluded.justificacao_estado, observacoes = NULL,
       registado_por = NULL, atualizado_em = excluded.atualizado_em`,
    funcionarioId, data, justificacao, justificacao ? 'pendente' : null, `${data} ${justificacao ? '18:00' : '09:30'}:00`
  );
}

// Três dias úteis seguidos, já fora do prazo de justificação (de preferência no ano corrente,
// porque a indicação LTFP conta as faltas do ano civil).
function diasDoAlerta(dataHoje) {
  const ano = dataHoje.slice(0, 4);
  for (const ultimo of [PRAZO_JUSTIFICACAO_DIAS_UTEIS + 1, 3, 1]) {
    const dias = [ultimo + 2, ultimo + 1, ultimo].map((n) => somarDiasUteis(dataHoje, -n));
    if (dias.every((d) => d.startsWith(ano))) return dias;
  }
  return [8, 7, 6].map((n) => somarDiasUteis(dataHoje, -n));
}

/**
 * Faltas do histórico (semente):
 *  - em cada unidade da demonstração: 3 faltas seguidas de uma pessoa (indicação LTFP
 *    «alerta» no mapa), uma falta de um dos 2 últimos dias úteis com a justificação por
 *    decidir (enviada dentro do prazo) e mais uma falta injustificada antiga;
 *  - no resto do município: 3 a 5 faltas (a primeira com a justificação por decidir).
 */
function marcarFaltasDoPeriodo(todos, dataHoje, dias) {
  const inicio = somarDias(dataHoje, -dias);
  const usados = new Set();
  let exemplo = 0;
  const justificacao = () => JUSTIFICACOES_EXEMPLO[exemplo++ % JUSTIFICACOES_EXEMPLO.length];

  const grupos = gruposDaDemonstracao();
  const nosGrupos = new Set();
  for (const g of grupos) {
    for (const f of g.membros) nosGrupos.add(f.id);
    const alerta = pessoaComAlerta(g);
    if (alerta) {
      for (const d of diasDoAlerta(dataHoje)) if (d >= inicio) marcarFalta(alerta.id, d);
      usados.add(alerta.id);
    }
    const pendente = sortear(g.pessoas, 'pendente', g.sigla).find((f) => !usados.has(f.id));
    if (pendente) {
      const d = somarDiasUteis(dataHoje, -1 - Math.floor(aleatorio(g.sigla, dataHoje, 'dia-pendente') * 2));
      marcarFalta(pendente.id, d, justificacao());
      usados.add(pendente.id);
    }
    const outra = sortear(g.pessoas, dataHoje, 'outra', g.sigla).find((f) => !usados.has(f.id));
    if (outra) {
      const d = somarDiasUteis(dataHoje, -(PRAZO_JUSTIFICACAO_DIAS_UTEIS + 2) - Math.floor(aleatorio(outra.id, dataHoje, 'dia-outra') * 12));
      if (d >= inicio) marcarFalta(outra.id, d);
      usados.add(outra.id);
    }
  }

  const quantas = 3 + Math.floor(aleatorio(dataHoje, 'faltas-periodo') * 3);   // 3 a 5
  sortear(todos.filter((f) => !nosGrupos.has(f.id)), dataHoje, 'falta-periodo').slice(0, quantas).forEach((f, i) => {
    const pendente = i === 0;
    const recuo = pendente ? 1 + Math.floor(aleatorio(f.id, dataHoje, 'dia-falta') * 2)
      : 1 + Math.floor(aleatorio(f.id, dataHoje, 'dia-falta') * 18);
    const d = somarDiasUteis(dataHoje, -recuo);
    if (d >= inicio) marcarFalta(f.id, d, pendente ? justificacao() : null);
  });
}
