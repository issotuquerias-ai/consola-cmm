// =====================================================================
// Semente: preenche a base de dados vazia com os dados de demonstração
// (módulos em src/bd/dados/). Corre automaticamente no primeiro arranque
// e com "npm run reset".
//
// As ocorrências NÃO são inseridas diretamente: cada cenário é REPRODUZIDO
// passo a passo pelo mesmo motor que a API usa (servicos/ocorrencias.js), com
// as datas do passado. Assim o histórico, as equipas e os estados ficam
// coerentes, e um passo inválido faz a semente parar com um erro claro.
// Todas as datas dos dados são relativas ao dia de hoje (negativo = passado).
// semear() é assíncrona: as senhas (uma por pessoa, cada uma com o seu sal) são
// calculadas em paralelo antes de gravar tudo numa só transação.
// Os passos são feitos com TODAS as extensões ligadas (TODOS_OS_MODULOS), mesmo que o
// servidor arranque com CMM_MODULOS: os dados existem sempre, só não são mostrados.
// =====================================================================
import { umaLinha, todasLinhas, executar, transacao, marcadores } from './ligacao.js';
import * as dadosUnidades from './dados/unidades.js';
import * as dadosPessoas from './dados/pessoas.js';
import * as dadosCategorias from './dados/categorias.js';
import * as dadosObras from './dados/obras.js';
import * as dadosOcorrencias from './dados/ocorrencias.js';
import * as dadosPC from './dados/protecao-civil.js';
import {
  PERFIS, SENHAS_DEMO, TIPOS_UNIDADE, PRIORIDADES, TIPOS_OBRA, ESTADOS_OBRA, NIVEIS_ALERTA, TIPOS_AVISO, RISCOS,
  TIPOS_EVENTO_PC, PARAMETROS_METEO, CLASSES_PERIGO_INCENDIO, NIVEIS_EPE, NIVEIS_EPM, PERSONAS_DEMO, ESTADOS_OCORRENCIA,
  FREGUESIAS
} from '../constantes.js';
import { agora, hoje, somarDias, somarMinutos, semAcentos, dataCurta, diaNaoUtil } from '../utils.js';
import { TODOS_OS_MODULOS } from '../config.js';
import { gerarHashSenhaAsync } from '../servicos/autenticacao.js';
import { construirUtilizador, unidadesRecetorasDe } from '../servicos/permissoes.js';
import { criarOcorrencia, criarVistoria, executarAcao, assuntoEMorada } from '../servicos/ocorrencias.js';
import { notificar } from '../servicos/notificacoes.js';
import { garantirAssiduidadeDoDia, gerarHistoricoAssiduidade, gruposDaDemonstracao } from './simulacao-dia.js';

// ---------------------------------------------------------------------
// Pequenas ajudas
// ---------------------------------------------------------------------

// Erro com o prefixo "Semente:" para se perceber logo de onde vem.
function erroSemente(mensagem) {
  return new Error(`Semente: ${mensagem}`);
}

// Lê uma exportação obrigatória de um módulo de dados.
function exportacao(modulo, nome, ficheiro, tipo = 'lista') {
  const valor = modulo[nome];
  if (tipo === 'lista' && !Array.isArray(valor)) throw erroSemente(`falta "export const ${nome} = [...]" em dados/${ficheiro}.`);
  if (tipo === 'objeto' && (typeof valor !== 'object' || valor === null)) throw erroSemente(`falta "export const ${nome}" em dados/${ficheiro}.`);
  return valor;
}

// Nunca gravar datas no futuro (ex.: cenário de hoje às 10:00 quando a semente corre às 08:00).
function noPassado(dataHora) {
  const limite = agora();
  return dataHora > limite ? limite : dataHora;
}

// Dia relativo + hora → 'AAAA-MM-DD HH:MM:SS'.
function momento(dia, hora = '09:00') {
  return `${somarDias(hoje(), dia ?? 0)} ${hora}:00`;
}

// Marca de simulação nos textos de proteção civil ("EXERCÍCIO — ", "SIMULADO — "), se faltar.
function comMarca(textoOriginal, marca = 'EXERCÍCIO') {
  if (!textoOriginal) return textoOriginal ?? null;
  return String(textoOriginal).toUpperCase().includes(marca) ? textoOriginal : `${marca} — ${textoOriginal}`;
}

// Garante o ponto final no fim de uma frase.
function comPontoFinal(frase) {
  return /[.!?…]$/.test(frase) ? frase : `${frase}.`;
}

// Título de uma notificação sobre uma ocorrência (as de proteção civil são de EXERCÍCIO).
function tituloDe(oc, titulo) {
  return oc.tipo === 'protecao_civil' ? `EXERCÍCIO · ${titulo}` : titulo;
}

// Área de um aviso em texto curto: 'Canha, Pegões' ou 'Todo o concelho'.
function areaDoAviso(freguesiasJson) {
  let lista;
  try { lista = JSON.parse(freguesiasJson); } catch { lista = [freguesiasJson]; }
  return [].concat(lista).map((n) => FREGUESIAS.find((x) => x.nome === n)?.nome_curto ?? n).join(', ');
}

// 'Ana Costa Ribeiro' → 'ana.ribeiro@cm-montijo.example' (domínio reservado para exemplos,
// RFC 2606: nunca chega a ninguém; sem acentos; repetidos levam número).
function gerarEmail(nome, usados) {
  const partes = semAcentos(nome).toLowerCase().replace(/[^a-z\s-]/g, '').split(/\s+/).filter(Boolean);
  const base = partes.length > 1 ? `${partes[0]}.${partes[partes.length - 1]}` : partes[0];
  let local = base;
  for (let n = 2; usados.has(local); n++) local = `${base}${n}`;
  usados.add(local);
  return `${local}@cm-montijo.example`;
}

// Mapas de referência (sigla → unidade, número → pessoa, ...) com erros claros.
function criarReferencias() {
  const unidades = new Map();
  const pessoas = new Map();
  const categorias = new Map();
  const obras = new Map();
  const utilizadores = new Map();
  const procurar = (mapa, chave, descricao) => {
    const valor = mapa.get(String(chave));
    if (!valor) throw erroSemente(`${descricao} «${chave}» não existe.`);
    return valor;
  };
  return {
    unidades, pessoas, categorias, obras,
    unidade: (sigla) => procurar(unidades, sigla, 'a unidade com a sigla'),
    pessoa: (numero) => procurar(pessoas, numero, 'a pessoa com o número'),
    categoria: (nome) => procurar(categorias, nome, 'a categoria'),
    obra: (codigo) => procurar(obras, codigo, 'a obra'),
    // Objeto "utilizador" (com permissões) de quem faz cada passo — calculado uma só vez,
    // sempre com todas as extensões ligadas (ex.: as vistorias precisam de gerir_obras).
    utilizador(numero) {
      if (!utilizadores.has(numero)) utilizadores.set(numero, construirUtilizador(this.pessoa(numero), TODOS_OS_MODULOS));
      return utilizadores.get(numero);
    }
  };
}

// ---------------------------------------------------------------------
// 1. Unidades orgânicas (duas passagens: primeiro inserir, depois ligar à "mãe")
// ---------------------------------------------------------------------
function inserirUnidades(ref, lista) {
  for (const u of lista) {
    if (!TIPOS_UNIDADE[u.tipo]) throw erroSemente(`tipo de unidade inválido «${u.tipo}» (${u.sigla}).`);
    if (ref.unidades.has(u.sigla)) throw erroSemente(`sigla repetida «${u.sigla}».`);
    const { lastInsertRowid } = executar(
      `INSERT INTO unidades (sigla, nome, tipo, unidade_mae_id, descricao, recebe_queixas, ver_obras, gerir_obras, ver_mapa,
         cor, icone, ordem)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
      u.sigla, u.nome, u.tipo, u.descricao ?? null, u.recebe_queixas ? 1 : 0, u.ver_obras ? 1 : 0, u.gerir_obras ? 1 : 0,
      u.ver_mapa ? 1 : 0, u.cor ?? null, u.icone ?? null, u.ordem ?? 0
    );
    ref.unidades.set(u.sigla, umaLinha('SELECT * FROM unidades WHERE id = ?', lastInsertRowid));
  }
  for (const u of lista) {
    if (!u.mae) continue;
    const mae = ref.unidade(u.mae);
    executar('UPDATE unidades SET unidade_mae_id = ? WHERE id = ?', mae.id, ref.unidade(u.sigla).id);
    ref.unidades.get(u.sigla).unidade_mae_id = mae.id;
  }
}

// ---------------------------------------------------------------------
// 2. Trabalhadores. "hashes" vem já calculado (um por pessoa, cada um com o seu sal:
//    duas contas com a mesma senha de demonstração têm hashes diferentes).
// ---------------------------------------------------------------------
async function calcularHashes(lista) {
  return Promise.all(lista.map((p) => gerarHashSenhaAsync(SENHAS_DEMO[p.perfil] ?? '')));
}

function inserirPessoas(ref, lista, hashes) {
  const emails = new Set();
  const criadoEm = agora();
  for (const [i, p] of lista.entries()) {
    if (!Object.hasOwn(PERFIS, p.perfil)) throw erroSemente(`perfil desconhecido «${p.perfil}» (pessoa ${p.numero}).`);
    if (ref.pessoas.has(String(p.numero))) throw erroSemente(`número mecanográfico repetido «${p.numero}».`);
    const unidade = ref.unidade(p.unidade);
    const { lastInsertRowid } = executar(
      `INSERT INTO funcionarios (numero_mecanografico, nome, unidade_id, perfil, cargo, carreira, trabalho_terreno, telefone,
         email, senha_hash, ativo, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      String(p.numero), p.nome, unidade.id, p.perfil, p.cargo, p.carreira ?? null, p.terreno ? 1 : 0, p.telefone ?? null,
      gerarEmail(p.nome, emails), hashes[i], p.ativo === 0 ? 0 : 1, criadoEm
    );
    ref.pessoas.set(String(p.numero), umaLinha('SELECT * FROM funcionarios WHERE id = ?', lastInsertRowid));
  }
}

// ---------------------------------------------------------------------
// 3. Categorias de queixa
// ---------------------------------------------------------------------
function inserirCategorias(ref, lista) {
  lista.forEach((c, i) => {
    if (!PRIORIDADES[c.prioridade ?? 'normal']) throw erroSemente(`prioridade inválida na categoria «${c.nome}».`);
    if (!c.unidade && !c.entidade_externa) throw erroSemente(`a categoria «${c.nome}» precisa de unidade ou de entidade_externa.`);
    const unidadeId = c.unidade ? ref.unidade(c.unidade).id : null;
    const { lastInsertRowid } = executar(
      `INSERT INTO categorias (grupo, nome, unidade_sugerida_id, prioridade_sugerida, entidade_externa, ordem) VALUES (?, ?, ?, ?, ?, ?)`,
      c.grupo, c.nome, unidadeId, c.prioridade ?? 'normal', c.entidade_externa ?? null, c.ordem ?? i + 1
    );
    ref.categorias.set(c.nome, umaLinha('SELECT * FROM categorias WHERE id = ?', lastInsertRowid));
  });
}

// ---------------------------------------------------------------------
// 4. Obras e respetivo histórico
// ---------------------------------------------------------------------
function inserirObras(ref, lista) {
  const diaRelativo = (n) => (n === null || n === undefined ? null : somarDias(hoje(), n));
  for (const o of lista) {
    if (!TIPOS_OBRA[o.tipo]) throw erroSemente(`tipo de obra inválido «${o.tipo}» (${o.codigo}).`);
    if (!ESTADOS_OBRA[o.estado]) throw erroSemente(`estado de obra inválido «${o.estado}» (${o.codigo}).`);
    const historico = [...(o.historico ?? [])].sort((a, b) => a.dia - b.dia);
    const primeiro = historico[0]?.dia ?? o.inicio ?? 0;
    const ultimo = historico[historico.length - 1]?.dia ?? primeiro;
    const criadaEm = noPassado(momento(Math.min(primeiro, o.inicio ?? primeiro), '09:00'));
    const atualizadaEm = noPassado(momento(ultimo, historico[historico.length - 1]?.hora ?? '10:00'));
    const { lastInsertRowid } = executar(
      `INSERT INTO obras (codigo, designacao, tipo, estado, descricao, morada, freguesia, latitude, longitude, entidade, valor,
         percentagem, data_inicio, data_fim_prevista, data_conclusao, unidade_id, tecnico_id, criada_em, atualizada_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      o.codigo, o.designacao, o.tipo, o.estado, o.descricao ?? null, o.morada ?? null, o.freguesia ?? null,
      o.latitude ?? null, o.longitude ?? null, o.entidade ?? null, o.valor ?? null, o.percentagem ?? 0,
      diaRelativo(o.inicio), diaRelativo(o.fim_previsto), diaRelativo(o.conclusao),
      ref.unidade(o.unidade).id, o.tecnico ? ref.pessoa(o.tecnico).id : null, criadaEm, atualizadaEm
    );
    for (const h of historico) {
      if (h.estado && !ESTADOS_OBRA[h.estado]) throw erroSemente(`estado inválido «${h.estado}» no histórico da obra ${o.codigo}.`);
      executar(
        `INSERT INTO obra_historico (obra_id, funcionario_id, estado, percentagem, mensagem, criado_em) VALUES (?, ?, ?, ?, ?, ?)`,
        lastInsertRowid, h.por ? ref.pessoa(h.por).id : null, h.estado ?? null, h.percentagem ?? null, h.mensagem,
        noPassado(momento(h.dia, h.hora ?? '10:00'))
      );
    }
    ref.obras.set(o.codigo, umaLinha('SELECT * FROM obras WHERE id = ?', lastInsertRowid));
  }
}

// ---------------------------------------------------------------------
// 5. Proteção Civil: contactos, avisos à população, eventos, avisos IPMA e indicadores
// ---------------------------------------------------------------------

// Próximo código de aviso: 'AV-2026-001' (continua depois do maior existente).
function proximoCodigoAlerta(ano) {
  const base = `AV-${ano}-`;
  const linha = umaLinha('SELECT MAX(CAST(substr(codigo, ?) AS INTEGER)) AS ultimo FROM alertas WHERE codigo LIKE ?',
    base.length + 1, `${base}%`);
  return `${base}${String((linha?.ultimo ?? 0) + 1).padStart(3, '0')}`;
}

function inserirAlertas(ref, lista) {
  const ordenados = [...lista].sort((a, b) => momento(a.dia, a.hora).localeCompare(momento(b.dia, b.hora)));
  for (const a of ordenados) {
    const onde = `aviso «${a.titulo}»`;
    if (!NIVEIS_ALERTA[a.nivel]) throw erroSemente(`nível inválido «${a.nivel}» no ${onde}.`);
    if (!RISCOS[a.tipo_risco]) throw erroSemente(`risco inválido «${a.tipo_risco}» no ${onde}.`);
    const tipoAviso = a.tipo_aviso ?? 'preventivo';
    if (!TIPOS_AVISO[tipoAviso]) throw erroSemente(`tipo de aviso inválido «${tipoAviso}» no ${onde}.`);
    const criadoEm = noPassado(momento(a.dia, a.hora ?? '09:00'));

    let estado = 'rascunho';
    let criadoPor = a.criado_por ? ref.pessoa(a.criado_por).id : null;
    let emitidoPor = null; let emitidoEm = null; let validoAte = null; let terminadoPor = null; let terminadoEm = null;
    if (!a.rascunho) {
      emitidoPor = ref.pessoa(a.emitido_por).id;
      criadoPor = criadoPor ?? emitidoPor;
      emitidoEm = criadoEm;
      validoAte = a.validade_horas ? somarMinutos(criadoEm, a.validade_horas * 60) : null;
      estado = 'ativo';
      if (a.terminado_dia !== undefined && a.terminado_dia !== null) {
        estado = 'terminado';
        terminadoPor = ref.pessoa(a.terminado_por ?? a.emitido_por).id;
        terminadoEm = noPassado(momento(a.terminado_dia, a.terminado_hora ?? '09:00'));
      }
    }
    if (!criadoPor) throw erroSemente(`o ${onde} precisa de "criado_por" (rascunho) ou "emitido_por".`);
    executar(
      `INSERT INTO alertas (codigo, tipo_aviso, nivel, tipo_risco, titulo, mensagem, medidas, freguesias, estado, criado_por,
         criado_em, emitido_por, emitido_em, valido_ate, terminado_por, terminado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      proximoCodigoAlerta(criadoEm.slice(0, 4)), tipoAviso, a.nivel, a.tipo_risco, a.titulo, comMarca(a.mensagem), a.medidas ?? null,
      JSON.stringify(a.freguesias ?? ['Todo o concelho']), estado, criadoPor, criadoEm, emitidoPor, emitidoEm, validoAte,
      terminadoPor, terminadoEm
    );
  }
}

function inserirProtecaoCivil(ref) {
  const contactos = exportacao(dadosPC, 'contactos', 'protecao-civil.js');
  exportacao(dadosPC, 'cargosPC', 'protecao-civil.js');           // usados diretamente pelas rotas
  exportacao(dadosPC, 'modelosAlerta', 'protecao-civil.js', 'objeto');
  contactos.forEach((c, i) => executar(
    'INSERT INTO pc_contactos (entidade, tipo, contacto, observacoes, ordem) VALUES (?, ?, ?, ?, ?)',
    c.entidade, c.tipo, c.contacto ?? null, c.observacoes ?? null, c.ordem ?? i + 1
  ));

  inserirAlertas(ref, exportacao(dadosPC, 'alertas', 'protecao-civil.js'));

  // Eventos (decisões municipais), por ordem cronológica.
  let ultimoEpm = null;
  const eventos = [...exportacao(dadosPC, 'eventos', 'protecao-civil.js')]
    .sort((a, b) => momento(a.dia, a.hora).localeCompare(momento(b.dia, b.hora)));
  for (const e of eventos) {
    if (!TIPOS_EVENTO_PC[e.tipo]) throw erroSemente(`tipo de evento de proteção civil inválido «${e.tipo}».`);
    const valor = e.valor === undefined || e.valor === null ? null : String(e.valor);
    if (e.tipo === 'alterar_epm') {
      if (!NIVEIS_EPM[valor]) throw erroSemente(`nível de EPM inválido «${valor}».`);
      ultimoEpm = valor;
    }
    executar('INSERT INTO pc_eventos (tipo, valor, mensagem, funcionario_id, criado_em) VALUES (?, ?, ?, ?, ?)',
      e.tipo, valor, comMarca(e.mensagem), ref.pessoa(e.por).id, noPassado(momento(e.dia, e.hora ?? '09:00')));
  }

  // Avisos meteorológicos do IPMA (podem terminar no futuro).
  for (const a of exportacao(dadosPC, 'avisosMeteo', 'protecao-civil.js')) {
    if (!PARAMETROS_METEO[a.parametro]) throw erroSemente(`parâmetro meteorológico inválido «${a.parametro}».`);
    if (!['amarelo', 'laranja', 'vermelho'].includes(a.nivel)) throw erroSemente(`nível de aviso IPMA inválido «${a.nivel}».`);
    const inicio = momento(a.inicio_dia, a.inicio_hora ?? '00:00');
    executar(
      `INSERT INTO avisos_meteorologicos (parametro, nivel, inicio, fim, descricao, registado_por, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      a.parametro, a.nivel, inicio, somarMinutos(inicio, (a.duracao_horas ?? 24) * 60), comMarca(a.descricao, 'SIMULADO'),
      a.por ? ref.pessoa(a.por).id : null, noPassado(inicio)
    );
  }

  // Indicadores: EPM (último evento ou valor dado), perigo de incêndio rural e EPE.
  const perigo = dadosPC.perigoIncendio ?? 'reduzido';
  const epe = dadosPC.epe ?? 'normal';
  const epm = String(dadosPC.epm ?? ultimoEpm ?? '0');
  if (!CLASSES_PERIGO_INCENDIO[perigo]) throw erroSemente(`classe de perigo de incêndio inválida «${perigo}».`);
  if (!NIVEIS_EPE[epe]) throw erroSemente(`nível de EPE inválido «${epe}».`);
  if (!NIVEIS_EPM[epm]) throw erroSemente(`nível de EPM inválido «${epm}».`);
  for (const [chave, valor] of [['epm', epm], ['perigo_incendio', perigo], ['epe', epe]]) {
    executar('INSERT OR REPLACE INTO pc_indicadores (chave, valor, atualizado_por, atualizado_em) VALUES (?, ?, NULL, ?)',
      chave, valor, agora());
  }
}

// ---------------------------------------------------------------------
// 6. Ocorrências: reprodução dos cenários com o motor da API
// ---------------------------------------------------------------------

// Converte um passo do cenário nos dados que executarAcao espera.
function dadosDoPasso(ref, passo) {
  switch (passo.acao) {
    case 'encaminhar':
      return { unidade_id: ref.unidade(passo.para).id, mensagem: passo.mensagem };
    case 'devolver':
    case 'arquivar':
    case 'reabrir':
      return { motivo: passo.motivo ?? passo.mensagem };
    case 'enviar_equipa':
      return { funcionario_ids: (passo.pessoas ?? []).map((n) => ref.pessoa(n).id), instrucoes: passo.instrucoes };
    case 'remover_membro':
      return { funcionario_id: ref.pessoa(passo.pessoa).id };
    case 'progresso':
      return { estado: passo.estado, mensagem: passo.mensagem, resultado_vistoria: passo.resultado_vistoria };
    case 'informar_estado':
      return {
        estado: passo.estado, mensagem: passo.mensagem,
        previsao_conclusao: passo.previsao === undefined || passo.previsao === null ? undefined : somarDias(hoje(), passo.previsao)
      };
    case 'resolver':
    case 'marcar_resolvida':
    case 'nota':
      return { mensagem: passo.mensagem };
    case 'encerrar':
      return { resposta_municipe: passo.resposta ?? passo.resposta_municipe, mensagem: passo.mensagem };
    default:
      throw new Error(`ação desconhecida «${passo.acao}»`);
  }
}

// Dia de uma vistoria agendada: um dia não útil passa para o dia útil seguinte; nas
// vistorias já passadas, para o dia útil anterior (sem ficar antes da criação).
function diaUtilAgendado(diaRelativo, criacao) {
  let data = somarDias(hoje(), diaRelativo);
  if (!diaNaoUtil(data)) return data;
  if (diaRelativo <= 0) {
    let antes = data;
    while (diaNaoUtil(antes)) antes = somarDias(antes, -1);
    if (antes >= criacao.slice(0, 10)) return antes;
  }
  while (diaNaoUtil(data)) data = somarDias(data, 1);
  return data;
}

// Cria a ocorrência inicial de um cenário (queixa/interna/PC ou vistoria).
function criarDoCenario(ref, c, quando) {
  const criador = ref.utilizador(c.criada_por);
  const opcoes = { quando, notificar: false, semDetalhe: true };
  if (c.tipo === 'vistoria') {
    const obra = ref.obra(c.obra);
    return criarVistoria(criador, obra.id, {
      tipo_vistoria: c.tipo_vistoria,
      data_agendada: `${diaUtilAgendado(c.data_agendada_dia ?? 1, quando)} ${c.data_agendada_hora ?? '10:00'}`,
      funcionario_ids: (c.pessoas ?? []).map((n) => ref.pessoa(n).id),
      instrucoes: c.instrucoes, descricao: c.descricao, prioridade: c.prioridade
    }, opcoes).vistoria;
  }
  return criarOcorrencia(criador, {
    categoria_id: c.categoria ? ref.categoria(c.categoria).id : undefined,
    assunto: c.assunto, descricao: c.descricao, morada: c.morada, freguesia: c.freguesia,
    latitude: c.latitude, longitude: c.longitude, prioridade: c.prioridade, canal: c.canal,
    municipe_nome: c.municipe_nome, municipe_contacto: c.municipe_contacto,
    unidade_destino_id: c.destino ? ref.unidade(c.destino).id : undefined
  }, opcoes);
}

function reproduzirCenario(ref, c, inicio) {
  const oc = criarDoCenario(ref, c, inicio);
  // Confirma que o motor criou o que o cenário espera (tipo e unidade de origem).
  if (c.tipo && c.tipo !== oc.tipo) {
    throw new Error(`foi criada como «${oc.tipo}» e não «${c.tipo}» (confirme o perfil/unidade de quem cria)`);
  }
  if (c.origem && ref.unidade(c.origem).id !== oc.unidade_origem_id) {
    const real = [...ref.unidades.values()].find((u) => u.id === oc.unidade_origem_id)?.sigla;
    throw new Error(`a unidade de origem ficou «${real}» e não «${c.origem}»`);
  }
  let anterior = inicio;
  (c.passos ?? []).forEach((passo, i) => {
    // Cada passo acontece "min" minutos depois da criação (nunca antes do passo anterior nem no futuro).
    let quando = noPassado(somarMinutos(inicio, passo.min ?? 0));
    if (quando < anterior) quando = anterior;
    anterior = quando;
    try {
      executarAcao(passo.acao, oc.id, ref.utilizador(passo.por), dadosDoPasso(ref, passo),
        { quando, notificar: false, semDetalhe: true });
    } catch (erro) {
      throw new Error(`passo ${i + 1} («${passo.acao}» por ${passo.por}): ${erro.message}`);
    }
  });
}

function reproduzirOcorrencias(ref, lista) {
  // Por ordem cronológica, para a numeração (OC-2026-0001, 0002...) seguir as datas.
  const cenarios = lista
    .map((c, i) => ({ c, i, inicio: noPassado(momento(c.dia, c.hora ?? '09:00')) }))
    .sort((a, b) => a.inicio.localeCompare(b.inicio) || a.i - b.i);
  for (const { c, inicio } of cenarios) {
    const nome = c.assunto ?? `vistoria à obra ${c.obra}`;
    try {
      reproduzirCenario(ref, c, inicio);
    } catch (erro) {
      throw erroSemente(`cenário de ocorrência «${nome}» — ${erro.message.replace(/^Semente: /, '')}`);
    }
  }
  return cenarios.length;
}

// ---------------------------------------------------------------------
// 6b. Tarefas "no terreno" de reserva. Na lista da equipa, cada chefia da
//     demonstração deve ver alguém "No terreno" (a caminho / no local). Se os
//     cenários dos dados não deixarem nenhuma tarefa assim numa dessas unidades,
//     reproduz-se aqui um cenário curto de hoje (pelo mesmo motor da API).
//     Pessoas fictícias; ruas reais sem número de porta.
// ---------------------------------------------------------------------
const CENARIOS_NO_TERRENO = {
  UMAU: {
    tipo: 'interna', criada_por: '7010', candidatos: ['7015', '7014'],
    assunto: 'Verificação de obra sem comunicação prévia',
    descricao: 'A fiscalização comunicou obras de ampliação numa moradia sem aviso de obra afixado nem processo conhecido ' +
      'na DPTU. Verificar no local, recolher fotografias e identificar o dono da obra.',
    morada: 'Estrada dos Paulinos, Sarilhos Grandes', freguesia: 'Sarilhos Grandes', latitude: 38.6858, longitude: -8.9437,
    prioridade: 'normal', instrucoes: 'Levar a planta de localização e a máquina fotográfica.',
    chegada: 'No local. A obra está em curso; a equipa do empreiteiro foi identificada.'
  },
  UMOM: {
    tipo: 'interna', criada_por: '8030', candidatos: ['8034', '8035'],
    assunto: 'Calçada levantada junto à paragem de autocarro',
    descricao: 'Detetado pela equipa de manutenção: calçada levantada e lancil solto junto à paragem, com risco de queda ' +
      'para quem espera o autocarro. Repor a calçada e fixar o lancil.',
    morada: 'Avenida de Olivença', freguesia: 'União das Freguesias de Montijo e Afonsoeiro', latitude: 38.7047, longitude: -8.9701,
    prioridade: 'alta', instrucoes: 'Sinalizar a zona antes de começar.',
    chegada: 'No local; zona sinalizada. Cerca de 3 m² de calçada a repor.'
  },
  GM: {
    tipo: 'protecao_civil', criada_por: '9003', destino: 'GM', candidatos: ['1103', '1102'],
    assunto: 'EXERCÍCIO — Posto de informação à população',
    descricao: 'EXERCÍCIO de proteção civil: montar um posto de informação aos munícipes junto ao Mercado Municipal ' +
      'e registar os pedidos de apoio da população.',
    morada: 'Praça Gomes Freire de Andrade (Mercado Municipal)', freguesia: 'União das Freguesias de Montijo e Afonsoeiro',
    latitude: 38.7066, longitude: -8.9741, prioridade: 'normal', chefe: '1100',
    instrucoes: 'Levar os folhetos de autoproteção e a lista de contactos de apoio social.',
    chegada: 'EXERCÍCIO — Posto de informação montado; primeiros munícipes atendidos.'
  }
};

// Ids de quem tem agora uma tarefa "a caminho"/"no local" numa ocorrência a decorrer.
function idsNoTerreno() {
  return new Set(todasLinhas(
    `SELECT e.funcionario_id FROM ocorrencia_equipa e JOIN ocorrencias o ON o.id = e.ocorrencia_id
     WHERE e.ativo = 1 AND e.estado IN ('a_caminho', 'no_local') AND o.estado IN ('encaminhada', 'atribuida', 'em_curso', 'em_espera')`
  ).map((l) => l.funcionario_id));
}

function garantirTarefasNoTerreno(ref) {
  let criados = 0;
  for (const grupo of gruposDaDemonstracao()) {
    const modelo = CENARIOS_NO_TERRENO[grupo.sigla];
    const noTerreno = idsNoTerreno();
    if (!modelo || grupo.membros.some((f) => noTerreno.has(f.id))) continue;
    // Quem vai: o primeiro candidato que exista; senão, alguém do grupo que trabalhe no terreno.
    const pessoa = modelo.candidatos.find((n) => ref.pessoas.has(n)) ??
      (grupo.pessoas.find((f) => f.trabalho_terreno) ?? grupo.pessoas[0])?.numero_mecanografico;
    const chefe = modelo.chefe ?? modelo.criada_por;
    if (!pessoa || !ref.pessoas.has(chefe) || !ref.pessoas.has(modelo.criada_por)) continue;
    const cenario = {
      ...modelo, passos: [
        { min: 10, acao: 'enviar_equipa', por: chefe, pessoas: [pessoa], instrucoes: modelo.instrucoes },
        { min: 25, acao: 'progresso', por: pessoa, estado: 'a_caminho' },
        { min: 45, acao: 'progresso', por: pessoa, estado: 'no_local', mensagem: modelo.chegada }
      ]
    };
    try {
      reproduzirCenario(ref, cenario, noPassado(momento(0, '08:50')));
      criados++;
    } catch (erro) {
      throw erroSemente(`tarefa no terreno de reserva (${grupo.sigla}) — ${erro.message}`);
    }
  }
  return criados;
}

// ---------------------------------------------------------------------
// 7. Notificações por ler para as personas da demonstração (o sino tem conteúdo).
//    Os textos são os mesmos que o motor das ocorrências usa (assuntoEMorada...).
// ---------------------------------------------------------------------

function notificacoesDaPersona(u) {
  const lista = [];
  const ref = (oc) => ({ ref_tipo: 'ocorrencia', ref_id: oc.id });

  // Tarefas ativas atribuídas à pessoa.
  const tarefas = todasLinhas(
    `SELECT o.*, e.atribuido_em FROM ocorrencia_equipa e JOIN ocorrencias o ON o.id = e.ocorrencia_id
     WHERE e.funcionario_id = ? AND e.ativo = 1 AND e.estado <> 'concluido' AND o.estado IN ('atribuida', 'em_curso', 'em_espera')
     ORDER BY e.atribuido_em DESC LIMIT 3`, u.id);
  for (const t of tarefas) {
    lista.push({ quando: t.atribuido_em, dados: {
      tipo: 'tarefa', titulo: tituloDe(t, `${t.tipo === 'vistoria' ? 'Vistoria agendada' : 'Nova tarefa'}: ${t.numero}`),
      mensagem: assuntoEMorada(t), ...ref(t), urgente: ['alta', 'urgente'].includes(t.prioridade) ? 1 : 0
    } });
  }

  // Chefes: últimas ocorrências encaminhadas para as suas unidades (ainda abertas)
  // e trabalhos concluídos por encerrar.
  const geridas = u.unidades_geridas;
  if (u.nivel <= 2 && geridas.length) {
    const lista_ = marcadores(geridas.length);
    for (const oc of todasLinhas(
      `SELECT o.*, MAX(h.criado_em) AS encaminhada_em
       FROM ocorrencia_historico h JOIN ocorrencias o ON o.id = h.ocorrencia_id
       WHERE h.unidade_para_id IN (${lista_}) AND h.acao IN ('encaminhada', 'criada') AND h.funcionario_id <> ?
         AND o.unidade_atual_id IN (${lista_}) AND o.tipo <> 'vistoria'
         AND o.estado NOT IN ('registada', 'encerrada', 'arquivada')
       GROUP BY o.id ORDER BY encaminhada_em DESC LIMIT 3`,
      ...geridas, u.id, ...geridas)) {
      lista.push({ quando: oc.encaminhada_em, dados: {
        tipo: 'ocorrencia', titulo: tituloDe(oc, `Nova ocorrência encaminhada: ${oc.numero}`), mensagem: assuntoEMorada(oc), ...ref(oc),
        urgente: oc.prioridade === 'urgente' ? 1 : 0
      } });
    }
    for (const oc of todasLinhas(
      `SELECT * FROM ocorrencias WHERE estado = 'resolvida' AND unidade_atual_id IN (${lista_}) ORDER BY atualizada_em DESC LIMIT 2`,
      ...geridas)) {
      lista.push({ quando: oc.atualizada_em, dados: {
        tipo: 'ocorrencia', titulo: tituloDe(oc, `Trabalho concluído em ${oc.numero} — ocorrência pronta para encerramento`),
        mensagem: oc.assunto, ...ref(oc)
      } });
    }
  }

  // Atendimento: atualizações das queixas que registaram e estão em espera.
  if (u.permissoes.receber_queixas) {
    const recetoras = unidadesRecetorasDe(u);
    if (recetoras.length) {
      for (const oc of todasLinhas(
        `SELECT * FROM ocorrencias WHERE estado = 'em_espera' AND unidade_origem_id IN (${marcadores(recetoras.length)})
         ORDER BY atualizada_em DESC LIMIT 2`, ...recetoras)) {
        const previsao = oc.previsao_conclusao ? ` (previsão ${dataCurta(oc.previsao_conclusao)})` : '';
        lista.push({ quando: oc.atualizada_em, dados: {
          tipo: 'ocorrencia', titulo: `Atualização: ${oc.numero} — ${ESTADOS_OCORRENCIA.em_espera.rotulo}${previsao}`,
          mensagem: oc.assunto, ...ref(oc)
        } });
      }
    }
  }

  // Avisos de proteção civil ativos (todos os trabalhadores os recebem quando são emitidos).
  for (const a of todasLinhas("SELECT * FROM alertas WHERE estado = 'ativo' ORDER BY emitido_em DESC")) {
    lista.push({ quando: a.emitido_em, dados: {
      tipo: 'alerta', titulo: `EXERCÍCIO · Aviso ${a.nivel} — ${a.titulo}`,
      mensagem: `${comPontoFinal(a.mensagem)} Área: ${areaDoAviso(a.freguesias)}.`,
      ref_tipo: 'alerta', ref_id: a.id, urgente: ['laranja', 'vermelho'].includes(a.nivel) ? 1 : 0
    } });
  }
  return lista;
}

function criarNotificacoesDemo(ref) {
  let total = 0;
  for (const numero of PERSONAS_DEMO) {
    if (!ref.pessoas.has(numero)) continue;
    const u = ref.utilizador(numero);
    // Mensagem de boas-vindas (já lida).
    const [boasVindas] = notificar(u.id, {
      tipo: 'sistema', titulo: 'Bem-vindo(a) à Consola CMM',
      mensagem: 'Simulação para um projeto escolar (PAP). Pessoas, contactos, ocorrências e decisões são fictícios; ' +
        'a estrutura orgânica, os locais e a legislação são reais.'
    }, { quando: noPassado(momento(-1, '08:00')) });
    executar('UPDATE notificacoes SET lida = 1 WHERE id = ?', boasVindas.id);
    total++;
    for (const n of notificacoesDaPersona(u)) {
      notificar(u.id, n.dados, { quando: n.quando });
      total++;
    }
  }
  return total;
}

// ---------------------------------------------------------------------
// Função principal
// ---------------------------------------------------------------------

/**
 * Preenche a base de dados (que deve estar vazia) com todos os dados de demonstração.
 * Primeiro calcula as senhas (em paralelo, alguns segundos); depois grava tudo numa só
 * transação: se algum dado estiver errado, nada fica gravado.
 * @returns {Promise<object>} contagens do que foi criado
 */
export async function semear() {
  const inicio = Date.now();
  console.log('A preparar a base de dados de demonstração… (pode demorar alguns segundos)');
  const ref = criarReferencias();
  const pessoas = exportacao(dadosPessoas, 'pessoas', 'pessoas.js');
  const hashes = await calcularHashes(pessoas);
  const resumo = transacao(() => {
    inserirUnidades(ref, exportacao(dadosUnidades, 'unidades', 'unidades.js'));
    inserirPessoas(ref, pessoas, hashes);
    inserirCategorias(ref, exportacao(dadosCategorias, 'categorias', 'categorias.js'));
    inserirObras(ref, exportacao(dadosObras, 'obras', 'obras.js'));
    inserirProtecaoCivil(ref);
    const cenarios = reproduzirOcorrencias(ref, exportacao(dadosOcorrencias, 'ocorrencias', 'ocorrencias.js')) +
      garantirTarefasNoTerreno(ref);
    const registos = gerarHistoricoAssiduidade(30);
    garantirAssiduidadeDoDia();
    const notificacoes = criarNotificacoesDemo(ref);
    return {
      unidades: ref.unidades.size, pessoas: ref.pessoas.size, categorias: ref.categorias.size, obras: ref.obras.size,
      ocorrencias: cenarios, registos_assiduidade: registos, notificacoes
    };
  });
  console.log(`Dados de demonstração criados em ${Date.now() - inicio} ms:`,
    `${resumo.unidades} unidades, ${resumo.pessoas} pessoas, ${resumo.categorias} categorias, ${resumo.obras} obras,`,
    `${resumo.ocorrencias} ocorrências, ${resumo.registos_assiduidade} registos de assiduidade, ${resumo.notificacoes} notificações.`);
  return resumo;
}

/**
 * Aviso para o arranque quando os dados de demonstração não são de hoje (as datas da
 * semente são relativas ao dia em que foi criada). Devolve o texto ou null.
 */
export function avisoSementeAntiga() {
  const criada = umaLinha('SELECT MIN(criado_em) AS c FROM funcionarios')?.c;
  if (!criada || criada.slice(0, 10) === hoje()) return null;
  return `A base de dados foi criada em ${dataCurta(criada)}. Para uma demonstração com dados frescos: npm run reset`;
}
