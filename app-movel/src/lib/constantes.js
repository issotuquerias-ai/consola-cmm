// Ajudas para as enumerações de GET /api/constantes (rótulos e cores).
//
// O servidor é a "fonte única" dos rótulos e cores (servidor/src/constantes.js). A sessão carrega-as
// no arranque (useSessao().constantes). Cada grupo é um objeto { chave: { rotulo, cor?, ... } }, ex.:
//   constantes.estados_ocorrencia.em_curso → { rotulo: 'Em curso', cor: '#ea580c', descricao: '...' }
//
// Uso:  rotulo(constantes, 'estados_equipa', 'a_caminho')  → 'A caminho'
//       cor(constantes, 'prioridades', 'urgente')          → '#dc2626'
// Se as constantes ainda não chegaram, usamos os valores de recurso abaixo (para as listas
// mais visíveis) ou transformamos a chave num texto legível ('em_espera' → 'Em espera').
import { cores } from '../tema';

// Valores de recurso (iguais aos de spec 05) para a app nunca mostrar chaves "cruas"
const RECURSO = {
  prioridades: {
    baixa: { rotulo: 'Baixa', cor: '#64748b' },
    normal: { rotulo: 'Normal', cor: '#2563eb' },
    alta: { rotulo: 'Alta', cor: '#ea580c' },
    urgente: { rotulo: 'Urgente', cor: '#dc2626' },
  },
  estados_equipa: {
    notificado: { rotulo: 'Por iniciar', cor: '#64748b' },
    a_caminho: { rotulo: 'A caminho', cor: '#2563eb' },
    no_local: { rotulo: 'No local', cor: '#ea580c' },
    concluido: { rotulo: 'Concluído', cor: '#16a34a' },
  },
  estados_ocorrencia: {
    registada: { rotulo: 'Registada', cor: '#64748b' },
    encaminhada: { rotulo: 'Encaminhada', cor: '#2563eb' },
    atribuida: { rotulo: 'Equipa enviada', cor: '#7c3aed' },
    em_curso: { rotulo: 'Em curso', cor: '#ea580c' },
    em_espera: { rotulo: 'Em espera', cor: '#b45309' },
    resolvida: { rotulo: 'Resolvida', cor: '#16a34a' },
    encerrada: { rotulo: 'Encerrada', cor: '#166534' },
    arquivada: { rotulo: 'Arquivada', cor: '#475569' },
  },
  tipos_aviso: {
    preventivo: { rotulo: 'Aviso preventivo' },
    acao: { rotulo: 'Aviso de ação' },
  },
  resultados_vistoria: {
    aprovada: { rotulo: 'Aprovada', cor: '#16a34a' },
    aprovada_reservas: { rotulo: 'Aprovada com reservas', cor: '#ca8a04' },
    reprovada: { rotulo: 'Reprovada', cor: '#dc2626' },
  },
  niveis_alerta: {
    azul: { rotulo: 'Azul', descricao: 'Informação', cor: '#1e88e5', cor_texto: '#ffffff', peso: 1 },
    amarelo: {
      rotulo: 'Amarelo',
      descricao: 'Risco para determinadas atividades; manter-se informado',
      cor: '#f2c200',
      cor_texto: '#1b2733',
      peso: 2,
    },
    laranja: {
      rotulo: 'Laranja',
      descricao: 'Risco moderado a elevado; seguir as medidas de autoproteção',
      cor: '#f57c00',
      cor_texto: '#ffffff',
      peso: 3,
    },
    vermelho: {
      rotulo: 'Vermelho',
      descricao: 'Risco extremo; cumprir de imediato as indicações das autoridades',
      cor: '#d32f2f',
      cor_texto: '#ffffff',
      peso: 4,
    },
  },
  // Grupos com acentos: sem estes recursos, humanizar('protecao_civil') daria um texto sem acentos
  tipos_ocorrencia: {
    queixa: { rotulo: 'Queixa de munícipe' },
    interna: { rotulo: 'Ocorrência interna' },
    vistoria: { rotulo: 'Vistoria a obra' },
    protecao_civil: { rotulo: 'Proteção Civil' },
  },
  tipos_notificacao: {
    ocorrencia: { rotulo: 'Ocorrência' },
    tarefa: { rotulo: 'Tarefa' },
    alerta: { rotulo: 'Aviso de Proteção Civil' },
    assiduidade: { rotulo: 'Assiduidade' },
    obra: { rotulo: 'Obra' },
    protecao_civil: { rotulo: 'Proteção Civil' },
    sistema: { rotulo: 'Sistema' },
  },
  acoes_historico: {
    criada: { rotulo: 'Ocorrência registada', icone: 'plus' },
    encaminhada: { rotulo: 'Encaminhada', icone: 'send' },
    devolvida: { rotulo: 'Devolvida à triagem', icone: 'undo' },
    equipa_enviada: { rotulo: 'Equipa enviada', icone: 'users' },
    membro_removido: { rotulo: 'Elemento retirado da equipa', icone: 'user-minus' },
    a_caminho: { rotulo: 'A caminho', icone: 'navigation' },
    no_local: { rotulo: 'Chegou ao local', icone: 'map-pin' },
    trabalho_concluido: { rotulo: 'Trabalho concluído', icone: 'check' },
    estado_atualizado: { rotulo: 'Estado atualizado', icone: 'clock' },
    nota: { rotulo: 'Nota', icone: 'message' },
    anexo: { rotulo: 'Fotografia adicionada', icone: 'camera' },
    resolvida: { rotulo: 'Marcada como resolvida', icone: 'check-circle' },
    encerrada: { rotulo: 'Encerrada', icone: 'lock' },
    arquivada: { rotulo: 'Arquivada', icone: 'archive' },
    reaberta: { rotulo: 'Reaberta', icone: 'rotate' },
    vistoria_resultado: { rotulo: 'Resultado da vistoria', icone: 'clipboard' },
  },
  estados_assiduidade: {
    presente: { rotulo: 'Ao serviço', cor: '#16a34a', conta_como: 'presenca' },
    servico_externo: { rotulo: 'Serviço externo / no terreno', cor: '#0d9488', conta_como: 'presenca' },
    teletrabalho: { rotulo: 'Teletrabalho', cor: '#2563eb', conta_como: 'presenca' },
    piquete: { rotulo: 'Piquete / prevenção', cor: '#9333ea', conta_como: 'presenca' },
    formacao: { rotulo: 'Formação', cor: '#4f46e5', conta_como: 'presenca' },
    ferias: { rotulo: 'Férias', cor: '#0ea5e9', conta_como: 'ausencia_justificada' },
    baixa_medica: { rotulo: 'Doença', cor: '#db2777', conta_como: 'ausencia_justificada' },
    assistencia_familia: { rotulo: 'Assistência a familiar', cor: '#a855f7', conta_como: 'ausencia_justificada' },
    acidente_servico: { rotulo: 'Acidente em serviço', cor: '#be123c', conta_como: 'ausencia_justificada' },
    licenca_parental: { rotulo: 'Licença parental', cor: '#c026d3', conta_como: 'ausencia_justificada' },
    falta_justificada: { rotulo: 'Falta justificada', cor: '#7c3aed', conta_como: 'ausencia_justificada' },
    falta_injustificada: { rotulo: 'Falta injustificada', cor: '#dc2626', conta_como: 'ausencia_injustificada' },
    dispensa: { rotulo: 'Tolerância de ponto / dispensa', cor: '#475569', conta_como: 'folga' },
    folga: { rotulo: 'Folga / descanso', cor: '#94a3b8', conta_como: 'folga' },
  },
  riscos: {
    cheia: { rotulo: 'Cheias, inundações e marés' },
    meteorologia: { rotulo: 'Meteorologia adversa (vento forte, trovoada, chuva intensa)' },
    incendio_rural: { rotulo: 'Incêndio rural' },
    incendio_urbano: { rotulo: 'Incêndio urbano' },
    onda_calor: { rotulo: 'Onda de calor / ilha de calor' },
    vaga_frio: { rotulo: 'Vaga de frio' },
    sismo: { rotulo: 'Sismo' },
    tsunami: { rotulo: 'Tsunami' },
    materias_perigosas: { rotulo: 'Acidente com matérias perigosas' },
    acidente_rodoviario: { rotulo: 'Acidente rodoviário grave (A12/A33/A13)' },
    acidente_ferroviario: { rotulo: 'Acidente ferroviário' },
    colapso_estrutura: { rotulo: 'Colapso de estruturas / edifícios' },
    falha_infraestrutura: { rotulo: 'Falha de pontes e viadutos' },
    evento_multidao: { rotulo: 'Evento com grande concentração de pessoas' },
    outro: { rotulo: 'Outro' },
  },
};

// Devolve o objeto completo de uma entrada ({ rotulo, cor, ... }) ou null
export function entrada(constantes, grupo, chave) {
  if (chave == null) return null;
  return constantes?.[grupo]?.[chave] ?? RECURSO[grupo]?.[chave] ?? null;
}

// Rótulo legível de uma chave
export function rotulo(constantes, grupo, chave, recurso) {
  const valor = entrada(constantes, grupo, chave);
  if (valor?.rotulo) return valor.rotulo;
  if (recurso !== undefined) return recurso;
  return humanizar(chave);
}

// Cor de uma chave (ou a cor de recurso indicada)
export function cor(constantes, grupo, chave, recurso = cores.textoSuave) {
  return entrada(constantes, grupo, chave)?.cor ?? recurso;
}

// Lista ordenada de um grupo, para seletores/chips: [{ chave, rotulo, cor, ... }]
export function listar(constantes, grupo) {
  const objeto = constantes?.[grupo] ?? RECURSO[grupo] ?? {};
  if (Array.isArray(objeto)) return objeto; // ex.: freguesias (lista de { nome, latitude, longitude })
  return Object.entries(objeto).map(([chave, valor]) => ({ chave, ...valor }));
}

// Palavras que aparecem nas chaves sem acentos (último recurso, quando não há rótulo nenhum)
const PALAVRAS_ACENTUADAS = {
  protecao: 'proteção',
  civil: 'Civil',
  notificacao: 'notificação',
  ocorrencia: 'ocorrência',
  situacao: 'situação',
  concluido: 'concluído',
  concluida: 'concluída',
  atribuida: 'atribuída',
  servico: 'serviço',
  ferias: 'férias',
  formacao: 'formação',
  licenca: 'licença',
  assistencia: 'assistência',
  familia: 'família',
  medica: 'médica',
  incendio: 'incêndio',
  materias: 'matérias',
  rodoviario: 'rodoviário',
  ferroviario: 'ferroviário',
  multidao: 'multidão',
  justificacao: 'justificação',
  rececao: 'receção',
  provisoria: 'provisória',
  utilizacao: 'utilização',
  seguranca: 'segurança',
  conservacao: 'conservação',
  fiscalizacao: 'fiscalização',
  municipe: 'munícipe',
  prontidao: 'prontidão',
  epoca: 'época',
};

// 'em_espera' → 'Em espera' · 'protecao_civil' → 'Proteção Civil' (só quando não há rótulo)
export function humanizar(chave) {
  const texto = String(chave ?? '')
    .split('_')
    .filter(Boolean)
    .map((palavra) => PALAVRAS_ACENTUADAS[palavra] ?? palavra)
    .join(' ')
    .trim();
  return texto ? texto[0].toUpperCase() + texto.slice(1) : '';
}

// Rótulo curto de um nível de aviso ('Azul', 'Amarelo', 'Laranja', 'Vermelho').
// O servidor envia só a cor; se uma versão antiga enviar 'Azul — informação', fica a parte antes do travessão.
export function rotuloNivel(constantes, nivel) {
  return rotulo(constantes, 'niveis_alerta', nivel).split(' — ')[0];
}

// Nome curto da freguesia: 'União das Freguesias de Montijo e Afonsoeiro' → 'Montijo e Afonsoeiro'
export function nomeCurtoFreguesia(nome) {
  return String(nome ?? '').replace(/^União das Freguesias d[eo]s?\s+/i, '');
}

// Peso (1 a 4) de um nível de alerta, para escolher o mais grave
export function pesoNivelAlerta(constantes, nivel) {
  return Number(entrada(constantes, 'niveis_alerta', nivel)?.peso) || 0;
}

// Estados de ocorrência que já não estão "ativos"
export const ESTADOS_FECHADOS = ['encerrada', 'arquivada'];
