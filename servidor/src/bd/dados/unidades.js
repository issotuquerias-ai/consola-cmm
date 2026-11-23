// =====================================================================
// Dados de demonstração — pessoas fictícias; estrutura e locais reais.
// Unidades orgânicas do Município do Montijo (Regulamento n.º 308/2024:
// 8 Divisões, 20 Unidades Municipais de 3.º grau, 6 Gabinetes e o SMPC)
// e dos SMAS (Regulamento n.º 1018/2024, Regulamento Orgânico dos SMAS).
//   mae     sigla da unidade de que depende (null = unidade de topo)
//   recebe_queixas, ver_obras, gerir_obras, ver_mapa   interruptores 0/1 (significado em schema.sql);
//           ver_mapa = 1 nas unidades que trabalham sobretudo na rua: têm o «Mapa do concelho»
//           (as bases de dados antigas recebem estas marcas pela migração de ligacao.js)
//   cor     cor do cartão no ecrã de login (as subunidades usam a cor da mãe)
//   icone   nome de ícone da PWA (consola-pwa/js/icones.js)
//   ordem   ordem de apresentação (dentro do mesmo nível)
// Formato: spec 05 §2.
// =====================================================================
export const unidades = [
  // -------------------------------------------------------------------
  // Divisões municipais (dirigente intermédio de 2.º grau) e as suas
  // Unidades Municipais de 3.º grau (art. 4.º do Regulamento n.º 308/2024)
  // -------------------------------------------------------------------
  {
    sigla: 'DAO', nome: 'Divisão de Administração Organizacional', tipo: 'divisao', mae: null,
    descricao: 'Expediente e arquivo, atendimento ao munícipe, fiscalização, informática e apoio jurídico e administrativo aos órgãos municipais.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#475569', icone: 'edificio', ordem: 1
  },
  {
    sigla: 'UMFC', nome: 'Unidade Municipal de Fiscalização e Contraordenações', tipo: 'unidade', mae: 'DAO',
    descricao: 'Fiscaliza posturas e regulamentos municipais, obras particulares, ocupação da via pública e ruído; instrui os processos de contraordenação.',
    recebe_queixas: 0, ver_obras: 1, gerir_obras: 1, ver_mapa: 1, cor: '#475569', icone: 'prancheta', ordem: 1
  },
  {
    sigla: 'UMTSI', nome: 'Unidade Municipal de Tecnologias e Sistemas de Informação', tipo: 'unidade', mae: 'DAO',
    descricao: 'Infraestruturas tecnológicas, servidores, redes, segurança informática, aplicações e serviços digitais do município.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#475569', icone: 'info', ordem: 2
  },
  {
    sigla: 'UMA', nome: 'Unidade Municipal de Atendimento', tipo: 'unidade', mae: 'DAO',
    descricao: 'Atendimento de munícipes e utentes (Balcão Único), registo e encaminhamento de expediente e sistema de resposta a reclamações.',
    recebe_queixas: 1, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#475569', icone: 'telefone', ordem: 3
  },

  {
    sigla: 'DGRH', nome: 'Divisão de Gestão de Recursos Humanos', tipo: 'divisao', mae: null,
    descricao: 'Mapa de pessoal, recrutamento e mobilidade, remunerações, assiduidade, avaliação de desempenho, formação e saúde no trabalho.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#4f46e5', icone: 'prancheta', ordem: 2
  },
  {
    sigla: 'UMARH', nome: 'Unidade Municipal Administrativa de Recursos Humanos', tipo: 'unidade', mae: 'DGRH',
    descricao: 'Processos individuais, processamento de remunerações, assiduidade, férias, faltas e licenças dos trabalhadores.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#4f46e5', icone: 'calendario', ordem: 1
  },
  {
    sigla: 'UMRF', nome: 'Unidade Municipal de Recrutamento e Formação', tipo: 'unidade', mae: 'DGRH',
    descricao: 'Procedimentos concursais, mobilidade, acolhimento de novos trabalhadores e plano de formação profissional.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#4f46e5', icone: 'users', ordem: 2
  },

  {
    sigla: 'DGFP', nome: 'Divisão de Gestão Financeira e Patrimonial', tipo: 'divisao', mae: null,
    descricao: 'Planeamento financeiro anual e plurianual (GOP/PPI), orçamento, contabilidade, tesouraria, património e contratação pública.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#0f766e', icone: 'euro', ordem: 3
  },
  {
    sigla: 'UMC', nome: 'Unidade Municipal de Contabilidade', tipo: 'unidade', mae: 'DGFP',
    descricao: 'Execução orçamental, cabimentos e compromissos, pagamentos a fornecedores e prestação de contas.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#0f766e', icone: 'euro', ordem: 1
  },
  {
    sigla: 'UMT', nome: 'Unidade Municipal de Tesouraria', tipo: 'unidade', mae: 'DGFP',
    descricao: 'Recebimento de taxas e licenças, rendas da habitação municipal e mensalidades; pagamentos e controlo de caixa.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#0f766e', icone: 'caixa', ordem: 2
  },
  {
    sigla: 'UMCP', nome: 'Unidade Municipal de Contratação Pública', tipo: 'unidade', mae: 'DGFP',
    descricao: 'Procedimentos de contratação pública (CCP), contratos, cauções e submissão ao visto do Tribunal de Contas.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#0f766e', icone: 'prancheta', ordem: 3
  },

  {
    sigla: 'DE', nome: 'Divisão de Educação', tipo: 'divisao', mae: null,
    descricao: 'Recursos educativos municipais: edifícios escolares, transportes e refeições escolares, ação social escolar e Carta Educativa.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#1d4ed8', icone: 'livro', ordem: 4
  },
  {
    sigla: 'UMEE', nome: 'Unidade Municipal de Gestão de Equipamentos Escolares', tipo: 'unidade', mae: 'DE',
    descricao: 'Conservação e manutenção dos edifícios escolares, equipamentos e materiais das escolas a cargo do município.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#1d4ed8', icone: 'edificio', ordem: 1
  },
  {
    sigla: 'UMGE', nome: 'Unidade Municipal de Gestão Educativa', tipo: 'unidade', mae: 'DE',
    descricao: 'Transportes escolares, refeições escolares, ação social escolar e atividades de animação e apoio à família.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#1d4ed8', icone: 'calendario', ordem: 2
  },

  {
    sigla: 'DCBJD', nome: 'Divisão de Cultura, Biblioteca, Juventude e Desporto', tipo: 'divisao', mae: null,
    descricao: 'Política cultural, museológica e patrimonial, Biblioteca Municipal, juventude e promoção da atividade física e do desporto.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#a21caf', icone: 'calendario', ordem: 5
  },
  {
    sigla: 'UMEDJ', nome: 'Unidade Municipal de Equipamentos Desportivos, Promoção do Desporto e Juventude', tipo: 'unidade', mae: 'DCBJD',
    descricao: 'Gestão das piscinas, pavilhões e campos municipais, apoio ao associativismo desportivo e programas de juventude.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#a21caf', icone: 'users', ordem: 1
  },
  {
    sigla: 'UMEC', nome: 'Unidade Municipal de Equipamentos Culturais e Promoção da Cultura', tipo: 'unidade', mae: 'DCBJD',
    descricao: 'Cinema-Teatro Joaquim d\'Almeida, Galeria Municipal, Casa da Música Jorge Peixinho, museus e programação cultural.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#a21caf', icone: 'livro', ordem: 2
  },

  {
    sigla: 'DDSPS', nome: 'Divisão de Desenvolvimento Social e Promoção da Saúde', tipo: 'divisao', mae: null,
    descricao: 'Estratégia de intervenção social, habitação municipal, apoio a famílias vulneráveis, saúde e envelhecimento ativo.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#db2777', icone: 'users', ordem: 6
  },
  {
    sigla: 'UMH', nome: 'Unidade Municipal de Habitação', tipo: 'unidade', mae: 'DDSPS',
    descricao: 'Gestão e manutenção do parque habitacional municipal, atribuição de fogos, rendas e acompanhamento dos arrendatários.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#db2777', icone: 'casa', ordem: 1
  },
  {
    sigla: 'UMAS', nome: 'Unidade Municipal de Ação Social', tipo: 'unidade', mae: 'DDSPS',
    descricao: 'Atendimento e acompanhamento social, apoio a famílias em risco, pessoas sem-abrigo e Linha de Apoio Social.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#db2777', icone: 'user', ordem: 2
  },
  {
    sigla: 'UMSEA', nome: 'Unidade Municipal de Saúde e Envelhecimento Ativo', tipo: 'unidade', mae: 'DDSPS',
    descricao: 'Investimentos em unidades de saúde, promoção da saúde e programas para a população sénior.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#db2777', icone: 'casa', ordem: 3
  },

  {
    sigla: 'DPTU', nome: 'Divisão de Planeamento do Território e Urbanismo', tipo: 'divisao', mae: null,
    descricao: 'Instrumentos de gestão territorial (PDM), reabilitação urbana, licenciamento urbanístico (RJUE), loteamentos e vistorias.',
    recebe_queixas: 0, ver_obras: 1, gerir_obras: 1, ver_mapa: 1, cor: '#7e22ce', icone: 'mapa-pin', ordem: 7
  },
  {
    sigla: 'UMAU', nome: 'Unidade Municipal de Administração Urbanística', tipo: 'unidade', mae: 'DPTU',
    descricao: 'Licenças e comunicações prévias, loteamentos, utilização de edifícios, vistorias de segurança e de conservação do edificado.',
    recebe_queixas: 0, ver_obras: 1, gerir_obras: 1, ver_mapa: 1, cor: '#7e22ce', icone: 'edificio', ordem: 1
  },
  {
    sigla: 'UMPT-SIG', nome: 'Unidade Municipal de Planeamento do Território e Sistemas de Informação Geográfica', tipo: 'unidade', mae: 'DPTU',
    descricao: 'Planeamento do território, cartografia, toponímia e números de polícia e Sistema de Informação Geográfica municipal.',
    recebe_queixas: 0, ver_obras: 1, gerir_obras: 0, ver_mapa: 1, cor: '#7e22ce', icone: 'mapa-pin', ordem: 2
  },

  {
    sigla: 'DOSUAQV', nome: 'Divisão de Obras, Serviços Urbanos, Ambiente e Qualidade de Vida', tipo: 'divisao', mae: null,
    descricao: 'Obras municipais, limpeza urbana e resíduos, espaços verdes, cemitérios e mercados, oficinas e iluminação pública.',
    recebe_queixas: 0, ver_obras: 1, gerir_obras: 1, ver_mapa: 1, cor: '#15803d', icone: 'obras', ordem: 8
  },
  {
    sigla: 'UMS', nome: 'Unidade Municipal de Ambiente e Sustentabilidade', tipo: 'unidade', mae: 'DOSUAQV',
    descricao: 'Espaços verdes e património arbóreo, rega, cemitérios, mercados e feiras, Parque de Exposições e ambiente.',
    recebe_queixas: 0, ver_obras: 1, gerir_obras: 0, ver_mapa: 1, cor: '#15803d', icone: 'arvore', ordem: 1
  },
  {
    sigla: 'UMGO', nome: 'Unidade Municipal de Gestão Operacional', tipo: 'unidade', mae: 'DOSUAQV',
    descricao: 'Recolha de resíduos e limpeza urbana, oficinas e viaturas, sinalização de trânsito e remoção de veículos abandonados.',
    recebe_queixas: 0, ver_obras: 1, gerir_obras: 0, ver_mapa: 1, cor: '#15803d', icone: 'caixa', ordem: 2
  },
  {
    sigla: 'UMOM', nome: 'Unidade Municipal de Obras Municipais', tipo: 'unidade', mae: 'DOSUAQV',
    descricao: 'Projeto e execução de empreitadas, conservação de edifícios, arruamentos e estradas municipais e iluminação pública.',
    recebe_queixas: 0, ver_obras: 1, gerir_obras: 1, ver_mapa: 1, cor: '#15803d', icone: 'obras', ordem: 3
  },

  // -------------------------------------------------------------------
  // Unidades não integradas em Divisões (art. 5.º)
  // -------------------------------------------------------------------
  {
    sigla: 'GPAV', nome: 'Gabinete da Presidência e Apoio à Vereação', tipo: 'gabinete', mae: null,
    descricao: 'Secretariado e assessoria ao Presidente da Câmara e aos Vereadores com competências delegadas; agenda e audiências.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#1e3a8a', icone: 'user', ordem: 10
  },
  {
    sigla: 'GM', nome: 'Gabinete do Munícipe', tipo: 'gabinete', mae: null,
    descricao: 'Apoio ao munícipe e ao consumidor e gestão do Portal da Queixa: regista, faz a triagem e encaminha as queixas.',
    recebe_queixas: 1, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#0f8b8d', icone: 'caixa', ordem: 11
  },
  {
    sigla: 'GCRP', nome: 'Gabinete de Comunicação e Relações Públicas', tipo: 'gabinete', mae: null,
    descricao: 'Comunicação institucional, sítio e redes sociais do município, imprensa, protocolo e publicações municipais.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#be123c', icone: 'telefone', ordem: 12
  },
  {
    sigla: 'GTIDE', nome: 'Gabinete de Turismo, Inovação e Desenvolvimento Económico', tipo: 'gabinete', mae: null,
    descricao: 'Promoção turística, posto de turismo, apoio ao comércio local e ao empreendedorismo, feiras e parcerias económicas.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#ca8a04', icone: 'info', ordem: 13
  },
  {
    sigla: 'GSV', nome: 'Gabinete de Serviço Veterinário', tipo: 'gabinete', mae: null,
    descricao: 'Bem-estar animal e higiene pública veterinária; gestão do canil e gatil municipal (CROA) e recolha de animais errantes.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 1, cor: '#92400e', icone: 'casa', ordem: 14
  },
  {
    sigla: 'GTF', nome: 'Gabinete Técnico Florestal', tipo: 'gabinete', mae: null,
    descricao: 'Plano Municipal de Defesa da Floresta, gestão de combustível, autorizações de queimas e apoio à defesa contra incêndios rurais.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 1, cor: '#4d7c0f', icone: 'arvore', ordem: 15
  },
  {
    sigla: 'SMPC', nome: 'Serviço Municipal de Proteção Civil', tipo: 'servico', mae: null,
    descricao: 'Prevenção de riscos, Plano Municipal de Emergência, avisos à população e coordenação operacional. Sede: Parque de Exposições do Montijo (Av. Bombeiros Voluntários do Montijo).',
    recebe_queixas: 0, ver_obras: 1, gerir_obras: 0, ver_mapa: 1, cor: '#e8590c', icone: 'escudo', ordem: 16
  },

  // -------------------------------------------------------------------
  // SMAS — Serviços Municipalizados de Água e Saneamento (Reg. n.º 1018/2024)
  // -------------------------------------------------------------------
  {
    sigla: 'SMAS', nome: 'Serviços Municipalizados de Água e Saneamento do Montijo', tipo: 'smas', mae: null,
    descricao: 'Captação e distribuição de água e drenagem de águas residuais do concelho (Edifício dos Serviços Técnicos, Av. dos Pescadores).',
    recebe_queixas: 0, ver_obras: 1, gerir_obras: 0, ver_mapa: 0, cor: '#0e7490', icone: 'gota', ordem: 20
  },
  {
    sigla: 'DTRAS', nome: 'Divisão Técnica de Redes de Águas e de Saneamento', tipo: 'smas_setor', mae: 'SMAS',
    descricao: 'Gestão técnica das redes de água e de saneamento; a chefia da divisão encaminha o trabalho para as equipas de manutenção.',
    recebe_queixas: 0, ver_obras: 1, gerir_obras: 1, ver_mapa: 1, cor: '#0e7490', icone: 'gota', ordem: 1
  },
  {
    sigla: 'SMCRADARU', nome: 'Serviço de Manutenção e Conservação das Redes de Água e de Drenagem de Águas Residuais Urbanas', tipo: 'smas_setor', mae: 'DTRAS',
    descricao: 'Reparação de roturas, desobstrução de coletores, ramais, reposição de calçada, urgências e piquete das redes.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 1, cor: '#0e7490', icone: 'obras', ordem: 2
  },
  {
    sigla: 'SECE', nome: 'Serviço de Estações de Captação e Eletromecânica', tipo: 'smas_setor', mae: 'DTRAS',
    descricao: 'Captações, reservatórios e estações elevatórias: desinfeção, caudais e pressões e telegestão.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 1, cor: '#0e7490', icone: 'alerta-triangulo', ordem: 3
  },
  {
    sigla: 'SCQAAPARU', nome: 'Serviço de Controlo de Qualidade da Água de Abastecimento Público e de Águas Residuais Urbanas', tipo: 'smas_setor', mae: 'DTRAS',
    descricao: 'Programa de controlo da qualidade da água, recolha de amostras e reclamações sobre a qualidade da água.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 1, cor: '#0e7490', icone: 'gota', ordem: 4
  },
  {
    sigla: 'SPORPASGC', nome: 'Serviço de Projetos e Obras de Redes Públicas de Água, Saneamento e Gestão de Cadastro', tipo: 'smas_setor', mae: 'DTRAS',
    descricao: 'Projetos e empreitadas de redes de água e saneamento, pareceres a loteamentos e cadastro das redes.',
    recebe_queixas: 0, ver_obras: 1, gerir_obras: 1, ver_mapa: 1, cor: '#0e7490', icone: 'mapa-pin', ordem: 5
  },
  {
    sigla: 'SGFS', nome: 'Serviço de Gestão de Fossas Séticas', tipo: 'smas_setor', mae: 'DTRAS',
    descricao: 'Pedidos de limpeza de fossas séticas onde não existe rede pública e promoção da ligação à rede.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 1, cor: '#0e7490', icone: 'calendario', ordem: 6
  },
  {
    sigla: 'DCFA', nome: 'Divisão Comercial, Financeira e Aprovisionamentos', tipo: 'smas_setor', mae: 'SMAS',
    descricao: 'Atendimento comercial, contratos, leituras e faturação, contabilidade, aprovisionamentos e tesouraria dos SMAS.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#0e7490', icone: 'euro', ordem: 7
  },
  {
    sigla: 'SGCA', nome: 'Serviço de Gestão Comercial e Atendimento', tipo: 'smas_setor', mae: 'DCFA',
    descricao: 'Atendimento, contratos de fornecimento, leituras, faturação, contadores e metrologia.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#0e7490', icone: 'telefone', ordem: 8
  },
  {
    sigla: 'DARH', nome: 'Divisão Administrativa e de Recursos Humanos', tipo: 'smas_setor', mae: 'SMAS',
    descricao: 'Expediente, apoio jurídico, sistemas de informação, recursos humanos, segurança no trabalho e qualidade dos SMAS.',
    recebe_queixas: 0, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#0e7490', icone: 'prancheta', ordem: 9
  },
  {
    sigla: 'SGQR', nome: 'Serviço de Gestão de Qualidade e Reclamações', tipo: 'smas_setor', mae: 'DARH',
    descricao: 'Sistema de gestão da qualidade (ISO 9001) e registo, triagem e resposta às reclamações dirigidas aos SMAS.',
    recebe_queixas: 1, ver_obras: 0, gerir_obras: 0, ver_mapa: 0, cor: '#0e7490', icone: 'caixa', ordem: 10
  }
];
