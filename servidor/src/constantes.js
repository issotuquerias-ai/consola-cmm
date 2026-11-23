// =====================================================================
// Constantes da Consola CMM — fonte única de verdade para todas as
// enumerações (códigos, rótulos em português e cores).
// A base de dados guarda só o código (ex.: 'em_espera'); os rótulos e as
// cores vêm daqui. Os clientes (PWA e app) recebem-nas em GET /api/constantes
// através de constantesPublicas(). A ordem das chaves é a ordem de apresentação.
// =====================================================================

// ---------------------------------------------------------------------
// Perfis (definem a aba do login e o nível hierárquico)
//   nível 1 = dirigente/decisor, nível 2 = chefia intermédia, nível 3 = trabalhador
// ---------------------------------------------------------------------
export const PERFIS = {
  chefe_divisao: {
    rotulo: 'Chefe de Divisão', rotulo_curto: 'Chefe de Divisão', nivel: 1,
    descricao: 'Dirigente intermédio de 2.º grau'
  },
  chefe_unidade: {
    rotulo: 'Chefe de Unidade', rotulo_curto: 'Chefe de Unidade', nivel: 2,
    descricao: 'Dirigente intermédio de 3.º grau'
  },
  coordenador_gabinete: {
    rotulo: 'Coordenador(a)', rotulo_curto: 'Coordenador(a)', nivel: 1,
    descricao: 'Coordenação de gabinete ou serviço não integrado em divisão'
  },
  trabalhador: {
    rotulo: 'Trabalhador(a)', rotulo_curto: 'Trabalhador(a)', nivel: 3,
    descricao: 'Técnicos superiores, assistentes técnicos e assistentes operacionais'
  },
  presidente: {
    rotulo: 'Presidente da Câmara', rotulo_curto: 'Presidente da Câmara', nivel: 1,
    descricao: 'Autoridade municipal de proteção civil (Lei n.º 65/2007, art. 6.º)'
  },
  vereador: {
    rotulo: 'Vereador(a) com o pelouro da Proteção Civil', rotulo_curto: 'Vereador(a)', nivel: 1,
    descricao: 'Exerce as competências de proteção civil delegadas pelo Presidente'
  },
  coordenador_pc: {
    rotulo: 'Coordenador(a) Municipal de Proteção Civil', rotulo_curto: 'Coordenador(a) Municipal', nivel: 1,
    descricao: 'Dirige o SMPC e coordena as operações (Lei n.º 65/2007, arts. 14.º-A e 15.º-A)'
  },
  tecnico_pc: {
    rotulo: 'Técnico(a) / Operacional do SMPC', rotulo_curto: 'Técnico(a) SMPC', nivel: 3,
    descricao: 'Prepara avisos, regista ocorrências e acompanha as operações no terreno'
  },
  direcao_smas: {
    rotulo: 'Direção (Diretor(a) Delegado(a) / Chefe de Divisão)', rotulo_curto: 'Direção', nivel: 1,
    descricao: 'Diretor(a) Delegado(a) (1.º grau) e Chefes de Divisão dos SMAS (2.º grau)'
  },
  encarregado_smas: {
    rotulo: 'Encarregado(a) / Coordenador(a)', rotulo_curto: 'Encarregado(a)', nivel: 2,
    descricao: 'Encarregados operacionais e coordenadores técnicos dos serviços dos SMAS'
  }
};

// Abas do login por tipo de unidade (ordem = ordem das abas).
export const ABAS_LOGIN = {
  divisao: ['chefe_divisao', 'chefe_unidade', 'trabalhador'],
  gabinete: ['coordenador_gabinete', 'trabalhador'],
  servico: ['presidente', 'vereador', 'coordenador_pc', 'tecnico_pc'],
  smas: ['direcao_smas', 'encarregado_smas', 'trabalhador']
};

// Grupos do ecrã de login (que tipos de unidade aparecem em cada grupo).
export const GRUPOS_LOGIN = [
  { id: 'divisoes', titulo: 'Divisões municipais', tipos: ['divisao'] },
  { id: 'gabinetes', titulo: 'Gabinetes e serviços', tipos: ['gabinete', 'servico'] },
  { id: 'smas', titulo: 'Serviços Municipalizados', tipos: ['smas'] }
];

// Tipos de unidade orgânica (coluna unidades.tipo).
export const TIPOS_UNIDADE = {
  divisao: { rotulo: 'Divisão municipal' },
  unidade: { rotulo: 'Unidade municipal de 3.º grau' },
  gabinete: { rotulo: 'Gabinete' },
  servico: { rotulo: 'Serviço municipal' },
  smas: { rotulo: 'Serviços Municipalizados' },
  smas_setor: { rotulo: 'Divisão / serviço dos SMAS' }
};

// Sigla do Serviço Municipal de Proteção Civil (os seus membros têm a consola de PC).
export const SIGLA_SMPC = 'SMPC';

// Senhas de demonstração por perfil (só usadas pela semente; documentadas no README).
export const SENHAS_DEMO = {
  chefe_divisao: 'chefe123',
  coordenador_gabinete: 'chefe123',
  direcao_smas: 'chefe123',
  chefe_unidade: 'unidade123',
  encarregado_smas: 'unidade123',
  trabalhador: 'trab123',
  tecnico_pc: 'trab123',
  presidente: 'presidente123',
  vereador: 'vereador123',
  coordenador_pc: 'coord123'
};

// Números mecanográficos das pessoas usadas na apresentação (spec 05 §6).
// Na simulação da assiduidade estão sempre "de serviço".
export const PERSONAS_DEMO = [
  '1101', '1100', '1121',
  '5000', '5001', '5010', '5011', '5012', '5020',
  '7000', '7010', '7011', '7012',
  '8000', '8030', '8031',
  '9000', '9001', '9002', '9003'
];

// ---------------------------------------------------------------------
// Ocorrências
// ---------------------------------------------------------------------
export const ESTADOS_OCORRENCIA = {
  registada: { rotulo: 'Registada', cor: '#64748b', descricao: 'Recebida pelo atendimento, aguarda triagem' },
  encaminhada: { rotulo: 'Encaminhada', cor: '#2563eb', descricao: 'Na unidade responsável, aguarda decisão da chefia' },
  atribuida: { rotulo: 'Equipa enviada', cor: '#7c3aed', descricao: 'Equipa designada, ainda não está no local' },
  em_curso: { rotulo: 'Em curso', cor: '#ea580c', descricao: 'Equipa no local / trabalho a decorrer' },
  em_espera: { rotulo: 'Em espera', cor: '#b45309', descricao: 'Intervenção demorada (material, obra, terceiros) — com previsão' },
  resolvida: { rotulo: 'Resolvida', cor: '#16a34a', descricao: 'Trabalho concluído, aguarda encerramento pela chefia' },
  encerrada: { rotulo: 'Encerrada', cor: '#166534', descricao: 'Processo fechado e munícipe informado' },
  arquivada: { rotulo: 'Arquivada', cor: '#475569', descricao: 'Sem seguimento (duplicada, fora da competência municipal…)' }
};

// Estado de cada elemento da equipa (ocorrencia_equipa.estado).
export const ESTADOS_EQUIPA = {
  notificado: { rotulo: 'Por iniciar', cor: '#64748b' },
  a_caminho: { rotulo: 'A caminho', cor: '#2563eb' },
  no_local: { rotulo: 'No local', cor: '#ea580c' },
  concluido: { rotulo: 'Concluído', cor: '#16a34a' }
};

export const PRIORIDADES = {
  baixa: { rotulo: 'Baixa', cor: '#64748b' },
  normal: { rotulo: 'Normal', cor: '#2563eb' },
  alta: { rotulo: 'Alta', cor: '#ea580c' },
  urgente: { rotulo: 'Urgente', cor: '#dc2626', descricao: 'Risco para pessoas ou bens' }
};

// Canal de entrada da ocorrência.
export const CANAIS = {
  portal_queixa: { rotulo: 'Portal da Queixa' },
  presencial: { rotulo: 'Atendimento presencial' },
  telefone: { rotulo: 'Telefone' },
  email: { rotulo: 'E-mail' },
  livro_reclamacoes: { rotulo: 'Livro de Reclamações' },
  interno: { rotulo: 'Deteção interna' },
  protecao_civil: { rotulo: 'Proteção Civil' }
};

export const TIPOS_OCORRENCIA = {
  queixa: { rotulo: 'Queixa de munícipe' },
  interna: { rotulo: 'Ocorrência interna' },
  vistoria: { rotulo: 'Vistoria a obra' },
  protecao_civil: { rotulo: 'Proteção Civil' }
};

// Ações registadas na linha do tempo (ocorrencia_historico.acao) + nome do ícone.
export const ACOES_HISTORICO = {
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
  vistoria_resultado: { rotulo: 'Resultado da vistoria', icone: 'clipboard' }
};

export const TIPOS_NOTIFICACAO = {
  ocorrencia: { rotulo: 'Ocorrência' },
  tarefa: { rotulo: 'Tarefa' },
  alerta: { rotulo: 'Aviso de Proteção Civil' },
  assiduidade: { rotulo: 'Assiduidade' },
  obra: { rotulo: 'Obra' },
  protecao_civil: { rotulo: 'Proteção Civil' },
  sistema: { rotulo: 'Sistema' }
};

// ---------------------------------------------------------------------
// Assiduidade (LTFP, art. 134.º)
//   conta_como: 'presenca' | 'ausencia_justificada' | 'ausencia_injustificada' | 'folga'
//   letra: código de uma letra para o mapa mensal
// ---------------------------------------------------------------------
export const ESTADOS_ASSIDUIDADE = {
  presente: { rotulo: 'Ao serviço', cor: '#16a34a', letra: 'P', conta_como: 'presenca' },
  servico_externo: { rotulo: 'Serviço externo / no terreno', cor: '#0d9488', letra: 'E', conta_como: 'presenca' },
  teletrabalho: { rotulo: 'Teletrabalho', cor: '#2563eb', letra: 'T', conta_como: 'presenca' },
  piquete: { rotulo: 'Piquete / prevenção', cor: '#9333ea', letra: 'Q', conta_como: 'presenca' },
  formacao: { rotulo: 'Formação', cor: '#4f46e5', letra: 'F', conta_como: 'presenca' },
  ferias: { rotulo: 'Férias', cor: '#0ea5e9', letra: 'V', conta_como: 'ausencia_justificada' },
  baixa_medica: { rotulo: 'Doença', cor: '#db2777', letra: 'D', conta_como: 'ausencia_justificada' },
  assistencia_familia: { rotulo: 'Assistência a familiar', cor: '#a855f7', letra: 'A', conta_como: 'ausencia_justificada' },
  acidente_servico: { rotulo: 'Acidente em serviço', cor: '#be123c', letra: 'S', conta_como: 'ausencia_justificada' },
  licenca_parental: { rotulo: 'Licença parental', cor: '#c026d3', letra: 'L', conta_como: 'ausencia_justificada' },
  falta_justificada: { rotulo: 'Falta justificada', cor: '#7c3aed', letra: 'J', conta_como: 'ausencia_justificada' },
  falta_injustificada: { rotulo: 'Falta injustificada', cor: '#dc2626', letra: 'I', conta_como: 'ausencia_injustificada' },
  dispensa: { rotulo: 'Tolerância de ponto / dispensa', cor: '#475569', letra: 'X', conta_como: 'folga' },
  folga: { rotulo: 'Folga / descanso', cor: '#94a3b8', letra: '–', conta_como: 'folga' }
};

// Situações calculadas para a lista da chefia (não são guardadas na base de dados).
export const SITUACOES_DERIVADAS = {
  no_terreno: { rotulo: 'No terreno', cor: '#0d9488' },
  sem_registo: { rotulo: 'Sem registo de entrada', rotulo_atraso: 'Sem registo (atraso)', cor: '#ea580c' },
  justificacao_pendente: { rotulo: 'Justificação pendente', cor: '#f97316' }
};

// Estados em que a pessoa está disponível para receber uma tarefa.
export const ESTADOS_DISPONIVEIS = ['presente', 'servico_externo', 'piquete'];

// Depois desta hora, quem ainda não tem registo aparece como "atraso".
export const HORA_LIMITE_ATRASO = '09:30';

// Prazo para o trabalhador enviar a justificação de uma falta: 5 dias ÚTEIS
// (os fins de semana e os feriados não contam). Ver utils.somarDiasUteis().
export const PRAZO_JUSTIFICACAO_DIAS_UTEIS = 5;

// Indicação disciplinar para o mapa mensal da chefia (alínea g) do n.º 3 do art. 297.º da LTFP):
// número de faltas injustificadas no ano civil a partir do qual se mostra um aviso.
export const LIMITES_FALTAS_INJUSTIFICADAS = {
  alerta: { consecutivas: 3, interpoladas: 5 },
  critico: { consecutivas: 5, interpoladas: 10 }
};

// ---------------------------------------------------------------------
// Obras
// ---------------------------------------------------------------------
export const TIPOS_OBRA = {
  empreitada: {
    rotulo: 'Empreitada municipal', prefixo: 'EMP',
    descricao: 'Obra pública municipal (Código dos Contratos Públicos) acompanhada pela UMOM/DOSUAQV'
  },
  particular: {
    rotulo: 'Obra particular (RJUE)', prefixo: 'PROC',
    descricao: 'Operação urbanística particular licenciada pela UMAU/DPTU; fiscalização pela UMFC'
  },
  loteamento: {
    rotulo: 'Loteamento / obras de urbanização', prefixo: 'LOT',
    descricao: 'Alvará de loteamento e obras de urbanização acompanhadas pela UMAU/DPTU'
  },
  rede_smas: {
    rotulo: 'Redes de água e saneamento (SMAS)', prefixo: 'SMAS',
    descricao: 'Obras de redes públicas de água e saneamento (DTRAS/SPORPASGC)'
  }
};

// Estados de uma obra (percursos típicos na spec 05 "OBRAS").
export const ESTADOS_OBRA = {
  em_projeto: { rotulo: 'Em projeto', cor: '#64748b', grupo: 'preparacao', descricao: 'Obra municipal em fase de projeto' },
  em_apreciacao: { rotulo: 'Em apreciação (RJUE)', cor: '#6366f1', grupo: 'preparacao', descricao: 'Pedido particular ou de loteamento em apreciação' },
  em_contratacao: { rotulo: 'Em contratação (CCP)', cor: '#9333ea', grupo: 'preparacao', descricao: 'Procedimento de contratação pública da empreitada' },
  licenciada: { rotulo: 'A aguardar início', cor: '#0891b2', grupo: 'preparacao', descricao: 'Título emitido / contrato eficaz' },
  em_curso: { rotulo: 'Em execução', cor: '#2563eb', grupo: 'em_curso' },
  suspensa: { rotulo: 'Suspensa', cor: '#ca8a04', grupo: 'parada' },
  embargada: { rotulo: 'Embargada', cor: '#dc2626', grupo: 'parada' },
  aguarda_vistoria: { rotulo: 'A aguardar vistoria', cor: '#ea580c', grupo: 'vistoria' },
  rececao_provisoria: { rotulo: 'Em garantia (receção provisória)', cor: '#0d9488', grupo: 'concluida' },
  concluida: { rotulo: 'Concluída', cor: '#16a34a', grupo: 'concluida' },
  arquivada: { rotulo: 'Arquivada', cor: '#6b7280', grupo: 'arquivada', descricao: 'Indeferido, caducado, desistência…' }
};

// Grupos de estados de obra (filtros rápidos na página de obras, por esta ordem).
export const GRUPOS_OBRA = {
  preparacao: { rotulo: 'Em preparação' },
  em_curso: { rotulo: 'Em execução' },
  vistoria: { rotulo: 'A aguardar vistoria' },
  parada: { rotulo: 'Suspensas / embargadas' },
  concluida: { rotulo: 'Concluídas / em garantia' },
  arquivada: { rotulo: 'Arquivadas' }
};

export const TIPOS_VISTORIA = {
  fiscalizacao: { rotulo: 'Vistoria de fiscalização' },
  vistoria_utilizacao: { rotulo: 'Vistoria para autorização de utilização' },
  rececao_provisoria: { rotulo: 'Vistoria de receção provisória' },
  rececao_definitiva: { rotulo: 'Vistoria de receção definitiva' },
  seguranca: { rotulo: 'Vistoria de segurança / risco de colapso' },
  conservacao: { rotulo: 'Vistoria de conservação do edificado' }
};

export const RESULTADOS_VISTORIA = {
  aprovada: { rotulo: 'Aprovada', cor: '#16a34a' },
  aprovada_reservas: { rotulo: 'Aprovada com reservas', cor: '#ca8a04' },
  reprovada: { rotulo: 'Reprovada', cor: '#dc2626' }
};

// ---------------------------------------------------------------------
// Proteção Civil (SIMULAÇÃO — tudo é "EXERCÍCIO")
// ---------------------------------------------------------------------
// Nível de gravidade dos avisos à população (convenção de interface).
export const NIVEIS_ALERTA = {
  azul: {
    rotulo: 'Azul', cor: '#1e88e5', cor_texto: '#ffffff', peso: 1,
    descricao: 'Informação à população; sem risco significativo previsto'
  },
  amarelo: {
    rotulo: 'Amarelo', cor: '#f2c200', cor_texto: '#1b2733', peso: 2,
    descricao: 'Risco para determinadas atividades; manter-se informado'
  },
  laranja: {
    rotulo: 'Laranja', cor: '#f57c00', cor_texto: '#ffffff', peso: 3,
    descricao: 'Risco moderado a elevado; seguir as medidas de autoproteção'
  },
  vermelho: {
    rotulo: 'Vermelho', cor: '#d32f2f', cor_texto: '#ffffff', peso: 4,
    descricao: 'Risco extremo; cumprir de imediato as indicações das autoridades'
  }
};

// Tipos de aviso de proteção civil (Decreto-Lei n.º 2/2019, art. 2.º).
export const TIPOS_AVISO = {
  preventivo: { rotulo: 'Aviso preventivo', descricao: 'Informa a população do aumento de um determinado risco numa área' },
  acao: { rotulo: 'Aviso de ação', descricao: 'Pede medidas de autoproteção concretas (evacuar, confinar…) numa área e período definidos' }
};

// Riscos dos folhetos do SMPC do Montijo (simplificados).
export const RISCOS = {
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
  outro: { rotulo: 'Outro' }
};

// Decisões/eventos municipais. "permissao" = flag de utilizador.permissoes exigida.
export const TIPOS_EVENTO_PC = {
  declarar_situacao_alerta: {
    rotulo: 'Declaração de situação de alerta de âmbito municipal', permissao: 'pc_situacao_alerta',
    base_legal: 'Lei n.º 27/2006 (Lei de Bases da Proteção Civil), art. 13.º'
  },
  terminar_situacao_alerta: {
    rotulo: 'Cessação da situação de alerta de âmbito municipal', permissao: 'pc_situacao_alerta',
    base_legal: 'Lei n.º 27/2006, art. 13.º'
  },
  ativar_pmepc: {
    rotulo: 'Ativação do Plano Municipal de Emergência de Proteção Civil (PMEPC)', permissao: 'pc_pmepc',
    base_legal: 'Lei n.º 65/2007, art. 6.º (ouvida a Comissão Municipal de Proteção Civil)'
  },
  desativar_pmepc: {
    rotulo: 'Desativação do Plano Municipal de Emergência de Proteção Civil (PMEPC)', permissao: 'pc_pmepc',
    base_legal: 'Lei n.º 65/2007, art. 6.º'
  },
  convocar_cmpc: {
    rotulo: 'Convocação da Comissão Municipal de Proteção Civil (CMPC)', permissao: 'pc_cmpc',
    base_legal: 'Lei n.º 65/2007, art. 3.º'
  },
  ativar_ccom: {
    rotulo: 'Ativação do Centro de Coordenação Operacional Municipal (CCOM)', permissao: 'pc_ccom',
    base_legal: 'Lei n.º 65/2007, art. 15.º-A'
  },
  desativar_ccom: {
    rotulo: 'Desativação do Centro de Coordenação Operacional Municipal (CCOM)', permissao: 'pc_ccom',
    base_legal: 'Lei n.º 65/2007, art. 15.º-A'
  },
  alterar_epm: {
    rotulo: 'Alteração do Estado de Prontidão Municipal (EPM)', permissao: 'pc_epm_max',
    base_legal: 'Projeto de Regulamento do SMPC do Montijo (2026), art. 10.º'
  },
  ponto_situacao: {
    rotulo: 'Comunicado de ponto de situação', permissao: 'pc_validar',
    base_legal: 'PMEPC do Montijo, Parte III (Modelo 6)'
  }
};

// Estado de Prontidão Municipal (projeto de regulamento do SMPC do Montijo, art. 10.º).
export const NIVEIS_EPM = {
  0: {
    rotulo: 'Normal', cor: '#64748b',
    quando: 'Sem previsão de condições adversas',
    medidas: 'Atividade normal do SMPC e monitorização de rotina.',
    objetivo: 'Normalidade'
  },
  1: {
    rotulo: 'Monitorização reforçada', cor: '#1e88e5',
    quando: 'Previsão de condições potencialmente adversas ou aumento da probabilidade de ocorrência',
    medidas: 'Vigilância técnica reforçada e acompanhamento permanente. Pré-aviso interno aos serviços municipais relevantes. ' +
      'Verificação de contactos e canais. Preparação de informação preventiva. Avaliação preliminar das necessidades logísticas.',
    objetivo: 'Consciência da situação'
  },
  2: {
    rotulo: 'Preparação operacional', cor: '#f2c200',
    quando: 'Risco elevado previsível, ou ocorrência localizada que pode agravar-se',
    medidas: 'Pré-posicionamento de recursos municipais críticos. Equipas essenciais disponíveis. Reunião da CMPC para antecipar medidas. ' +
      'Ativação parcial do gabinete técnico de apoio à decisão (SMPC). Articulação preventiva com os agentes (CCOM). ' +
      'Preparação de locais de apoio à população.',
    objetivo: 'Reduzir o tempo de resposta'
  },
  3: {
    rotulo: 'Resposta municipal reforçada', cor: '#f57c00',
    quando: 'Ocorrência em desenvolvimento com impacto relevante ou elevada probabilidade de expansão',
    medidas: 'Reuniões da CMPC, incluindo a decisão de ativar o PMEPC. CCOM em funcionamento permanente. ' +
      'Reforço do atendimento e da informação pública. Apoio logístico ativo às operações. ' +
      'Recursos geridos em prioridade operacional. Preparação ou abertura de estruturas de acolhimento.',
    objetivo: 'Sustentar a operação'
  },
  4: {
    rotulo: 'Prontidão máxima', cor: '#d32f2f',
    quando: 'Situação grave ou generalizada com impacto significativo',
    medidas: 'Ativação plena (CMPC) e ativação do PMEPC. CCOM em funcionamento contínuo. Mobilização extraordinária de pessoas e meios. ' +
      'Gestão integrada da assistência e da reposição dos serviços essenciais. Apoio direto ao comando das operações.',
    objetivo: 'Continuidade territorial e recuperação inicial'
  }
};

// Estado de Prontidão Especial do SIOPS/ANEPC (entrada externa, só leitura no município).
export const NIVEIS_EPE = {
  normal: { rotulo: 'Prontidão normal', cor: '#64748b', prontidao: null, mobilizacao: null,
    descricao: 'Monitorização e dispositivo de rotina' },
  I: { rotulo: 'EPE nível I', cor: '#1e88e5', prontidao: 'Imediato', mobilizacao: '10 %',
    descricao: 'Grau de prontidão imediato; mobilização de 10 % dos meios' },
  II: { rotulo: 'EPE nível II', cor: '#f2c200', prontidao: 'Até 2 h', mobilizacao: '25 %',
    descricao: 'Prontidão até 2 horas; mobilização de 25 % dos meios' },
  III: { rotulo: 'EPE nível III', cor: '#f57c00', prontidao: 'Até 6 h', mobilizacao: '50 %',
    descricao: 'Prontidão até 6 horas; mobilização de 50 % dos meios' },
  IV: { rotulo: 'EPE nível IV', cor: '#d32f2f', prontidao: 'Até 12 h', mobilizacao: '100 %',
    descricao: 'Prontidão até 12 horas; mobilização de 100 % dos meios' }
};

// Avisos meteorológicos do IPMA (distrito de Setúbal) com os limiares de cada cor.
export const PARAMETROS_METEO = {
  precipitacao: { rotulo: 'Precipitação',
    limiares: { amarelo: '10–20 mm/1 h ou 30–40 mm/6 h', laranja: '21–40 mm/1 h ou 41–60 mm/6 h', vermelho: '> 40 mm/1 h ou > 60 mm/6 h' } },
  vento: { rotulo: 'Vento',
    limiares: { amarelo: 'Rajadas de 70–90 km/h', laranja: 'Rajadas de 91–130 km/h', vermelho: 'Rajadas > 130 km/h' } },
  trovoada: { rotulo: 'Trovoada',
    limiares: { amarelo: 'Localizada; 10–20 mm/1 h; granizo < 2 cm', laranja: 'Severa; 20–40 mm/1 h; granizo ≥ 2 cm', vermelho: 'Extrema; ≥ 40 mm/1 h; granizo grande' } },
  tempo_quente: { rotulo: 'Tempo quente',
    limiares: { amarelo: 'Máximas de 35–39 °C (48 h ou mais)', laranja: 'Máximas de 40–42 °C', vermelho: 'Máximas > 42 °C' } },
  tempo_frio: { rotulo: 'Tempo frio',
    limiares: { amarelo: 'Mínimas de 1 a −2 °C (48 h ou mais)', laranja: 'Mínimas de −3 a −4 °C', vermelho: 'Mínimas < −4 °C' } },
  nevoeiro: { rotulo: 'Nevoeiro',
    limiares: { amarelo: 'Persistente 48 h ou mais', laranja: 'Persistente 72 h ou mais', vermelho: 'Persistente 96 h ou mais' } },
  agitacao_maritima: { rotulo: 'Agitação marítima',
    limiares: { amarelo: 'Ondas de 4–5 m', laranja: 'Ondas de 5–7 m', vermelho: 'Ondas > 7 m' } },
  neve: { rotulo: 'Neve',
    limiares: { amarelo: '1–5 cm (abaixo de 1000 m)', laranja: '6–15 cm', vermelho: '> 15 cm' } }
};

// Perigo de incêndio rural (classes do IPMA).
export const CLASSES_PERIGO_INCENDIO = {
  reduzido: { rotulo: 'Reduzido', cor: '#16a34a' },
  moderado: { rotulo: 'Moderado', cor: '#84cc16' },
  elevado: { rotulo: 'Elevado', cor: '#f2c200' },
  muito_elevado: { rotulo: 'Muito elevado', cor: '#f57c00' },
  maximo: { rotulo: 'Máximo', cor: '#d32f2f' }
};

// Matriz de permissões de Proteção Civil por perfil (spec 05 §1).
//   pc_niveis: níveis de aviso que o perfil pode EMITIR/validar
//   pc_epm_max: nível máximo do Estado de Prontidão Municipal que pode definir
const TODOS_OS_NIVEIS = ['azul', 'amarelo', 'laranja', 'vermelho'];
export const PERMISSOES_PC = {
  presidente: {           // Autoridade municipal (Lei n.º 27/2006, art. 13.º; Lei n.º 65/2007, art. 6.º)
    pc_niveis: TODOS_OS_NIVEIS, pc_validar: true, pc_terminar_alertas: true, pc_situacao_alerta: true,
    pc_pmepc: true, pc_cmpc: true, pc_ccom: true, pc_epm_max: 4
  },
  vereador: {             // competência delegada; convoca a CMPC em substituição
    pc_niveis: TODOS_OS_NIVEIS, pc_validar: true, pc_terminar_alertas: true, pc_situacao_alerta: false,
    pc_pmepc: false, pc_cmpc: true, pc_ccom: false, pc_epm_max: 0
  },
  coordenador_pc: {       // emite em urgência (Decreto-Lei n.º 2/2019, art. 5.º); ativa o CCOM (Lei n.º 65/2007, art. 15.º-A, al. g)
    pc_niveis: TODOS_OS_NIVEIS, pc_validar: true, pc_terminar_alertas: true, pc_situacao_alerta: false,
    pc_pmepc: false, pc_cmpc: false, pc_ccom: true, pc_epm_max: 2
  },
  tecnico_pc: {           // prepara rascunhos para validação
    pc_niveis: [], pc_validar: false, pc_terminar_alertas: false, pc_situacao_alerta: false,
    pc_pmepc: false, pc_cmpc: false, pc_ccom: false, pc_epm_max: 0
  }
};

// Valores das flags PC para quem não pertence à matriz (todas desligadas).
export const PERMISSOES_PC_VAZIAS = PERMISSOES_PC.tecnico_pc;

// ---------------------------------------------------------------------
// Território: as 5 freguesias do concelho do Montijo (descontínuo: Oeste e Este).
// Nas colunas "freguesia" guarda-se o nome oficial longo.
// ---------------------------------------------------------------------
export const FREGUESIAS = [
  { nome: 'União das Freguesias de Montijo e Afonsoeiro', nome_curto: 'Montijo e Afonsoeiro', latitude: 38.7063, longitude: -8.9737, zona: 'Oeste' },
  { nome: 'União das Freguesias de Atalaia e Alto Estanqueiro-Jardia', nome_curto: 'Atalaia e Alto Estanqueiro-Jardia', latitude: 38.7262, longitude: -8.9520, zona: 'Oeste' },
  { nome: 'Sarilhos Grandes', nome_curto: 'Sarilhos Grandes', latitude: 38.6880, longitude: -8.9400, zona: 'Oeste' },
  { nome: 'Canha', nome_curto: 'Canha', latitude: 38.7745, longitude: -8.6290, zona: 'Este' },
  { nome: 'União das Freguesias de Pegões', nome_curto: 'Pegões', latitude: 38.6570, longitude: -8.6550, zona: 'Este' }
];

// Aceita o nome oficial ou o nome curto (sem distinguir maiúsculas) e devolve o
// nome oficial; devolve null se não for uma freguesia do concelho.
export function normalizarFreguesia(valor) {
  const procurado = String(valor ?? '').trim().toLowerCase();
  const f = FREGUESIAS.find((x) => x.nome.toLowerCase() === procurado || x.nome_curto.toLowerCase() === procurado);
  return f ? f.nome : null;
}

// ---------------------------------------------------------------------
// Extensões: os módulos que se podem desligar com a variável CMM_MODULOS (ver config.js →
// MODULOS). O núcleo — registar a ocorrência, encaminhar, atribuir a equipa, atualizar o estado
// e consultar na consola e na app — está sempre ligado. A chave é o nome usado em CMM_MODULOS;
// o código (E1…E6) é a numeração da análise do projeto.
// ---------------------------------------------------------------------
export const EXTENSOES = {
  tempo_real: { codigo: 'E1', rotulo: 'Tempo real', descricao: 'Notificações e atualizações instantâneas (WebSocket)' },
  fotografias: { codigo: 'E2', rotulo: 'Fotografias e GPS', descricao: 'Fotografias nas ocorrências e localização GPS ao chegar ao local' },
  mapa: { codigo: 'E3', rotulo: 'Mapa do concelho', descricao: 'Mapa das ocorrências e «Como chegar»' },
  obras: { codigo: 'E4', rotulo: 'Obras do concelho', descricao: 'Obras e agendamento de vistorias' },
  assiduidade: { codigo: 'E5', rotulo: 'Assiduidade', descricao: 'Equipa e assiduidade, registo de entrada e saída, faltas' },
  protecao_civil: { codigo: 'E6', rotulo: 'Proteção Civil', descricao: 'Sala de Operações, avisos à população e decisões (EXERCÍCIO)' }
};

// ---------------------------------------------------------------------
// Objeto devolvido por GET /api/constantes (nomes em snake_case minúsculo).
// A rota junta-lhe "modulos" (as extensões ligadas neste servidor — ver rotas/constantes.js).
// As senhas de demonstração NÃO são enviadas (ficam só no README).
// ---------------------------------------------------------------------
export function constantesPublicas() {
  return {
    perfis: PERFIS,
    abas_login: ABAS_LOGIN,
    tipos_unidade: TIPOS_UNIDADE,
    estados_ocorrencia: ESTADOS_OCORRENCIA,
    estados_equipa: ESTADOS_EQUIPA,
    prioridades: PRIORIDADES,
    canais: CANAIS,
    tipos_ocorrencia: TIPOS_OCORRENCIA,
    acoes_historico: ACOES_HISTORICO,
    estados_assiduidade: ESTADOS_ASSIDUIDADE,
    situacoes_assiduidade: SITUACOES_DERIVADAS,
    prazo_justificacao_dias_uteis: PRAZO_JUSTIFICACAO_DIAS_UTEIS,
    limites_faltas_injustificadas: LIMITES_FALTAS_INJUSTIFICADAS,
    estados_obra: ESTADOS_OBRA,
    grupos_obra: GRUPOS_OBRA,
    tipos_obra: TIPOS_OBRA,
    tipos_vistoria: TIPOS_VISTORIA,
    resultados_vistoria: RESULTADOS_VISTORIA,
    niveis_alerta: NIVEIS_ALERTA,
    tipos_aviso: TIPOS_AVISO,
    riscos: RISCOS,
    tipos_evento_pc: TIPOS_EVENTO_PC,
    niveis_epm: NIVEIS_EPM,
    niveis_epe: NIVEIS_EPE,
    parametros_meteo: PARAMETROS_METEO,
    classes_perigo_incendio: CLASSES_PERIGO_INCENDIO,
    freguesias: FREGUESIAS,
    tipos_notificacao: TIPOS_NOTIFICACAO,
    extensoes: EXTENSOES
  };
}
