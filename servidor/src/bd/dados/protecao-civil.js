// =====================================================================
// Dados de demonstração — pessoas fictícias; estrutura e locais reais.
// Proteção Civil Municipal do Montijo — SIMULAÇÃO: todos os avisos são
// «EXERCÍCIO» e nunca saem para canais reais.
// Bases: Lei n.º 27/2006 (Lei de Bases), Lei n.º 65/2007, Decreto-Lei n.º 2/2019
// (avisos à população), Decreto-Lei n.º 90-A/2022 (SIOPS), PMEPC do Montijo (2022)
// e Projeto de Regulamento do SMPC do Montijo (2026, Estado de Prontidão
// Municipal — ainda não em vigor).
// Contactos FICTÍCIOS («Linha interna NNN (fictícia)»), exceto o 112 (número real de emergência).
// Datas: "dia" relativo ao dia da semente (negativo = passado).
// =====================================================================

// Agentes de proteção civil, estruturas de coordenação e entidades de apoio.
export const contactos = [
  { entidade: 'Número Europeu de Emergência', tipo: 'Emergência', contacto: '112',
    observacoes: 'Número de emergência REAL (o único contacto real desta lista) — usar apenas em emergência. Incêndio, acidente com feridos ou cheiro a gás: ligar 112.' },
  { entidade: 'Sala de operações do SMPC (Parque de Exposições do Montijo)', tipo: 'Serviço municipal', contacto: 'Linha interna 401 (fictícia)',
    observacoes: 'Sede do SMPC: Parque de Exposições do Montijo, Av. Bombeiros Voluntários do Montijo. Disponibilidade permanente do pessoal (Lei n.º 65/2007, art. 22.º).' },
  { entidade: 'Coordenador(a) Municipal de Proteção Civil — contacto de serviço', tipo: 'Serviço municipal', contacto: 'Linha interna 402 (fictícia)',
    observacoes: 'Convoca e coordena o Centro de Coordenação Operacional Municipal (CCOM).' },
  { entidade: 'Corpo de Bombeiros Voluntários do Montijo', tipo: 'Agente de proteção civil', contacto: 'Linha interna 411 (fictícia)',
    observacoes: 'Membro da Comissão Municipal de Proteção Civil (CMPC) e oficial de ligação permanente do CCOM. Área: Território Oeste.' },
  { entidade: 'Corpo de Bombeiros Voluntários de Canha', tipo: 'Agente de proteção civil', contacto: 'Linha interna 412 (fictícia)',
    observacoes: 'Membro da CMPC e do CCOM. Área: Canha e Pegões (Território Este).' },
  { entidade: 'PSP — Esquadra do Montijo', tipo: 'Agente de proteção civil', contacto: 'Linha interna 413 (fictícia)',
    observacoes: 'Força de segurança na cidade. Coordena evacuações e perímetros de segurança.' },
  { entidade: 'GNR — Destacamento Territorial do Montijo', tipo: 'Agente de proteção civil', contacto: 'Linha interna 414 (fictícia)',
    observacoes: 'Força de segurança na zona rural; SEPNA para crimes ambientais e queimadas.' },
  { entidade: 'Autoridade Marítima Nacional — Capitania do Porto de Lisboa', tipo: 'Agente de proteção civil', contacto: 'Linha interna 415 (fictícia)',
    observacoes: 'O Capitão do Porto é o Comandante das Operações de Socorro (COS) no espaço de jurisdição marítima (Cais do Seixalinho, zona ribeirinha).' },
  { entidade: 'Força Aérea — Base Aérea n.º 6 (Montijo)', tipo: 'Agente de proteção civil', contacto: 'Linha interna 416 (fictícia)',
    observacoes: 'Membro da CMPC; Centro de Meios Aéreos do Dispositivo Especial de Combate a Incêndios Rurais (DECIR). Pedidos de apoio em manifesta urgência pelo Presidente.' },
  { entidade: 'INEM', tipo: 'Agente de proteção civil', contacto: 'Através do 112',
    observacoes: 'Emergência médica pré-hospitalar.' },
  { entidade: 'ULS Arco Ribeirinho — Hospital do Montijo e Autoridade de Saúde Local', tipo: 'Agente de proteção civil', contacto: 'Linha interna 417 (fictícia)',
    observacoes: 'Membro da CMPC (dirigente da ULS e Autoridade de Saúde).' },
  { entidade: 'Cruz Vermelha Portuguesa — Delegação Foz do Tejo/Montijo', tipo: 'Entidade de apoio', contacto: 'Linha interna 418 (fictícia)',
    observacoes: 'Coordenador Local de Emergência; apoio sanitário e social.' },
  { entidade: 'ISS, I.P. — Serviço Local de Segurança Social do Montijo', tipo: 'Entidade de apoio', contacto: 'Linha interna 419 (fictícia)',
    observacoes: 'Apoio social a desalojados; Zonas de Concentração e Apoio à População (ZCAP).' },
  { entidade: 'ICNF — Instituto da Conservação da Natureza e das Florestas', tipo: 'Entidade de apoio', contacto: 'Linha interna 420 (fictícia)',
    observacoes: 'Membro da CMPC; sapadores florestais e gestão de fogos rurais.' },
  { entidade: 'Comando Sub-Regional de Emergência e Proteção Civil da Península de Setúbal (ANEPC)', tipo: 'Estrutura de coordenação', contacto: 'Linha interna 421 (fictícia)',
    observacoes: 'Recebe os pedidos de reforço do CCOM e a comunicação da ativação do PMEPC.' },
  { entidade: 'SMAS do Montijo — piquete de avarias', tipo: 'Serviço municipal', contacto: 'Linha interna 430 (fictícia)',
    observacoes: 'Membro da CMPC. Roturas, inundações com origem na rede e abastecimento alternativo.' },
  { entidade: 'Gabinete Técnico Florestal (GTF)', tipo: 'Serviço municipal', contacto: 'Linha interna 431 (fictícia)',
    observacoes: 'Perigo de incêndio rural, queimas e faixas de gestão de combustível.' },
  { entidade: 'DOSUAQV — piquete de serviços urbanos (UMGO/UMS/UMOM)', tipo: 'Serviço municipal', contacto: 'Linha interna 432 (fictícia)',
    observacoes: 'Desobstrução de vias, árvores caídas, sinalização e máquinas.' },
  { entidade: 'Juntas de Freguesia do concelho (5)', tipo: 'Entidade de apoio', contacto: 'Linha interna 440 (fictícia)',
    observacoes: 'Representante na CMPC designado pela Assembleia Municipal; presidentes integram o CCOM.' },
  { entidade: 'E-Redes — avarias na rede elétrica', tipo: 'Entidade de apoio', contacto: 'Linha interna 450 (fictícia)',
    observacoes: 'Distribuição de eletricidade e iluminação pública.' },
  { entidade: 'Setgás — emergência de gás', tipo: 'Entidade de apoio', contacto: 'Linha interna 451 (fictícia)',
    observacoes: 'Gás canalizado (apenas no Território Oeste).' },
  { entidade: 'SIMARSUL — saneamento em alta', tipo: 'Entidade de apoio', contacto: 'Linha interna 452 (fictícia)',
    observacoes: 'ETAR do Seixalinho e do Afonsoeiro.' },
  { entidade: 'Infraestruturas de Portugal / concessionárias (A12, A33, A13)', tipo: 'Entidade de apoio', contacto: 'Linha interna 453 (fictícia)',
    observacoes: 'Estradas nacionais, autoestradas e Linha do Sul (Pegões-Gare).' },
  { entidade: 'Transtejo — Terminal Fluvial do Seixalinho', tipo: 'Entidade de apoio', contacto: 'Linha interna 454 (fictícia)',
    observacoes: 'Ligação fluvial Montijo–Lisboa.' }
];

// Cargos reais e quem pode fazer o quê (servido por GET /api/pc/cargos).
// perfil null = órgão colegial (sem login próprio).
export const cargosPC = [
  {
    perfil: 'presidente', titulo: 'Presidente da Câmara Municipal — Autoridade Municipal de Proteção Civil',
    base_legal: 'Lei n.º 65/2007, art. 6.º; Lei n.º 27/2006 (Lei de Bases), arts. 13.º, 35.º e 41.º',
    competencias: [
      'É a autoridade municipal de proteção civil e o diretor do PMEPC do Montijo',
      'Declara a situação de alerta de âmbito municipal, por despacho (Lei de Bases, art. 13.º)',
      'Ativa e desativa o PMEPC, ouvida sempre que possível a CMPC (Lei n.º 65/2007, art. 6.º)',
      'Convoca e preside à Comissão Municipal de Proteção Civil',
      'Valida as evacuações propostas pelo Comandante das Operações de Socorro',
      'Define o Estado de Prontidão Municipal (níveis 0 a 4) — projeto de regulamento, art. 10.º',
      'Pede apoio às Forças Armadas (em manifesta urgência, diretamente à BA6) e assina comunicados e o relatório final'
    ]
  },
  {
    perfil: 'vereador', titulo: 'Vereador(a) com o pelouro da Proteção Civil',
    base_legal: 'Lei n.º 65/2007, art. 9.º, n.º 3 (dependência do SMPC delegável); projeto de regulamento do SMPC (2026)',
    competencias: [
      'Exerce as competências delegadas pelo Presidente, sem prejuízo da responsabilidade última deste',
      'Valida e emite avisos à população preparados pelo SMPC',
      'Termina avisos quando cessa o risco',
      'Convoca a CMPC em substituição do Presidente',
      'Acompanha a atividade do SMPC (visão municipal)'
    ]
  },
  {
    perfil: 'coordenador_pc', titulo: 'Coordenador(a) Municipal de Proteção Civil',
    base_legal: 'Lei n.º 65/2007, arts. 14.º-A e 15.º-A; Decreto-Lei n.º 2/2019, art. 5.º; Decreto-Lei n.º 90-A/2022, anexo I, art. 6.º',
    competencias: [
      'Dirige o Serviço Municipal de Proteção Civil (alínea a) do art. 15.º-A)',
      'Acompanha em permanência e apoia as operações de proteção e socorro no concelho',
      'Convoca e coordena o Centro de Coordenação Operacional Municipal — CCOM (alínea g)',
      'Emite avisos à população quando a CMPC não está reunida e há urgência (Decreto-Lei n.º 2/2019, art. 5.º)',
      'Comparece no local das ocorrências quando as circunstâncias o aconselhem',
      'Altera o Estado de Prontidão Municipal até ao nível 2, por delegação do Presidente',
      'Articula com o comandante sub-regional da Península de Setúbal'
    ]
  },
  {
    perfil: 'tecnico_pc', titulo: 'Técnico(a) / Operacional do Serviço Municipal de Proteção Civil',
    base_legal: 'Lei n.º 65/2007, arts. 10.º e 22.º; projeto de regulamento do SMPC (2026), art. 38.º',
    competencias: [
      'Prepara avisos à população (rascunhos) para validação pelo(a) Coordenador(a), pelo(a) Vereador(a) ou pelo Presidente',
      'Mantém a cartografia de risco, a base de ocorrências e o inventário de meios',
      'Regista ocorrências de proteção civil e acompanha as operações no terreno',
      'Introduz as informações externas simuladas: avisos do IPMA, perigo de incêndio rural e EPE',
      'Organiza exercícios e ações de sensibilização; dever de disponibilidade permanente'
    ]
  },
  {
    perfil: null, titulo: 'Comissão Municipal de Proteção Civil (CMPC)',
    base_legal: 'Lei n.º 27/2006, art. 41.º; Lei n.º 65/2007, art. 3.º; Decreto-Lei n.º 2/2019, art. 5.º',
    competencias: [
      'Diligencia pela elaboração e revisão do PMEPC',
      'Acompanha as políticas de proteção civil no município',
      'Dá parecer sobre a ativação do PMEPC',
      'Promove exercícios e simulacros',
      'Promove e difunde comunicados e avisos à população',
      'Reúne duas vezes por ano e extraordinariamente quando convocada; em emergência funciona em composição reduzida'
    ],
    composicao: 'Presidente da Câmara (preside); representante das Juntas de Freguesia designado pela Assembleia Municipal; ' +
      'Coordenador Municipal de Proteção Civil; comandos dos Corpos de Bombeiros Voluntários do Montijo e de Canha; ' +
      'GNR — Destacamento Territorial do Montijo; PSP — Esquadra do Montijo; Autoridade de Saúde Local; ICNF; Base Aérea n.º 6; ' +
      'ULS Arco Ribeirinho; Autoridade Marítima Nacional — Capitania do Porto de Lisboa; Coordenador Local de Emergência da CVP; ' +
      'ISS — Serviço Local de Segurança Social do Montijo; SMAS do Montijo; outras entidades convidadas pelo Presidente.'
  },
  {
    perfil: null, titulo: 'Centro de Coordenação Operacional Municipal (CCOM)',
    base_legal: 'Decreto-Lei n.º 90-A/2022, anexo I, art. 6.º; Lei n.º 65/2007, art. 15.º-A, alínea g); projeto de regulamento do SMPC (2026), art. 50.º',
    competencias: [
      'Monitoriza a atividade operacional e articula os agentes de proteção civil',
      'Garante que cada entidade aciona os seus meios',
      'Propõe reforços de meios ao comandante sub-regional',
      'Ativação automática com a declaração da situação de alerta de âmbito municipal, a ativação do PMEPC ou EPE nível IV para o distrito',
      'Oficiais de ligação presentes no CCOM até 2 horas após a ativação'
    ],
    composicao: 'Coordenador Municipal de Proteção Civil (coordena); GNR e PSP do Montijo; Bombeiros Voluntários do Montijo e de Canha; ' +
      'presidentes das 5 Juntas de Freguesia; ULS Arco Ribeirinho; Capitania do Porto de Lisboa; CVP; ISS; Base Aérea n.º 6.'
  }
];

// Modelos de aviso por risco (GET /api/pc/modelos). Medidas: uma por linha.
// Textos baseados nos folhetos do SMPC do Montijo e no Decreto-Lei n.º 2/2019, art. 8.º.
export const modelosAlerta = {
  cheia: {
    tipo_aviso: 'preventivo', nivel_sugerido: 'amarelo',
    titulo: 'Risco de inundação na zona ribeirinha (chuva forte e marés vivas)',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Previsão de precipitação forte coincidente com a preia-mar de marés vivas. ' +
      'Possível inundação de zonas baixas, caves e garagens na zona ribeirinha da cidade, Afonsoeiro, Sarilhos Grandes e Alto Estanqueiro-Jardia. ' +
      'Trânsito condicionado em alguns arruamentos.',
    medidas: 'Não atravesse zonas inundadas: 30 cm de água podem arrastar um veículo.\nRetire as viaturas de caves e zonas baixas.\n' +
      'Limpe caleiras, algerozes e sumidouros junto à sua casa.\nSe a água entrar em casa, desligue a eletricidade e o gás.\nLigue 112 apenas em emergência.'
  },
  meteorologia: {
    tipo_aviso: 'preventivo', nivel_sugerido: 'amarelo',
    titulo: 'Vento forte, chuva e trovoada',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. O IPMA emitiu aviso para o distrito de Setúbal: ' +
      'rajadas até 80 km/h, aguaceiros por vezes fortes e possibilidade de trovoada. Risco de queda de árvores, estruturas soltas e inundações pontuais.',
    medidas: 'Retire objetos soltos de varandas, quintais e estaleiros.\nNão estacione junto a árvores, andaimes ou estruturas provisórias.\n' +
      'Em caso de trovoada, evite locais altos e árvores isoladas.\nAdie deslocações não essenciais se o aviso passar a laranja ou vermelho.\nLigue 112 apenas em emergência.'
  },
  incendio_rural: {
    tipo_aviso: 'acao', nivel_sugerido: 'laranja',
    titulo: 'Incêndio rural — medidas de autoproteção',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Incêndio rural em desenvolvimento na área indicada. ' +
      'Siga as indicações da GNR e dos Bombeiros. Ponto de encontro: Casa do Povo de Canha.',
    medidas: 'Mantenha portas e janelas fechadas e retire materiais inflamáveis à volta da casa.\nSe tiver de sair, feche o gás e a eletricidade e leve os documentos.\n' +
      'Não circule em estradas afetadas pelo fumo.\nDirija-se ao ponto de encontro indicado pelas autoridades.\nNão faça queimas nem utilize máquinas que provoquem faíscas.'
  },
  incendio_urbano: {
    tipo_aviso: 'acao', nivel_sugerido: 'laranja',
    titulo: 'Incêndio urbano — afaste-se da zona',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Incêndio em edifício na área indicada, com fumo intenso. ' +
      'Os Bombeiros e a PSP estão no local; a circulação está cortada.',
    medidas: 'Afaste-se da zona e não interfira com as operações de socorro.\nSe o fumo chegar à sua casa, feche portas e janelas e desligue a ventilação.\n' +
      'Num edifício em chamas, saia pelas escadas, nunca pelo elevador.\nSiga as indicações da PSP e dos Bombeiros.'
  },
  onda_calor: {
    tipo_aviso: 'preventivo', nivel_sugerido: 'amarelo',
    titulo: 'Tempo quente — proteja-se do calor',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Previsão de temperaturas máximas iguais ou superiores a 35 °C durante pelo menos 48 horas. ' +
      'Risco acrescido para crianças, idosos e doentes crónicos.',
    medidas: 'Beba água regularmente, mesmo sem sede.\nEvite a exposição ao sol entre as 11:00 e as 17:00.\n' +
      'Procure locais frescos: Biblioteca Municipal, equipamentos municipais e espaços comerciais.\nEsteja atento a familiares e vizinhos idosos ou isolados.\n' +
      'Golpe de calor (febre alta, confusão, pele quente e seca): ligue 112.'
  },
  vaga_frio: {
    tipo_aviso: 'preventivo', nivel_sugerido: 'amarelo',
    titulo: 'Tempo frio — proteja-se do frio',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Previsão de temperaturas mínimas entre 1 °C e −2 °C durante pelo menos 48 horas, ' +
      'com formação de geada sobretudo em Canha e Pegões.',
    medidas: 'Vista várias camadas de roupa e proteja a cabeça, as mãos e os pés.\nAreje a casa quando usar braseiras, lareiras ou aquecedores a gás (risco de intoxicação).\n' +
      'Cuidado com o gelo na estrada de manhã cedo.\nPessoas em situação de sem-abrigo: contacte a Linha de Apoio Social do município.'
  },
  sismo: {
    tipo_aviso: 'acao', nivel_sugerido: 'vermelho',
    titulo: 'Sismo sentido no concelho — medidas imediatas',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Foi sentido um sismo forte na Área Metropolitana de Lisboa. ' +
      'Podem ocorrer réplicas. Zona de concentração e apoio à população: Parque de Exposições do Montijo (Pavilhões 1 e 2).',
    medidas: 'Durante o sismo: BAIXAR, PROTEGER, AGUARDAR.\nDepois: verifique se há fugas de gás, água ou eletricidade.\nNão utilize elevadores e afaste-se de edifícios danificados.\n' +
      'Dirija-se a espaços abertos e aguarde instruções.\nUse o telefone só em emergência para não congestionar as redes.'
  },
  tsunami: {
    tipo_aviso: 'acao', nivel_sugerido: 'vermelho',
    titulo: 'Risco de tsunami no estuário do Tejo — afaste-se da zona ribeirinha',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Na sequência de um sismo forte existe risco de tsunami no estuário do Tejo. ' +
      'Afaste-se de imediato da zona ribeirinha e dirija-se a terreno alto ou para o interior.',
    medidas: 'Afaste-se da margem e da zona ribeirinha imediatamente, a pé se possível.\nDirija-se a zonas altas: colinas do Montijo, Atalaia, zonas altas do Afonsoeiro.\n' +
      'Não vá à margem ver o mar: podem ocorrer várias ondas durante horas.\nSó regresse quando as autoridades autorizarem.'
  },
  materias_perigosas: {
    tipo_aviso: 'acao', nivel_sugerido: 'laranja',
    titulo: 'Acidente com matérias perigosas — confinamento',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Acidente com veículo de transporte de matérias perigosas na área indicada, ' +
      'com libertação de gases. A população próxima deve confinar-se.',
    medidas: 'Afaste-se no sentido contrário ao vento.\nSe estiver em casa, feche portas e janelas e desligue a ventilação e o ar condicionado.\n' +
      'Cubra o nariz e a boca com um pano húmido.\nNão toque em derrames nem em embalagens.\nSiga as instruções da PSP, da GNR e dos Bombeiros.'
  },
  acidente_rodoviario: {
    tipo_aviso: 'preventivo', nivel_sugerido: 'amarelo',
    titulo: 'Acidente rodoviário grave — evite a zona',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Acidente rodoviário grave com vários veículos na via indicada (A12/A33/A13). ' +
      'Trânsito cortado nos dois sentidos; utilize itinerários alternativos.',
    medidas: 'Evite a zona e utilize itinerários alternativos.\nSe estiver retido na fila, mantenha-se no veículo e não ocupe a berma.\n' +
      'Deixe livre o corredor de emergência.\nSiga as indicações da GNR.'
  },
  acidente_ferroviario: {
    tipo_aviso: 'acao', nivel_sugerido: 'laranja',
    titulo: 'Acidente ferroviário — perímetro de segurança',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Acidente ferroviário na Linha do Sul junto a Pegões-Gare. ' +
      'Foi estabelecido um perímetro de segurança; circulação rodoviária condicionada na envolvente.',
    medidas: 'Não se aproxime da linha nem do local do acidente.\nRespeite o perímetro de segurança definido pela GNR.\n' +
      'Familiares de passageiros: aguardem a informação oficial no ponto de apoio indicado.\nLigue 112 apenas em emergência.'
  },
  colapso_estrutura: {
    tipo_aviso: 'acao', nivel_sugerido: 'laranja',
    titulo: 'Risco de colapso de edifício — zona interdita',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Edifício com risco de colapso na morada indicada. ' +
      'Foi definido um perímetro de segurança e os prédios contíguos podem ser evacuados preventivamente.',
    medidas: 'Não entre na zona delimitada nem circule no passeio junto ao edifício.\nSe for morador de um prédio contíguo, prepare documentos e medicação.\n' +
      'Siga as indicações da PSP e dos técnicos municipais.\nInformação a desalojados: Unidade Municipal de Ação Social.'
  },
  falha_infraestrutura: {
    tipo_aviso: 'preventivo', nivel_sugerido: 'laranja',
    titulo: 'Ponte ou viaduto interdito à circulação',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Por razões de segurança, a estrutura indicada (ponte ou viaduto) está interdita à circulação ' +
      'até à conclusão da inspeção técnica.',
    medidas: 'Utilize os percursos alternativos sinalizados.\nNão ultrapasse as barreiras de interdição.\nConsulte as atualizações no sítio do município.'
  },
  evento_multidao: {
    tipo_aviso: 'preventivo', nivel_sugerido: 'azul',
    titulo: 'Evento com grande concentração de pessoas',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Realiza-se um evento com grande afluência de público na zona indicada. ' +
      'Trânsito condicionado e reforço de meios de segurança e socorro (Plano de Coordenação de Evento).',
    medidas: 'Combine um ponto de encontro com a família e identifique as saídas.\nUtilize transportes públicos sempre que possível.\n' +
      'Mantenha as crianças identificadas com o contacto dos pais.\nSiga as indicações das forças de segurança e da organização.'
  },
  outro: {
    tipo_aviso: 'preventivo', nivel_sugerido: 'azul',
    titulo: 'Informação da Proteção Civil Municipal',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Informação à população sobre a situação indicada.',
    medidas: 'Mantenha-se informado pelos canais oficiais do município.\nSiga as indicações das autoridades.\nLigue 112 apenas em emergência.'
  }
};

const OESTE = [
  'União das Freguesias de Montijo e Afonsoeiro',
  'União das Freguesias de Atalaia e Alto Estanqueiro-Jardia',
  'Sarilhos Grandes'
];
const ESTE = ['Canha', 'União das Freguesias de Pegões'];

// Avisos à população. Sem "terminado_dia" = ATIVO; "rascunho: true" = preparado por um técnico, por validar.
export const alertas = [
  // --- Terminados no último mês ------------------------------------------
  {
    tipo_aviso: 'preventivo', nivel: 'amarelo', tipo_risco: 'onda_calor',
    titulo: 'Tempo quente no Território Este',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Aviso amarelo do IPMA para tempo quente: máximas de 36 °C a 38 °C ' +
      'em Canha e Pegões até domingo. Risco acrescido para trabalhadores agrícolas, idosos e crianças.',
    medidas: modelosAlerta.onda_calor.medidas,
    freguesias: ESTE, criado_por: '9003', emitido_por: '9002', dia: -27, hora: '09:10', validade_horas: 60,
    terminado_dia: -25, terminado_hora: '19:00', terminado_por: '9002'
  },
  {
    tipo_aviso: 'acao', nivel: 'laranja', tipo_risco: 'incendio_rural',
    titulo: 'Incêndio rural em Foros da Boa Vista (Canha)',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Incêndio rural em mato e eucaliptal junto a Foros da Boa Vista. ' +
      'Moradores das casas isoladas da Estrada de Foros da Boa Vista: mantenham-se em casa com janelas fechadas ou dirijam-se à Casa do Povo de Canha se a GNR o indicar.',
    medidas: modelosAlerta.incendio_rural.medidas,
    freguesias: ['Canha'], emitido_por: '9002', dia: -22, hora: '15:25', validade_horas: 12,
    terminado_dia: -21, terminado_hora: '08:30', terminado_por: '9002'
  },
  {
    tipo_aviso: 'preventivo', nivel: 'azul', tipo_risco: 'evento_multidao',
    titulo: 'Corrida das Nascentes — trânsito condicionado',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Domingo, das 08:30 às 12:30, realiza-se a Corrida das Nascentes com cerca de 1500 participantes. ' +
      'Trânsito cortado na Avenida dos Pescadores, na Avenida Luís de Camões e na envolvente do Jardim das Nascentes.',
    medidas: modelosAlerta.evento_multidao.medidas,
    freguesias: ['União das Freguesias de Montijo e Afonsoeiro'], criado_por: '9005', emitido_por: '9001', dia: -16, hora: '10:00', validade_horas: 72,
    terminado_dia: -13, terminado_hora: '13:00', terminado_por: '9001'
  },
  {
    tipo_aviso: 'preventivo', nivel: 'amarelo', tipo_risco: 'meteorologia',
    titulo: 'Aguaceiros fortes e trovoada',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Aviso amarelo do IPMA para precipitação e trovoada no distrito de Setúbal: ' +
      'aguaceiros por vezes fortes, granizo e rajadas até 70 km/h. Possível acumulação de água em zonas baixas da cidade.',
    medidas: modelosAlerta.meteorologia.medidas,
    freguesias: ['Todo o concelho'], criado_por: '9003', emitido_por: '9002', dia: -7, hora: '15:45', validade_horas: 30,
    terminado_dia: -6, terminado_hora: '09:40', terminado_por: '9002'
  },

  // --- ATIVO: aviso amarelo de meteorologia adversa (Território Oeste) ---
  {
    tipo_aviso: 'preventivo', nivel: 'amarelo', tipo_risco: 'meteorologia',
    titulo: 'Chuva forte e vento — Território Oeste',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. O IPMA emitiu aviso amarelo de precipitação e de vento para o distrito de Setúbal ' +
      'até amanhã ao fim do dia: aguaceiros por vezes fortes (até 20 mm numa hora) e rajadas até 75 km/h, coincidentes com a preia-mar ao fim da tarde. ' +
      'Possíveis inundações em zonas baixas, caves e garagens da zona ribeirinha e queda de ramos e estruturas soltas. Próxima atualização: amanhã às 09:00.',
    medidas: 'Retire objetos soltos de varandas, quintais e estaleiros.\nNão estacione junto a árvores, andaimes ou na zona ribeirinha durante a preia-mar.\n' +
      'Não atravesse zonas inundadas.\nLimpe caleiras e sumidouros junto à sua casa.\nLigue 112 apenas em emergência.',
    freguesias: OESTE, criado_por: '9003', emitido_por: '9002', dia: 0, hora: '07:15', validade_horas: 36
  },

  // --- RASCUNHO preparado pela técnica 9003, à espera de validação --------
  {
    rascunho: true, tipo_aviso: 'preventivo', nivel: 'amarelo', tipo_risco: 'cheia',
    titulo: 'Marés vivas e chuva forte — zona ribeirinha',
    mensagem: 'EXERCÍCIO — Proteção Civil do Montijo. Previsão de marés vivas (preia-mar de 4,1 m às 18:40) coincidentes com aguaceiros fortes. ' +
      'Possível galgamento no Cais das Faluas e no Cais dos Pescadores e inundação de caves na zona ribeirinha da cidade e em Sarilhos Grandes.',
    medidas: modelosAlerta.cheia.medidas,
    freguesias: ['União das Freguesias de Montijo e Afonsoeiro', 'Sarilhos Grandes'], criado_por: '9003', dia: 0, hora: '08:05'
  }
];

// Decisões e eventos municipais (estado atual: sem situação de alerta, PMEPC
// inativo, CCOM desativado, EPM 1 — monitorização reforçada).
export const eventos = [
  { tipo: 'convocar_cmpc', por: '9000', dia: -28, hora: '10:00',
    mensagem: 'EXERCÍCIO — Reunião ordinária de outono da CMPC (Paços do Concelho): balanço do Dispositivo Especial de Combate a Incêndios Rurais (DECIR) 2026 e preparação para o outono-inverno 2026-2027.' },
  { tipo: 'ativar_ccom', por: '9002', dia: -22, hora: '15:40',
    mensagem: 'EXERCÍCIO — Incêndio rural em Foros da Boa Vista (Canha): ativação do CCOM com os Bombeiros de Canha e do Montijo, GNR, GTF e Junta de Freguesia de Canha.' },
  { tipo: 'ponto_situacao', por: '9002', dia: -22, hora: '19:00',
    mensagem: 'EXERCÍCIO — Às 14:50 deflagrou um incêndio rural em Foros da Boa Vista (Canha). Área ardida provisória: 18 ha de mato e eucaliptal. Sem feridos nem casas afetadas. ' +
      'No local: Bombeiros de Canha e do Montijo, GNR, sapadores florestais e SMPC. Próximo comunicado: 23:00.' },
  { tipo: 'desativar_ccom', por: '9002', dia: -21, hora: '09:15',
    mensagem: 'EXERCÍCIO — Incêndio dado como dominado à 01:20 e em vigilância ativa pelos Bombeiros de Canha. CCOM desativado.' },
  { tipo: 'alterar_epm', valor: '1', por: '9002', dia: -7, hora: '16:00',
    mensagem: 'EXERCÍCIO — Monitorização reforçada: aviso amarelo do IPMA de precipitação e trovoada para o distrito de Setúbal.' },
  { tipo: 'alterar_epm', valor: '0', por: '9002', dia: -6, hora: '10:00',
    mensagem: 'EXERCÍCIO — Fim dos avisos meteorológicos; regresso ao estado normal.' },
  { tipo: 'alterar_epm', valor: '1', por: '9002', dia: 0, hora: '07:20',
    mensagem: 'EXERCÍCIO — Monitorização reforçada: avisos amarelos do IPMA de precipitação e vento. Pré-aviso aos piquetes da DOSUAQV e dos SMAS.' }
];

// Avisos meteorológicos do IPMA SIMULADOS (introduzidos à mão; distrito de Setúbal).
export const avisosMeteo = [
  { parametro: 'trovoada', nivel: 'amarelo', inicio_dia: -7, inicio_hora: '12:00', duracao_horas: 30, por: '9003',
    descricao: 'SIMULADO — Aguaceiros por vezes fortes acompanhados de trovoada e granizo (terminado).' },
  { parametro: 'precipitacao', nivel: 'amarelo', inicio_dia: 0, inicio_hora: '06:00', duracao_horas: 36, por: '9003',
    descricao: 'SIMULADO — Aguaceiros por vezes fortes, até 20 mm/1 h, em especial no litoral e no estuário do Tejo.' },
  { parametro: 'vento', nivel: 'amarelo', inicio_dia: 0, inicio_hora: '12:00', duracao_horas: 24, por: '9003',
    descricao: 'SIMULADO — Vento de sudoeste com rajadas até 75 km/h.' }
];

// Indicadores simulados (entradas externas: IPMA e ANEPC) e Estado de Prontidão Municipal.
export const perigoIncendio = 'reduzido';
export const epm = 1;
export const epe = 'normal';
