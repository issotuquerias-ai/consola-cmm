// =====================================================================
// Dados de demonstração — pessoas fictícias; estrutura e locais reais.
// Cenários de ocorrências dos últimos 30 dias. A semente NÃO os insere
// diretamente: REPRODUZ cada passo com o mesmo motor da API
// (servicos/ocorrencias.js), por isso cada passo tem de ser uma ação válida
// de quem a faz (spec 02 §4). Moradas em ruas reais, SEM número de porta; munícipes e contactos fictícios.
//   dia / hora   momento da criação (dia relativo ao dia da semente)
//   criada_por   quem regista: GM/UMA/SGQR → queixa «registada» na triagem;
//                chefe de outra unidade → «interna»; SMPC → «protecao_civil»
//   origem       unidade de origem esperada (a semente confirma)
//   destino      (opcional) unidade para onde a ocorrência nasce encaminhada
//   min          minutos depois da criação em que o passo acontece
//   por          número mecanográfico de quem faz o passo
//   para         sigla da unidade de destino (encaminhar)
//   pessoas      números da equipa (enviar_equipa); pessoa (remover_membro)
//   previsao     dias relativos ao dia da semente (informar_estado)
//   resposta     resposta ao munícipe (encerrar; obrigatória nas queixas)
// Vistorias: { tipo: 'vistoria', obra, tipo_vistoria, data_agendada_dia,
//   data_agendada_hora, origem, criada_por, pessoas, instrucoes, passos }.
// Estado final de cada cenário: ver o comentário «→» no início de cada um.
// =====================================================================
const MONTIJO = 'União das Freguesias de Montijo e Afonsoeiro';
const ATALAIA = 'União das Freguesias de Atalaia e Alto Estanqueiro-Jardia';
const SARILHOS = 'Sarilhos Grandes';
const CANHA = 'Canha';
const PEGOES = 'União das Freguesias de Pegões';

export const ocorrencias = [
  // ===================================================================
  // HISTÓRIAS PRINCIPAIS DA DEMONSTRAÇÃO
  // ===================================================================

  // 1. → em_espera (DTRAS) com previsão: o exemplo do «vai demorar»
  {
    tipo: 'queixa', categoria: 'Coletor de esgoto partido / abatimento',
    assunto: 'Esgoto a sair pela tampa e passeio a abater',
    descricao: 'Bom dia. Desde sábado que sai água suja e um cheiro horrível da tampa de esgoto em frente ao meu prédio. ' +
      'Hoje reparei que o passeio ao lado está a afundar e já tem uma racha grande. Passam ali muitas crianças a caminho da escola. ' +
      'Peço que venham ver com urgência.',
    morada: 'Rua Almirante Cândido dos Reis', freguesia: MONTIJO, latitude: 38.7059, longitude: -8.9733,
    prioridade: 'alta', canal: 'portal_queixa', municipe_nome: 'Maria Antunes (fictícia)', municipe_contacto: 'Tlm. 9xx xxx 101 (fictício)',
    origem: 'GM', criada_por: '1101', dia: -3, hora: '09:12',
    passos: [
      { min: 18, acao: 'encaminhar', por: '1101', para: 'DTRAS', mensagem: 'Rede de drenagem de águas residuais: competência dos SMAS.' },
      { min: 45, acao: 'enviar_equipa', por: '5001', pessoas: ['5004', '5014'],
        instrucoes: 'Avaliar o coletor com a câmara de inspeção, desobstruir e sinalizar o abatimento.' },
      { min: 60, acao: 'progresso', por: '5014', estado: 'a_caminho' },
      { min: 64, acao: 'progresso', por: '5004', estado: 'a_caminho' },
      { min: 85, acao: 'progresso', por: '5014', estado: 'no_local', mensagem: 'Caixa de visita a transbordar; passeio com abatimento de cerca de 1 m².' },
      { min: 88, acao: 'progresso', por: '5004', estado: 'no_local' },
      { min: 170, acao: 'nota', por: '5004',
        mensagem: 'Inspeção vídeo: coletor de grés DN300 fraturado em cerca de 6 m, com raízes. Desobstrução provisória feita; o escoamento foi restabelecido.' },
      { min: 240, acao: 'informar_estado', por: '5001', estado: 'em_espera', previsao: 4,
        mensagem: 'A reparação definitiva exige abertura de vala, substituição de 6 m de coletor e corte parcial da rua. ' +
          'Aguarda material (tubo PVC DN315) e o condicionamento de trânsito. Zona vedada e sinalizada.' },
      { min: 250, acao: 'remover_membro', por: '5001', pessoa: '5014' },
      { min: 251, acao: 'remover_membro', por: '5001', pessoa: '5004' },
      { min: 1500, acao: 'nota', por: '1101', mensagem: 'A munícipe voltou a contactar o Gabinete; foi informada da previsão de reparação.' }
    ]
  },

  // 2. → em_curso (DTRAS): rotura com a equipa no local (canalizadora + cabouqueiro + condutor)
  {
    tipo: 'queixa', categoria: 'Rotura de conduta / fuga de água na via pública',
    assunto: 'Água a jorrar do pavimento — rua alagada',
    descricao: 'Está a sair muita água do meio da estrada junto à paragem do autocarro. A rua já está alagada até ao passeio e a água ' +
      'começa a entrar nas garagens. Em casa já não temos pressão nenhuma nas torneiras.',
    morada: 'Rua Gago Coutinho', freguesia: MONTIJO, latitude: 38.7116, longitude: -8.9725,
    prioridade: 'urgente', canal: 'telefone', municipe_nome: 'Joaquim Paiva (fictício)', municipe_contacto: 'Tlm. 9xx xxx 118 (fictício)',
    origem: 'SGQR', criada_por: '5020', dia: 0, hora: '07:55',
    passos: [
      { min: 4, acao: 'encaminhar', por: '5020', para: 'DTRAS', mensagem: 'Rotura com inundação de garagens: emergência (deslocação até 4 horas).' },
      { min: 10, acao: 'enviar_equipa', por: '5001', pessoas: ['5011', '5012', '5013'],
        instrucoes: 'Fechar as válvulas de seccionamento do troço, abrir vala e reparar. Avisar os moradores da interrupção.' },
      { min: 14, acao: 'progresso', por: '5011', estado: 'a_caminho' },
      { min: 15, acao: 'progresso', por: '5012', estado: 'a_caminho' },
      { min: 18, acao: 'progresso', por: '5013', estado: 'a_caminho' },
      { min: 30, acao: 'progresso', por: '5011', estado: 'no_local', mensagem: 'Rotura numa conduta de fibrocimento DN150. Válvulas fechadas.' },
      { min: 31, acao: 'progresso', por: '5012', estado: 'no_local' },
      { min: 40, acao: 'progresso', por: '5013', estado: 'no_local', mensagem: 'Retroescavadora no local.' },
      { min: 45, acao: 'informar_estado', por: '5001', estado: 'em_curso', previsao: 0,
        mensagem: 'Interrupção não programada do abastecimento em 3 ruas (cerca de 40 alojamentos). Reposição prevista até às 13:00; aviso publicado no sítio dos SMAS.' },
      { min: 55, acao: 'nota', por: '5011', mensagem: 'Vala aberta; vão ser substituídos 2 m de conduta.' }
    ]
  },

  // 3. → atribuida (UMAU): prédio a ruir; os 2 engenheiros ainda «Por iniciar» (a demo continua no telemóvel)
  {
    tipo: 'queixa', categoria: 'Edifício ou muro em risco de colapso',
    assunto: 'Prédio devoluto com fachada a abrir e telhas a cair',
    descricao: 'Ligo por causa do prédio abandonado ao lado da minha casa. Com a chuva desta noite caíram telhas e bocados de reboco ' +
      'para o passeio e a fachada tem uma racha enorme desde o telhado até à porta. Tenho medo que caia em cima de alguém; passam ali ' +
      'muitas crianças a caminho da escola.',
    morada: 'Rua da Aldeia Velha', freguesia: MONTIJO, latitude: 38.7106, longitude: -8.9719,
    prioridade: 'urgente', canal: 'telefone', municipe_nome: 'Carlos Marques (fictício)', municipe_contacto: 'Tlm. 9xx xxx 303 (fictício)',
    origem: 'GM', criada_por: '1104', dia: 0, hora: '08:40',
    passos: [
      { min: 6, acao: 'encaminhar', por: '1104', para: 'UMAU', mensagem: 'Situação urgente: pedido de vistoria de segurança ao edifício.' },
      { min: 15, acao: 'enviar_equipa', por: '7010', pessoas: ['7011', '7012'],
        instrucoes: 'Vistoria de segurança imediata. Avaliar a estabilidade da fachada e a necessidade de perímetro de segurança e de ' +
          'evacuação dos prédios contíguos. Contactar a PSP se for preciso cortar o passeio.' },
      { min: 18, acao: 'nota', por: '7010', mensagem: 'O Coordenador Municipal de Proteção Civil foi informado por telefone; o SMPC acompanha a situação.' }
    ]
  },

  // 4. → resolvida (UMOM): buraco «dos SMAS» reencaminhado para as Obras Municipais
  {
    tipo: 'queixa', categoria: 'Buraco ou pavimento degradado na via',
    assunto: 'Buraco na estrada onde os SMAS fizeram obras',
    descricao: 'Há umas semanas os SMAS abriram a estrada para arranjar um cano e desde aí ficou um buraco fundo junto à berma. ' +
      'Ontem à noite um carro rebentou um pneu. Com a chuva nem se vê. Peço que reparem antes que haja um acidente.',
    morada: 'Avenida de Olivença', freguesia: MONTIJO, latitude: 38.7117, longitude: -8.966,
    prioridade: 'alta', canal: 'portal_queixa', municipe_nome: 'Sandra Pires (fictícia)', municipe_contacto: 'sandra.pires@exemplo.example',
    origem: 'GM', criada_por: '1102', dia: -6, hora: '10:20',
    passos: [
      { min: 25, acao: 'encaminhar', por: '1102', para: 'DTRAS', mensagem: 'Possível falta de reposição do pavimento após intervenção dos SMAS.' },
      { min: 140, acao: 'enviar_equipa', por: '5001', pessoas: ['5016'], instrucoes: 'Verificar a reposição do pavimento da vala do ramal.' },
      { min: 1400, acao: 'progresso', por: '5016', estado: 'a_caminho' },
      { min: 1430, acao: 'progresso', por: '5016', estado: 'no_local',
        mensagem: 'A vala do ramal reposta em agosto está em bom estado. O buraco fica a 3 m, no pavimento betuminoso degradado, sem ligação à rede.' },
      { min: 1500, acao: 'encaminhar', por: '5001', para: 'UMOM',
        mensagem: 'Não resulta da intervenção dos SMAS: é degradação do pavimento da via municipal. Reencaminhado para as Obras Municipais.' },
      { min: 1560, acao: 'enviar_equipa', por: '8030', pessoas: ['8034', '8036'],
        instrucoes: 'Reparação com betuminoso a frio e sinalização até à repavimentação.' },
      { min: 2900, acao: 'progresso', por: '8036', estado: 'a_caminho' },
      { min: 2905, acao: 'progresso', por: '8034', estado: 'a_caminho' },
      { min: 2930, acao: 'progresso', por: '8036', estado: 'no_local' },
      { min: 2932, acao: 'progresso', por: '8034', estado: 'no_local' },
      { min: 3050, acao: 'progresso', por: '8034', estado: 'concluido', mensagem: 'Buraco preenchido com betuminoso a frio e compactado (cerca de 1,5 m²).' },
      { min: 3055, acao: 'progresso', por: '8036', estado: 'concluido' }
    ]
  },

  // 5. → encerrada (UMOM): iluminação pública reparada, com resposta ao munícipe
  {
    tipo: 'queixa', categoria: 'Iluminação pública avariada',
    assunto: 'Candeeiros apagados na Rua Bulhão Pato',
    descricao: 'Há mais de uma semana que estão apagados três candeeiros seguidos, do meio da rua até à esquina. À noite a rua fica às ' +
      'escuras e as pessoas mais velhas têm medo de passar.',
    morada: 'Rua Bulhão Pato', freguesia: MONTIJO, latitude: 38.7051, longitude: -8.9719,
    prioridade: 'normal', canal: 'presencial', municipe_nome: 'José Pinto (fictício)', municipe_contacto: 'Tlm. 9xx xxx 202 (fictício)',
    origem: 'UMA', criada_por: '1121', dia: -12, hora: '10:05',
    passos: [
      { min: 12, acao: 'encaminhar', por: '1121', para: 'UMOM' },
      { min: 95, acao: 'enviar_equipa', por: '8030', pessoas: ['8032'],
        instrucoes: 'Verificar as luminárias e o armário de distribuição; se for avaria da rede, comunicar à E-Redes.' },
      { min: 1450, acao: 'progresso', por: '8032', estado: 'a_caminho' },
      { min: 1480, acao: 'progresso', por: '8032', estado: 'no_local' },
      { min: 1560, acao: 'progresso', por: '8032', estado: 'concluido', mensagem: 'Substituídas 3 lâmpadas LED e um fusível do armário de distribuição. Iluminação reposta.' },
      { min: 1640, acao: 'encerrar', por: '8030',
        resposta: 'Exmo. Senhor, agradecemos a sua participação. Informamos que a avaria na iluminação pública da Rua Bulhão Pato foi reparada ' +
          'pela Unidade Municipal de Obras Municipais: foram substituídas três lâmpadas e um fusível do armário de distribuição. ' +
          'Caso a situação se repita, pode contactar-nos indicando o número do processo. Com os melhores cumprimentos.' }
    ]
  },

  // 6. → em_curso (UMS): árvore em risco de queda, urgente, equipa no local
  {
    tipo: 'queixa', categoria: 'Árvore em risco de queda ou ramo partido',
    assunto: 'Ramo grande partido pendurado sobre o passeio',
    descricao: 'Com o vento desta noite partiu-se um ramo enorme do plátano em frente à entrada do Parque Municipal e ficou pendurado ' +
      'por cima do passeio e da passadeira. Está a abanar e pode cair a qualquer momento em cima de quem passa.',
    morada: 'Avenida Luís de Camões (entrada do Parque Municipal)', freguesia: MONTIJO, latitude: 38.7099, longitude: -8.9781,
    prioridade: 'urgente', canal: 'telefone', municipe_nome: 'Teresa Gomes (fictícia)', municipe_contacto: 'Tlm. 9xx xxx 707 (fictício)',
    origem: 'GM', criada_por: '1104', dia: 0, hora: '08:15',
    passos: [
      { min: 3, acao: 'encaminhar', por: '1104', para: 'UMS', mensagem: 'Risco de queda sobre a via pública.' },
      { min: 10, acao: 'enviar_equipa', por: '8010', pessoas: ['8013', '8016', '8014'],
        instrucoes: 'Isolar a zona com fita, cortar o ramo com a plataforma elevatória e avaliar o estado do plátano.' },
      { min: 15, acao: 'progresso', por: '8013', estado: 'a_caminho' },
      { min: 16, acao: 'progresso', por: '8016', estado: 'a_caminho' },
      { min: 17, acao: 'progresso', por: '8014', estado: 'a_caminho' },
      { min: 28, acao: 'progresso', por: '8013', estado: 'no_local', mensagem: 'Zona isolada; passadeira encerrada provisoriamente.' },
      { min: 29, acao: 'progresso', por: '8016', estado: 'no_local' },
      { min: 30, acao: 'progresso', por: '8014', estado: 'no_local' },
      { min: 40, acao: 'informar_estado', por: '8010', estado: 'em_curso',
        mensagem: 'Equipa no local; corte do ramo em curso. A árvore vai ser avaliada pela arquiteta paisagista.' }
    ]
  },

  // 7. → encerrada (GSV): animal errante recolhido no CROA
  {
    tipo: 'queixa', categoria: 'Animal errante ou abandonado',
    assunto: 'Cão abandonado e assustado junto ao Mercado',
    descricao: 'Há três dias que anda um cão castanho de porte médio sozinho junto ao Mercado Municipal. Parece assustado, está magro ' +
      'e já tentou morder um senhor. Ninguém sabe de quem é.',
    morada: 'Praça Gomes Freire de Andrade (Mercado Municipal)', freguesia: MONTIJO, latitude: 38.7057, longitude: -8.9763,
    prioridade: 'alta', canal: 'portal_queixa', municipe_nome: 'Rui Teixeira (fictício)', municipe_contacto: 'Tlm. 9xx xxx 303 (fictício)',
    origem: 'GM', criada_por: '1101', dia: -9, hora: '11:30',
    passos: [
      { min: 20, acao: 'encaminhar', por: '1101', para: 'GSV' },
      { min: 90, acao: 'enviar_equipa', por: '9400', pessoas: ['9403', '9402'],
        instrucoes: 'Recolher o animal com laço e jaula de transporte; verificar se tem identificação eletrónica.' },
      { min: 120, acao: 'progresso', por: '9403', estado: 'a_caminho' },
      { min: 121, acao: 'progresso', por: '9402', estado: 'a_caminho' },
      { min: 150, acao: 'progresso', por: '9403', estado: 'no_local' },
      { min: 151, acao: 'progresso', por: '9402', estado: 'no_local' },
      { min: 200, acao: 'progresso', por: '9403', estado: 'concluido', mensagem: 'Animal capturado sem incidentes; sem identificação eletrónica.' },
      { min: 205, acao: 'progresso', por: '9402', estado: 'concluido', mensagem: 'Recolhido no CROA; observação veterinária feita.' },
      { min: 1600, acao: 'encerrar', por: '9400',
        resposta: 'Exmo. Senhor, informamos que o cão foi recolhido pelo Gabinete de Serviço Veterinário e se encontra no Centro de Recolha ' +
          'Oficial de Animais (Figueira da Vergonha), onde foi observado pela médica veterinária municipal. O animal não tinha identificação; ' +
          'se o dono não o reclamar no prazo legal, ficará disponível para adoção. Agradecemos a sua colaboração.' }
    ]
  },

  // 8. → em_espera (GTF): terreno por limpar, proprietário notificado
  {
    tipo: 'queixa', categoria: 'Terreno rural ou florestal por limpar (gestão de combustível)',
    assunto: 'Terreno com mato alto encostado às casas',
    descricao: 'O terreno ao lado da minha casa tem mato e silvas com mais de um metro e pinheiros encostados ao muro. No verão tivemos ' +
      'muito medo dos incêndios. O dono não aparece há anos. Peço que o obriguem a limpar.',
    morada: 'Estrada do Peixe, Alto Estanqueiro', freguesia: ATALAIA, latitude: 38.6906, longitude: -8.9284,
    prioridade: 'normal', canal: 'presencial', municipe_nome: 'Fernando Almeida (fictício)', municipe_contacto: 'Tlm. 9xx xxx 808 (fictício)',
    origem: 'UMA', criada_por: '1123', dia: -15, hora: '14:40',
    passos: [
      { min: 30, acao: 'encaminhar', por: '1123', para: 'GTF' },
      { min: 1500, acao: 'enviar_equipa', por: '9500', pessoas: ['9502'],
        instrucoes: 'Verificar a faixa de gestão de combustível e identificar o proprietário (matriz predial).' },
      { min: 2880, acao: 'progresso', por: '9502', estado: 'a_caminho' },
      { min: 2910, acao: 'progresso', por: '9502', estado: 'no_local',
        mensagem: 'Faixa de gestão de combustível por executar: mato e pinheiros a menos de 5 m do muro das habitações.' },
      { min: 2990, acao: 'nota', por: '9502', mensagem: 'Proprietários identificados pela matriz predial (herança indivisa).' },
      { min: 3000, acao: 'informar_estado', por: '9500', estado: 'em_espera', previsao: 12,
        mensagem: 'Proprietários notificados para executar a gestão de combustível no prazo de 15 dias (Decreto-Lei n.º 82/2021). ' +
          'Findo o prazo, a Câmara pode substituir-se aos proprietários.' },
      { min: 3005, acao: 'remover_membro', por: '9500', pessoa: '9502' }
    ]
  },

  // 9. → encerrada (UMFC): ruído de estabelecimento, auto de notícia
  {
    tipo: 'queixa', categoria: 'Ruído de estabelecimento (bar, café, restaurante)',
    assunto: 'Música alta no bar até às 3 da manhã',
    descricao: 'O bar no rés-do-chão do meu prédio tem música alta todas as sextas e sábados até às 3 da manhã, com a porta aberta e ' +
      'clientes a fazer barulho na rua. Tenho um bebé e não conseguimos dormir. Já liguei à PSP várias vezes.',
    morada: 'Rua Joaquim de Almeida', freguesia: MONTIJO, latitude: 38.7067, longitude: -8.9662,
    prioridade: 'alta', canal: 'email', municipe_nome: 'Luísa Rocha (fictícia)', municipe_contacto: 'luisa.rocha@exemplo.example',
    origem: 'GM', criada_por: '1103', dia: -20, hora: '09:40',
    passos: [
      { min: 25, acao: 'encaminhar', por: '1103', para: 'UMFC', mensagem: 'Verificar o horário de funcionamento e o cumprimento do Regulamento Geral do Ruído.' },
      { min: 300, acao: 'enviar_equipa', por: '1010', pessoas: ['1011', '1013'],
        instrucoes: 'Fiscalização noturna na sexta-feira: horário, licença e porta aberta.' },
      { min: 3720, acao: 'progresso', por: '1011', estado: 'a_caminho' },
      { min: 3721, acao: 'progresso', por: '1013', estado: 'a_caminho' },
      { min: 3735, acao: 'progresso', por: '1011', estado: 'no_local' },
      { min: 3736, acao: 'progresso', por: '1013', estado: 'no_local' },
      { min: 3800, acao: 'progresso', por: '1011', estado: 'concluido',
        mensagem: 'Estabelecimento a funcionar à 01:00 com música amplificada e porta aberta, fora do horário autorizado. Levantado auto de notícia.' },
      { min: 3802, acao: 'progresso', por: '1013', estado: 'concluido' },
      { min: 5900, acao: 'encerrar', por: '1010',
        resposta: 'Exma. Senhora, na sequência da sua reclamação a fiscalização municipal fez uma ação noturna ao estabelecimento e verificou ' +
          'o funcionamento fora do horário autorizado, com a porta aberta e música amplificada. Foi levantado auto de notícia e instaurado ' +
          'processo de contraordenação, e o estabelecimento foi notificado para cumprir o horário. Voltaremos a fiscalizar nas próximas ' +
          'semanas. Fora do horário de expediente pode continuar a contactar a PSP. Com os melhores cumprimentos.' }
    ]
  },

  // 10. → atribuida (UMH): infiltração em habitação municipal, visita marcada
  {
    tipo: 'queixa', categoria: 'Avaria ou infiltração em habitação municipal',
    assunto: 'Infiltração no teto do quarto — habitação municipal',
    descricao: 'Moro numa casa da Câmara no Bairro da Caneira. Desde as chuvas do fim de semana que entra água pelo teto do quarto das ' +
      'crianças, a parede está cheia de bolor e já caiu um bocado de estuque. Já pus baldes mas não chega.',
    morada: 'Rua 8 de Março, Bairro da Caneira', freguesia: MONTIJO, latitude: 38.7128, longitude: -8.9608,
    prioridade: 'alta', canal: 'presencial', municipe_nome: 'Vanessa Correia (fictícia)', municipe_contacto: 'Tlm. 9xx xxx 909 (fictício)',
    origem: 'UMA', criada_por: '1122', dia: -1, hora: '09:50',
    passos: [
      { min: 20, acao: 'encaminhar', por: '1122', para: 'UMH' },
      { min: 180, acao: 'enviar_equipa', por: '6010', pessoas: ['6012', '6011'],
        instrucoes: 'Visita técnica e social marcada com a família para amanhã às 10:00: avaliar a cobertura e as condições de habitabilidade do quarto.' }
    ]
  },

  // 11. → em_curso (UMEE): caldeira avariada numa escola
  {
    tipo: 'queixa', categoria: 'Avaria em edifício ou equipamento escolar',
    assunto: 'Escola sem água quente nem aquecimento — caldeira avariada',
    descricao: 'Escrevemos da coordenação da EB Luís de Camões. Desde segunda-feira que a caldeira não arranca: não há água quente nos ' +
      'balneários do pavilhão e os radiadores das salas do 1.º andar estão frios. As manhãs já estão frias e os alunos têm educação ' +
      'física sem poderem tomar banho.',
    morada: 'Avenida Luís de Camões (EB Luís de Camões)', freguesia: MONTIJO, latitude: 38.7108, longitude: -8.9795,
    prioridade: 'alta', canal: 'email', municipe_nome: 'Coordenação da EB Luís de Camões (fictícia)', municipe_contacto: 'coordenacao.ebcamoes@escola.example',
    origem: 'GM', criada_por: '1102', dia: -1, hora: '09:30',
    passos: [
      { min: 15, acao: 'encaminhar', por: '1102', para: 'UMEE' },
      { min: 70, acao: 'enviar_equipa', por: '3010', pessoas: ['3013', '3012'],
        instrucoes: 'Diagnóstico da caldeira e do quadro elétrico da central térmica.' },
      { min: 1380, acao: 'progresso', por: '3013', estado: 'a_caminho' },
      { min: 1381, acao: 'progresso', por: '3012', estado: 'a_caminho' },
      { min: 1400, acao: 'progresso', por: '3013', estado: 'no_local' },
      { min: 1402, acao: 'progresso', por: '3012', estado: 'no_local' },
      { min: 1430, acao: 'nota', por: '3012',
        mensagem: 'Queimador sem alimentação: contactor queimado no quadro da central térmica. Peça pedida ao fornecedor; montagem prevista para hoje à tarde.' }
    ]
  },

  // 12. → encerrada (UMEDJ): balneário da Piscina Municipal (Livro de Reclamações)
  {
    tipo: 'queixa', categoria: 'Equipamento desportivo municipal avariado ou sujo (piscina, pavilhão, campo)',
    assunto: 'Balneário feminino da piscina sem água quente e com azulejos partidos',
    descricao: 'Sou utente da Piscina Municipal há vários anos. No balneário feminino três chuveiros só dão água fria, há azulejos ' +
      'partidos no chão com arestas a cortar e o secador de cabelo está avariado há semanas. Pagamos a mensalidade e as condições são estas.',
    morada: 'Rua Cidade de Ponta Delgada (Piscina Municipal)', freguesia: MONTIJO, latitude: 38.71, longitude: -8.9857,
    prioridade: 'normal', canal: 'livro_reclamacoes', municipe_nome: 'Paula Ferreira (fictícia)', municipe_contacto: 'Tlm. 9xx xxx 404 (fictício)',
    origem: 'UMA', criada_por: '1125', dia: -17, hora: '15:10',
    passos: [
      { min: 40, acao: 'encaminhar', por: '1125', para: 'UMEDJ', mensagem: 'Livro de Reclamações: resposta ao reclamante no prazo de 15 dias.' },
      { min: 180, acao: 'enviar_equipa', por: '4010', pessoas: ['4013'],
        instrucoes: 'Reparar as misturadoras dos chuveiros 4, 5 e 6, retirar os azulejos partidos e sinalizar a zona.' },
      { min: 1460, acao: 'progresso', por: '4013', estado: 'no_local' },
      { min: 1700, acao: 'progresso', por: '4013', estado: 'concluido',
        mensagem: 'Substituídas 3 misturadoras termostáticas; azulejos soltos removidos e zona sinalizada; secador substituído.' },
      { min: 4300, acao: 'encerrar', por: '4010',
        resposta: 'Exma. Senhora, agradecemos a sua reclamação e lamentamos o incómodo. Foram substituídas as misturadoras dos três chuveiros ' +
          'do balneário feminino e o secador de cabelo, e os azulejos danificados foram removidos. A substituição do revestimento está ' +
          'prevista para a paragem técnica de dezembro. Com os melhores cumprimentos.' }
    ]
  },

  // 13. → resolvida (UMGO): contentor danificado substituído, aguarda encerramento
  {
    tipo: 'queixa', categoria: 'Contentor danificado ou em falta',
    assunto: 'Contentor do lixo sem tampa e com a roda partida',
    descricao: 'O contentor verde em frente ao meu prédio está sem tampa há duas semanas e tem uma roda partida, está todo torto. ' +
      'Os gatos e as gaivotas espalham o lixo pelo passeio todos os dias.',
    morada: 'Rua de Macau, Afonsoeiro', freguesia: MONTIJO, latitude: 38.698, longitude: -8.9529,
    prioridade: 'normal', canal: 'presencial', municipe_nome: 'Ana Lúcia Freitas (fictícia)', municipe_contacto: 'Tlm. 9xx xxx 505 (fictício)',
    origem: 'UMA', criada_por: '1121', dia: -4, hora: '11:15',
    passos: [
      { min: 15, acao: 'encaminhar', por: '1121', para: 'UMGO' },
      { min: 1300, acao: 'enviar_equipa', por: '8050', pessoas: ['8055', '8053'], instrucoes: 'Substituir o contentor de 800 L na volta da recolha.' },
      { min: 2700, acao: 'progresso', por: '8055', estado: 'a_caminho' },
      { min: 2701, acao: 'progresso', por: '8053', estado: 'a_caminho' },
      { min: 2730, acao: 'progresso', por: '8055', estado: 'no_local' },
      { min: 2731, acao: 'progresso', por: '8053', estado: 'no_local' },
      { min: 2760, acao: 'progresso', por: '8055', estado: 'concluido', mensagem: 'Contentor substituído por um novo de 800 L; o antigo segue para as oficinas.' },
      { min: 2762, acao: 'progresso', por: '8053', estado: 'concluido', mensagem: 'Passeio limpo.' }
    ]
  },

  // 14. → em_espera (UMGO): veículo abandonado, aguarda o prazo legal de remoção
  {
    tipo: 'queixa', categoria: 'Veículo abandonado na via pública',
    assunto: 'Carro abandonado há meses no parque de estacionamento',
    descricao: 'Está um carro cinzento estacionado no mesmo sítio há mais de quatro meses, com os pneus vazios, vidros partidos e lixo ' +
      'lá dentro. Ocupa um lugar no parque e já se veem ratos.',
    morada: 'Rua António Fortunato de Sousa', freguesia: MONTIJO, latitude: 38.7054, longitude: -8.9789,
    prioridade: 'normal', canal: 'portal_queixa', municipe_nome: 'Hélder Matos (fictício)', municipe_contacto: 'helder.matos@exemplo.example',
    origem: 'GM', criada_por: '1102', dia: -11, hora: '16:05',
    passos: [
      { min: 30, acao: 'encaminhar', por: '1102', para: 'UMGO' },
      { min: 1500, acao: 'enviar_equipa', por: '8050', pessoas: ['8059'], instrucoes: 'Verificar e fotografar o veículo e afixar a notificação de remoção.' },
      { min: 2900, acao: 'progresso', por: '8059', estado: 'a_caminho' },
      { min: 2920, acao: 'progresso', por: '8059', estado: 'no_local', mensagem: 'Viatura sem chapas de matrícula; afixado aviso de remoção no para-brisas.' },
      { min: 2930, acao: 'informar_estado', por: '8050', estado: 'em_espera', previsao: 19,
        mensagem: 'Pedida à PSP a identificação do proprietário pelo número de quadro. Decorrido o prazo legal, a viatura será removida para o parque municipal.' },
      { min: 2935, acao: 'remover_membro', por: '8050', pessoa: '8059' }
    ]
  },

  // 15. → registada (GM): DEVOLVIDA pela UMS — não é competência municipal
  {
    tipo: 'queixa', categoria: 'Árvore em risco de queda ou ramo partido',
    assunto: 'Pinheiro do vizinho com ramos sobre o meu telhado',
    descricao: 'O pinheiro que está no quintal do vizinho tem ramos enormes por cima do meu telhado e as pinhas partem as telhas. ' +
      'O vizinho não quer cortar. Peço à Câmara que mande cortar a árvore.',
    morada: 'Rua da Boa Esperança', freguesia: ATALAIA, latitude: 38.6923, longitude: -8.9368,
    prioridade: 'normal', canal: 'portal_queixa', municipe_nome: 'Manuel Rosa (fictício)', municipe_contacto: 'Tlm. 9xx xxx 606 (fictício)',
    origem: 'GM', criada_por: '1101', dia: -5, hora: '12:00',
    passos: [
      { min: 30, acao: 'encaminhar', por: '1101', para: 'UMS' },
      { min: 1500, acao: 'devolver', por: '8010',
        motivo: 'A árvore está num logradouro privado: não é competência dos espaços verdes municipais (litígio entre vizinhos — julgado de paz). ' +
          'Se houver perigo para a via pública, a fiscalização (UMFC) pode notificar o proprietário.' }
    ]
  },

  // 16. → arquivada (GM): estacionamento abusivo — competência da PSP
  {
    tipo: 'queixa', categoria: 'Estacionamento abusivo ou em cima do passeio',
    assunto: 'Carros em cima do passeio à porta da escola',
    descricao: 'À hora de entrada e saída das aulas os pais estacionam em cima do passeio e na passadeira. Quem anda com carrinho de bebé ' +
      'tem de ir para a estrada. Isto é muito perigoso.',
    morada: 'Rua Cidade de Beja', freguesia: MONTIJO, latitude: 38.7096, longitude: -8.9874,
    prioridade: 'normal', canal: 'email', municipe_nome: 'Cristina Lopes (fictícia)', municipe_contacto: 'cristina.lopes@exemplo.example',
    origem: 'GM', criada_por: '1103', dia: -8, hora: '10:30',
    passos: [
      { min: 35, acao: 'arquivar', por: '1103',
        motivo: 'Estacionamento abusivo: fiscalização de trânsito da competência da PSP (Esquadra do Montijo). A munícipe foi informada por e-mail ' +
          'e a situação foi comunicada à PSP.' }
    ]
  },

  // ===================================================================
  // À ESPERA DE TRIAGEM («registada») — Gabinete do Munícipe, UMA e SGQR
  // ===================================================================

  // 17. → registada (GM), hoje
  {
    tipo: 'queixa', categoria: 'Contentor a transbordar / recolha não efetuada',
    assunto: 'Lixo acumulado há três dias nos contentores',
    descricao: 'Os contentores da esquina estão a transbordar desde sexta-feira, há sacos no chão e cheira muito mal. ' +
      'O camião do lixo não passou este fim de semana.',
    morada: 'Rua Rafael Bordalo Pinheiro', freguesia: MONTIJO, latitude: 38.7104, longitude: -8.9616,
    prioridade: 'alta', canal: 'portal_queixa', municipe_nome: 'Graça Vieira (fictícia)', municipe_contacto: 'Tlm. 9xx xxx 111 (fictício)',
    origem: 'GM', criada_por: '1101', dia: 0, hora: '08:05', passos: []
  },

  // 18. → registada (GM), hoje
  {
    tipo: 'queixa', categoria: 'Calçada ou passeio levantado',
    assunto: 'Calçada levantada pelas raízes — uma senhora idosa caiu',
    descricao: 'A calçada em frente à farmácia está toda levantada pelas raízes das árvores. Ontem a minha mãe, com 82 anos, tropeçou e ' +
      'caiu e magoou o joelho. Não é a primeira pessoa a cair ali.',
    morada: 'Avenida João de Deus', freguesia: MONTIJO, latitude: 38.7071, longitude: -8.9734,
    prioridade: 'alta', canal: 'telefone', municipe_nome: 'Sónia Marques (fictícia)', municipe_contacto: 'Tlm. 9xx xxx 222 (fictício)',
    origem: 'GM', criada_por: '1104', dia: 0, hora: '08:35', passos: []
  },

  // 19. → registada (GM), hoje
  {
    tipo: 'queixa', categoria: 'Animal morto na via pública',
    assunto: 'Gato morto na berma da estrada',
    descricao: 'Está um gato morto na berma da estrada, junto ao jardim de infância, desde ontem à tarde. As crianças passam ali a pé.',
    morada: 'Estrada do Arce, Sarilhos Grandes', freguesia: SARILHOS, latitude: 38.6853, longitude: -8.965,
    prioridade: 'alta', canal: 'portal_queixa', municipe_nome: 'Bruna Faria (fictícia)', municipe_contacto: 'bruna.faria@exemplo.example',
    origem: 'GM', criada_por: '1103', dia: 0, hora: '08:50', passos: []
  },

  // 20. → registada (UMA), hoje
  {
    tipo: 'queixa', categoria: 'Falta de água ou baixa pressão',
    assunto: 'Pouca pressão da água no 3.º andar desde segunda-feira',
    descricao: 'Moro num 3.º andar e desde segunda-feira a água quase não sai das torneiras de manhã. Os vizinhos do rés-do-chão têm água ' +
      'normal. Não consigo tomar banho antes de ir trabalhar.',
    morada: 'Rua dos Russos, Alto Estanqueiro', freguesia: ATALAIA, latitude: 38.6807, longitude: -8.9299,
    prioridade: 'normal', canal: 'presencial', municipe_nome: 'Rogério Lima (fictício)', municipe_contacto: 'Tlm. 9xx xxx 333 (fictício)',
    origem: 'UMA', criada_por: '1122', dia: 0, hora: '09:10', passos: []
  },

  // 21. → registada (UMA), ontem
  {
    tipo: 'queixa', categoria: 'Recolha de monos e volumosos',
    assunto: 'Pedido de recolha de um sofá e de um colchão',
    descricao: 'Gostaria de marcar a recolha de um sofá de três lugares e de um colchão. Moro numa moradia e posso deixar tudo à porta ' +
      'no dia combinado.',
    morada: 'Avenida 28 de Setembro, Atalaia', freguesia: ATALAIA, latitude: 38.7071, longitude: -8.9219,
    prioridade: 'baixa', canal: 'presencial', municipe_nome: 'Ilídio Santos (fictício)', municipe_contacto: 'Tlm. 9xx xxx 444 (fictício)',
    origem: 'UMA', criada_por: '1123', dia: -1, hora: '15:20', passos: []
  },

  // 22. → registada (SGQR — triagem das reclamações dos SMAS)
  {
    tipo: 'queixa', categoria: 'Contador, leituras ou faturação da água',
    assunto: 'Fatura da água muito acima do normal',
    descricao: 'Recebi uma fatura de 186 € quando normalmente pago cerca de 25 €. Não temos fugas em casa e o contador parece estar ' +
      'sempre a andar mesmo com as torneiras todas fechadas. Peço a verificação do contador.',
    morada: 'Rua de São João, Pegões', freguesia: PEGOES, latitude: 38.6849, longitude: -8.6112,
    prioridade: 'baixa', canal: 'email', municipe_nome: 'Armando Brites (fictício)', municipe_contacto: 'armando.brites@exemplo.example',
    origem: 'SGQR', criada_por: '5021', dia: -1, hora: '11:40', passos: []
  },

  // ===================================================================
  // NA CAIXA DE ENTRADA DOS CHEFES («encaminhada»)
  // ===================================================================

  // 23. → encaminhada (DTRAS): para o chefe dos SMAS, 5001
  {
    tipo: 'queixa', categoria: 'Maus cheiros da rede de saneamento',
    assunto: 'Mau cheiro dos esgotos na rua toda ao fim do dia',
    descricao: 'Ao fim da tarde a rua inteira cheira a esgoto, sobretudo junto às sarjetas em frente ao café. Já dura há mais de uma ' +
      'semana e com o calor fica insuportável.',
    morada: 'Avenida 5 de Outubro, Sarilhos Grandes', freguesia: SARILHOS, latitude: 38.6746, longitude: -8.9716,
    prioridade: 'normal', canal: 'portal_queixa', municipe_nome: 'Patrícia Sousa (fictícia)', municipe_contacto: 'Tlm. 9xx xxx 123 (fictício)',
    origem: 'GM', criada_por: '1102', dia: 0, hora: '08:25',
    passos: [
      { min: 12, acao: 'encaminhar', por: '1102', para: 'DTRAS', mensagem: 'Pedido de verificação da rede de saneamento.' }
    ]
  },

  // 24. → encaminhada (DTRAS): registada pelo SGQR e enviada à divisão técnica
  {
    tipo: 'queixa', categoria: 'Tampa de caixa de visita partida ou em falta',
    assunto: 'Tampa de esgoto partida no meio da passadeira',
    descricao: 'A tampa de ferro do esgoto no meio da passadeira está partida ao meio e abana quando passam carros. À noite alguém ' +
      'pode partir uma perna ou estragar o carro.',
    morada: 'Avenida 25 de Abril', freguesia: MONTIJO, latitude: 38.7074, longitude: -8.9763,
    prioridade: 'alta', canal: 'telefone', municipe_nome: 'Luís Barata (fictício)', municipe_contacto: 'Tlm. 9xx xxx 808 (fictício)',
    origem: 'SGQR', criada_por: '5020', dia: 0, hora: '08:45',
    passos: [
      { min: 5, acao: 'encaminhar', por: '5020', para: 'DTRAS', mensagem: 'Tampa partida numa passadeira: perigo para peões e viaturas.' }
    ]
  },

  // 25. → encaminhada (UMOM)
  {
    tipo: 'queixa', categoria: 'Barreira à acessibilidade (passeio obstruído, rampa em falta)',
    assunto: 'Passadeira sem rebaixamento — a cadeira de rodas não passa',
    descricao: 'Ando de cadeira de rodas e a passadeira da praça não tem rebaixamento do lado do café: tenho de ir pela estrada até à ' +
      'entrada das garagens. Peço que façam uma rampa.',
    morada: 'Praça da Força Aérea', freguesia: MONTIJO, latitude: 38.7141, longitude: -8.9663,
    prioridade: 'normal', canal: 'presencial', municipe_nome: 'Vítor Nogueira (fictício)', municipe_contacto: 'Tlm. 9xx xxx 919 (fictício)',
    origem: 'UMA', criada_por: '1121', dia: -2, hora: '10:30',
    passos: [
      { min: 20, acao: 'encaminhar', por: '1121', para: 'UMOM', mensagem: 'Pedido de rebaixamento de passadeira (acessibilidade).' }
    ]
  },

  // 26. → encaminhada (UMAU)
  {
    tipo: 'queixa', categoria: 'Edifício degradado ou devoluto (dever de conservação)',
    assunto: 'Casa abandonada com o telhado caído e ratos',
    descricao: 'Uma casa desta rua está abandonada há anos. O telhado caiu por dentro, as janelas estão partidas e ' +
      'saem ratos para os quintais dos vizinhos. Já houve pessoas a entrar lá à noite.',
    morada: 'Rua José Mundet', freguesia: MONTIJO, latitude: 38.7024, longitude: -8.9643,
    prioridade: 'normal', canal: 'portal_queixa', municipe_nome: 'Daniel Couto (fictício)', municipe_contacto: 'daniel.couto@exemplo.example',
    origem: 'GM', criada_por: '1102', dia: -1, hora: '14:10',
    passos: [
      { min: 30, acao: 'encaminhar', por: '1102', para: 'UMAU', mensagem: 'Pedido de vistoria de conservação (arts. 89.º e 90.º do RJUE).' }
    ]
  },

  // 27. → encaminhada (UMAS), hoje
  {
    tipo: 'queixa', categoria: 'Pessoa em situação de sem-abrigo ou vulnerabilidade',
    assunto: 'Senhor a dormir ao relento junto ao cais',
    descricao: 'Há várias noites que um senhor de idade dorme num banco junto ao Cais das Faluas, só com um cobertor. Esta noite choveu ' +
      'muito e ele estava encharcado. Parece doente.',
    morada: 'Avenida dos Pescadores (junto ao Cais das Faluas)', freguesia: MONTIJO, latitude: 38.7044, longitude: -8.9768,
    prioridade: 'alta', canal: 'telefone', municipe_nome: 'Helena Prates (fictícia)', municipe_contacto: 'Tlm. 9xx xxx 515 (fictício)',
    origem: 'GM', criada_por: '1104', dia: 0, hora: '08:55',
    passos: [
      { min: 6, acao: 'encaminhar', por: '1104', para: 'UMAS', mensagem: 'Pessoa vulnerável na via pública: pedido de contacto da equipa de rua.' }
    ]
  },

  // ===================================================================
  // OCORRÊNCIAS INTERNAS E DE PROTEÇÃO CIVIL
  // ===================================================================

  // 28. → encerrada (UMGO): deteção interna pela própria equipa
  {
    tipo: 'interna', categoria: 'Sinal de trânsito danificado ou em falta',
    assunto: 'Sinal STOP derrubado na saída da zona industrial',
    descricao: 'Detetado pela equipa da recolha de resíduos: sinal de STOP derrubado por uma viatura no cruzamento da Avenida da Indústria, caído na berma.',
    morada: 'Avenida da Indústria, Alto Estanqueiro', freguesia: ATALAIA, latitude: 38.6874, longitude: -8.9353,
    prioridade: 'alta', canal: 'interno', origem: 'UMGO', criada_por: '8050', dia: -3, hora: '07:50',
    passos: [
      { min: 15, acao: 'enviar_equipa', por: '8050', pessoas: ['8059'], instrucoes: 'Repor o sinal com poste e maciço novos.' },
      { min: 80, acao: 'progresso', por: '8059', estado: 'a_caminho' },
      { min: 100, acao: 'progresso', por: '8059', estado: 'no_local' },
      { min: 190, acao: 'progresso', por: '8059', estado: 'concluido', mensagem: 'Sinal B2 (STOP) reposto com poste novo.' },
      { min: 400, acao: 'encerrar', por: '8050', mensagem: 'Sinalização reposta.' }
    ]
  },

  // 29. → em_curso (SECE): alarme de telegestão criado pelo chefe da DTRAS e enviado ao serviço
  {
    tipo: 'interna', categoria: 'Alarme em captação, reservatório ou estação elevatória',
    assunto: 'Alarme de nível mínimo no reservatório R6 — Pau Queimado',
    descricao: 'Telegestão: alarme de nível mínimo no reservatório R6 (Pau Queimado) e falha de comunicação da bomba do furo. ' +
      'Risco de baixa pressão na zona de abastecimento Pau Queimado/Atalaia.',
    morada: 'Estrada do Pau Queimado (reservatório R6)', freguesia: MONTIJO, latitude: 38.695, longitude: -8.948,
    prioridade: 'alta', canal: 'interno', origem: 'DTRAS', destino: 'SECE', criada_por: '5001', dia: 0, hora: '07:05',
    passos: [
      { min: 10, acao: 'enviar_equipa', por: '5080', pessoas: ['5082', '5081'],
        instrucoes: 'Verificar o quadro da bomba do furo, repor o funcionamento e acompanhar o nível do R6.' },
      { min: 15, acao: 'progresso', por: '5082', estado: 'a_caminho' },
      { min: 16, acao: 'progresso', por: '5081', estado: 'a_caminho' },
      { min: 40, acao: 'progresso', por: '5082', estado: 'no_local' },
      { min: 41, acao: 'progresso', por: '5081', estado: 'no_local' },
      { min: 55, acao: 'nota', por: '5082', mensagem: 'Disjuntor diferencial disparado com a trovoada da noite; rearmado. Bomba a funcionar.' },
      { min: 70, acao: 'informar_estado', por: '5080', estado: 'em_curso',
        mensagem: 'Bomba reposta; a equipa fica no local até o reservatório atingir 60 %.' }
    ]
  },

  // 30. → em_curso (SMPC): ronda preventiva durante o aviso amarelo
  {
    tipo: 'protecao_civil',
    assunto: 'Chapas de cobertura soltas com o vento junto a percurso escolar',
    descricao: 'EXERCÍCIO — Ronda preventiva do SMPC (aviso amarelo de vento): chapas de fibrocimento soltas na cobertura de um armazém devoluto, ' +
      'a bater com o vento, junto ao percurso pedonal dos alunos da Escola Secundária Poeta Joaquim Serra.',
    morada: 'Rua Ilha do Príncipe, Afonsoeiro', freguesia: MONTIJO, latitude: 38.6995, longitude: -8.953,
    prioridade: 'urgente', canal: 'protecao_civil', origem: 'SMPC', criada_por: '9004', dia: 0, hora: '09:00',
    passos: [
      { min: 10, acao: 'enviar_equipa', por: '9002', pessoas: ['9004', '9005'],
        instrucoes: 'Isolar o percurso pedonal e pedir aos Bombeiros a fixação ou remoção das chapas.' },
      { min: 12, acao: 'progresso', por: '9004', estado: 'a_caminho' },
      { min: 13, acao: 'progresso', por: '9005', estado: 'a_caminho' },
      { min: 25, acao: 'progresso', por: '9004', estado: 'no_local' },
      { min: 26, acao: 'progresso', por: '9005', estado: 'no_local' },
      { min: 35, acao: 'nota', por: '9004', mensagem: 'Percurso pedonal desviado com fita; Bombeiros Voluntários do Montijo a caminho com a autoescada.' }
    ]
  },

  // 31. → encerrada (SMPC): apoio municipal ao incêndio rural de Canha (ver eventos de PC)
  {
    tipo: 'protecao_civil',
    assunto: 'Incêndio rural em Foros da Boa Vista — apoio municipal às operações',
    descricao: 'EXERCÍCIO — Incêndio rural em mato e eucaliptal a cerca de 300 m de habitações isoladas. Comandante das Operações de Socorro (COS): Bombeiros Voluntários de Canha. ' +
      'Pedido de apoio municipal: máquina de rasto, água para os operacionais e acompanhamento das famílias.',
    morada: 'Foros da Boa Vista, Canha', freguesia: CANHA, latitude: 38.781, longitude: -8.642,
    prioridade: 'urgente', canal: 'protecao_civil', origem: 'SMPC', criada_por: '9002', dia: -22, hora: '15:05',
    passos: [
      { min: 10, acao: 'enviar_equipa', por: '9002', pessoas: ['9004', '9003'],
        instrucoes: 'Instalar o posto de apoio junto à Junta de Freguesia de Canha e articular com o COS.' },
      { min: 15, acao: 'progresso', por: '9004', estado: 'a_caminho' },
      { min: 16, acao: 'progresso', por: '9003', estado: 'a_caminho' },
      { min: 55, acao: 'progresso', por: '9004', estado: 'no_local' },
      { min: 56, acao: 'progresso', por: '9003', estado: 'no_local' },
      { min: 120, acao: 'nota', por: '9003', mensagem: 'Máquina de rasto da UMGO no local para abertura de faixa. Duas famílias informadas; sem necessidade de evacuação.' },
      { min: 1080, acao: 'progresso', por: '9004', estado: 'concluido', mensagem: 'Incêndio dominado à 01:20; posto de apoio desmontado.' },
      { min: 1085, acao: 'progresso', por: '9003', estado: 'concluido' },
      { min: 1150, acao: 'encerrar', por: '9002', mensagem: 'Ocorrência encerrada; relatório pós-evento em preparação.' }
    ]
  },

  // ===================================================================
  // RESOLVIDAS (a aguardar encerramento) E ENCERRADAS
  // ===================================================================

  // 32. → encerrada (UMGO)
  {
    tipo: 'queixa', categoria: 'Depósito ilegal de entulho ou lixo',
    assunto: 'Entulho e móveis despejados no caminho de terra',
    descricao: 'Alguém despejou entulho de obras, sacos e um sofá velho no caminho de terra junto aos pinhais. Não é a primeira vez; ' +
      'acho que é uma carrinha que vem à noite.',
    morada: 'Estrada dos Paulinos, Sarilhos Grandes', freguesia: SARILHOS, latitude: 38.6641, longitude: -8.9617,
    prioridade: 'alta', canal: 'portal_queixa', municipe_nome: 'Paulo Henriques (fictício)', municipe_contacto: 'Tlm. 9xx xxx 616 (fictício)',
    origem: 'GM', criada_por: '1102', dia: -26, hora: '09:20',
    passos: [
      { min: 30, acao: 'encaminhar', por: '1102', para: 'UMGO' },
      { min: 1440, acao: 'enviar_equipa', por: '8050', pessoas: ['8052', '8057'],
        instrucoes: 'Remoção com a viatura de caixa aberta; fotografar antes e depois para a fiscalização.' },
      { min: 2900, acao: 'progresso', por: '8057', estado: 'a_caminho' },
      { min: 2901, acao: 'progresso', por: '8052', estado: 'a_caminho' },
      { min: 2930, acao: 'progresso', por: '8057', estado: 'no_local' },
      { min: 2931, acao: 'progresso', por: '8052', estado: 'no_local' },
      { min: 3050, acao: 'progresso', por: '8057', estado: 'concluido', mensagem: 'Removidas cerca de 3 t de entulho e um sofá; resíduos levados ao Ecocentro do Seixalinho.' },
      { min: 3052, acao: 'progresso', por: '8052', estado: 'concluido' },
      { min: 4400, acao: 'encerrar', por: '8050',
        resposta: 'Exmo. Senhor, os resíduos depositados na Estrada dos Paulinos foram removidos pela Unidade Municipal de Gestão Operacional ' +
          'e encaminhados para destino adequado. A situação foi comunicada à fiscalização municipal para identificação do infrator. ' +
          'Lembramos que a recolha de monos pode ser agendada gratuitamente junto dos serviços municipais.' }
    ]
  },

  // 33. → encerrada (UMS)
  {
    tipo: 'queixa', categoria: 'Manutenção de jardim ou ervas nos passeios',
    assunto: 'Ervas altas e lixo nos canteiros da praça do coreto',
    descricao: 'Os canteiros à volta do coreto estão cheios de ervas altas e lixo e os passeios da praça têm ervas entre as pedras. ' +
      'É a sala de visitas de Sarilhos e está ao abandono.',
    morada: 'Praça da Liberdade, Sarilhos Grandes', freguesia: SARILHOS, latitude: 38.6786, longitude: -8.9682,
    prioridade: 'normal', canal: 'presencial', municipe_nome: 'Albertina Cruz (fictícia)', municipe_contacto: 'Tlm. 9xx xxx 727 (fictício)',
    origem: 'UMA', criada_por: '1124', dia: -24, hora: '11:00',
    passos: [
      { min: 20, acao: 'encaminhar', por: '1124', para: 'UMS' },
      { min: 1500, acao: 'enviar_equipa', por: '8010', pessoas: ['8014', '8015'], instrucoes: 'Limpeza dos canteiros e monda dos passeios da praça.' },
      { min: 2850, acao: 'progresso', por: '8014', estado: 'a_caminho' },
      { min: 2851, acao: 'progresso', por: '8015', estado: 'a_caminho' },
      { min: 2880, acao: 'progresso', por: '8014', estado: 'no_local' },
      { min: 2881, acao: 'progresso', por: '8015', estado: 'no_local' },
      { min: 3200, acao: 'progresso', por: '8014', estado: 'concluido', mensagem: 'Canteiros limpos e relva cortada.' },
      { min: 3210, acao: 'progresso', por: '8015', estado: 'concluido', mensagem: 'Ervas removidas dos passeios e resíduos recolhidos.' },
      { min: 4300, acao: 'encerrar', por: '8010',
        resposta: 'Exma. Senhora, informamos que a equipa de espaços verdes limpou os canteiros e cortou a relva da Praça da Liberdade e ' +
          'removeu as ervas dos passeios. A praça foi incluída no circuito quinzenal de manutenção. Agradecemos a sua participação.' }
    ]
  },

  // 34. → encerrada (UMOM)
  {
    tipo: 'queixa', categoria: 'Calçada ou passeio levantado',
    assunto: 'Pedras soltas na calçada junto à igreja',
    descricao: 'No largo da igreja há várias pedras da calçada soltas e um buraco no passeio junto à paragem. Já vi duas senhoras a tropeçar à saída da missa.',
    morada: 'Largo da Igreja, Canha', freguesia: CANHA, latitude: 38.7677, longitude: -8.6246,
    prioridade: 'normal', canal: 'telefone', municipe_nome: 'Joaquina Matos (fictícia)', municipe_contacto: 'Tlm. 9xx xxx 838 (fictício)',
    origem: 'GM', criada_por: '1104', dia: -21, hora: '10:00',
    passos: [
      { min: 15, acao: 'encaminhar', por: '1104', para: 'UMOM' },
      { min: 1460, acao: 'enviar_equipa', por: '8030', pessoas: ['8034', '8035'], instrucoes: 'Reposição da calçada; deslocação ao Território Este com a carrinha de apoio.' },
      { min: 4300, acao: 'progresso', por: '8034', estado: 'a_caminho' },
      { min: 4301, acao: 'progresso', por: '8035', estado: 'a_caminho' },
      { min: 4345, acao: 'progresso', por: '8034', estado: 'no_local' },
      { min: 4346, acao: 'progresso', por: '8035', estado: 'no_local' },
      { min: 4560, acao: 'progresso', por: '8034', estado: 'concluido', mensagem: 'Reposta a calçada em cerca de 8 m² e assente a guia junto à paragem.' },
      { min: 4562, acao: 'progresso', por: '8035', estado: 'concluido' },
      { min: 5800, acao: 'encerrar', por: '8030',
        resposta: 'Exma. Senhora, a calçada do Largo da Igreja, em Canha, foi reparada pela Unidade Municipal de Obras Municipais ' +
          '(cerca de 8 m² de calçada e a guia junto à paragem). Agradecemos a sua participação.' }
    ]
  },

  // 35. → encerrada (UMGO): desratização
  {
    tipo: 'queixa', categoria: 'Ratos ou baratas no espaço público',
    assunto: 'Ratos junto aos contentores perto da escola',
    descricao: 'Ao fim do dia veem-se ratos a sair das sarjetas e a andar à volta dos contentores, mesmo ao lado do portão da escola. Os pais estão preocupados.',
    morada: 'Rua de Moçambique, Afonsoeiro', freguesia: MONTIJO, latitude: 38.6986, longitude: -8.9523,
    prioridade: 'normal', canal: 'portal_queixa', municipe_nome: 'Joana Silveira (fictícia)', municipe_contacto: 'joana.silveira@exemplo.example',
    origem: 'GM', criada_por: '1101', dia: -23, hora: '14:30',
    passos: [
      { min: 25, acao: 'encaminhar', por: '1101', para: 'UMGO' },
      { min: 1450, acao: 'enviar_equipa', por: '8050', pessoas: ['8051'], instrucoes: 'Colocar estações de isco rodenticida nas caixas de visita e junto aos contentores.' },
      { min: 2870, acao: 'progresso', por: '8051', estado: 'no_local' },
      { min: 2990, acao: 'progresso', por: '8051', estado: 'concluido', mensagem: 'Colocadas 12 estações de isco; lavagem dos contentores pedida para esta semana.' },
      { min: 7200, acao: 'encerrar', por: '8050',
        resposta: 'Exma. Senhora, foi feita uma ação de desratização na Rua de Moçambique, com estações de isco nas caixas de visita e ' +
          'junto aos contentores, e os contentores foram lavados. A zona será revista dentro de 30 dias. Agradecemos a sua participação.' }
    ]
  },

  // 36. → encerrada (UMFC)
  {
    tipo: 'queixa', categoria: 'Ocupação da via pública não licenciada (esplanada, andaime, contentor de obra)',
    assunto: 'Contentor de obra a ocupar metade da rua há um mês',
    descricao: 'Há um mês que está um contentor de entulho de uma obra a ocupar metade da rua e parte do passeio, sem sinalização à noite. ' +
      'Os carros têm de passar em cima do passeio do outro lado.',
    morada: 'Rua Manuel Giraldes da Silva', freguesia: MONTIJO, latitude: 38.7116, longitude: -8.9739,
    prioridade: 'normal', canal: 'portal_queixa', municipe_nome: 'Ricardo Neves (fictício)', municipe_contacto: 'Tlm. 9xx xxx 141 (fictício)',
    origem: 'GM', criada_por: '1103', dia: -19, hora: '14:30',
    passos: [
      { min: 25, acao: 'encaminhar', por: '1103', para: 'UMFC' },
      { min: 1430, acao: 'enviar_equipa', por: '1010', pessoas: ['1014'], instrucoes: 'Verificar a licença de ocupação da via pública.' },
      { min: 1500, acao: 'progresso', por: '1014', estado: 'a_caminho' },
      { min: 1520, acao: 'progresso', por: '1014', estado: 'no_local' },
      { min: 1580, acao: 'progresso', por: '1014', estado: 'concluido',
        mensagem: 'Ocupação sem licença: dono da obra notificado e auto de notícia levantado; contentor retirado no próprio dia.' },
      { min: 2900, acao: 'encerrar', por: '1010',
        resposta: 'Exmo. Senhor, a fiscalização municipal verificou que a ocupação da via pública não estava licenciada. O dono da obra foi ' +
          'notificado e o contentor foi retirado; foi instaurado o respetivo processo de contraordenação. Com os melhores cumprimentos.' }
    ]
  },

  // 37. → encerrada (SMCRADARU): o chefe da DTRAS passa ao setor e o Encarregado envia a equipa
  {
    tipo: 'queixa', categoria: 'Rotura de conduta / fuga de água na via pública',
    assunto: 'Fuga de água na caixa do contador',
    descricao: 'A caixa do contador à porta de casa está sempre cheia de água e escorre para o passeio. Já tem limos e escorrega.',
    morada: 'Rua Principal, Jardia', freguesia: ATALAIA, latitude: 38.6605, longitude: -8.9272,
    prioridade: 'normal', canal: 'telefone', municipe_nome: 'Eduardo Pires (fictício)', municipe_contacto: 'Tlm. 9xx xxx 252 (fictício)',
    origem: 'SGQR', criada_por: '5021', dia: -13, hora: '09:00',
    passos: [
      { min: 10, acao: 'encaminhar', por: '5021', para: 'DTRAS' },
      { min: 60, acao: 'encaminhar', por: '5001', para: 'SMCRADARU', mensagem: 'Fuga no ramal: para o setor de redes de água.' },
      { min: 90, acao: 'enviar_equipa', por: '5010', pessoas: ['5018', '5041'], instrucoes: 'Reparar a fuga a montante do contador.' },
      { min: 1440, acao: 'progresso', por: '5018', estado: 'a_caminho' },
      { min: 1441, acao: 'progresso', por: '5041', estado: 'a_caminho' },
      { min: 1480, acao: 'progresso', por: '5018', estado: 'no_local' },
      { min: 1481, acao: 'progresso', por: '5041', estado: 'no_local' },
      { min: 1570, acao: 'progresso', por: '5018', estado: 'concluido', mensagem: 'Substituída a válvula de seccionamento do ramal; fuga reparada.' },
      { min: 1575, acao: 'progresso', por: '5041', estado: 'concluido', mensagem: 'Caixa limpa e tampa reposta.' },
      { min: 1700, acao: 'encerrar', por: '5010',
        resposta: 'Exmo. Senhor, os SMAS repararam a fuga de água na caixa do contador (substituição da válvula do ramal). A reparação foi ' +
          'feita na rede pública, sem custos para si. Com os melhores cumprimentos.' }
    ]
  },

  // 38. → encerrada (SCQAAPARU): qualidade da água
  {
    tipo: 'queixa', categoria: 'Qualidade da água (cor, cheiro ou sabor)',
    assunto: 'Água da torneira amarelada de manhã',
    descricao: 'Há três dias que de manhã a água sai amarelada durante alguns minutos. Tenho uma filha pequena e não sei se a posso usar para cozinhar.',
    morada: 'Rua Movimento das Forças Armadas, Canha', freguesia: CANHA, latitude: 38.7681, longitude: -8.6258,
    prioridade: 'alta', canal: 'email', municipe_nome: 'Mariana Godinho (fictícia)', municipe_contacto: 'mariana.godinho@exemplo.example',
    origem: 'SGQR', criada_por: '5021', dia: -16, hora: '10:15',
    passos: [
      { min: 20, acao: 'encaminhar', por: '5021', para: 'SCQAAPARU', mensagem: 'Reclamação sobre a qualidade da água.' },
      { min: 120, acao: 'enviar_equipa', por: '5001', pessoas: ['5091', '5090'], instrucoes: 'Recolher amostras na torneira e no marco de água da rua.' },
      { min: 200, acao: 'progresso', por: '5091', estado: 'a_caminho' },
      { min: 201, acao: 'progresso', por: '5090', estado: 'a_caminho' },
      { min: 250, acao: 'progresso', por: '5091', estado: 'no_local' },
      { min: 251, acao: 'progresso', por: '5090', estado: 'no_local' },
      { min: 300, acao: 'progresso', por: '5091', estado: 'concluido', mensagem: 'Amostras recolhidas; feita descarga no marco de água.' },
      { min: 2900, acao: 'progresso', por: '5090', estado: 'concluido',
        mensagem: 'Análises conformes (Decreto-Lei n.º 69/2023). Cor causada por sedimentos depois de uma reparação na rede; resolvida com a descarga.' },
      { min: 3000, acao: 'encerrar', por: '5001',
        resposta: 'Exma. Senhora, os SMAS recolheram amostras na sua torneira e na rede e as análises cumprem os valores legais. A cor resultou ' +
          'de sedimentos depois de uma reparação na rede e foi eliminada com uma descarga. A água pode ser consumida normalmente.' }
    ]
  },

  // 39. → encerrada (UMGE): transportes escolares — resolvido sem equipa no terreno
  {
    tipo: 'queixa', categoria: 'Transportes escolares',
    assunto: 'Autocarro escolar não passou na paragem de Faias',
    descricao: 'Pelo segundo dia seguido o autocarro escolar não passou na paragem de Faias às 07:40. Os miúdos ficaram à espera e ' +
      'chegaram atrasados à escola em Pegões.',
    morada: 'Avenida da Igreja, Faias', freguesia: PEGOES, latitude: 38.6916, longitude: -8.7518,
    prioridade: 'alta', canal: 'telefone', municipe_nome: 'Sílvia Rato (fictícia)', municipe_contacto: 'Tlm. 9xx xxx 363 (fictício)',
    origem: 'GM', criada_por: '1104', dia: -14, hora: '08:20',
    passos: [
      { min: 15, acao: 'encaminhar', por: '1104', para: 'UMGE' },
      { min: 90, acao: 'informar_estado', por: '3030', estado: 'em_curso',
        mensagem: 'Contactado o operador: o motorista alterou o percurso por causa das obras na EN4. Percurso corrigido a partir de amanhã.' },
      { min: 1500, acao: 'encerrar', por: '3030',
        resposta: 'Exma. Senhora, pedimos desculpa pelo incómodo. O operador de transporte alterou o percurso por causa das obras na EN4 ' +
          'sem garantir a paragem de Faias. O percurso foi corrigido e o horário das 07:40 está a ser cumprido. Com os melhores cumprimentos.' }
    ]
  },

  // 40. → encerrada (UMA): reclamação sobre o próprio atendimento
  {
    tipo: 'queixa', categoria: 'Atendimento ou tempo de espera nos serviços municipais',
    assunto: 'Mais de uma hora à espera no atendimento',
    descricao: 'Fui tratar de um requerimento ao atendimento da Câmara e esperei mais de uma hora com a senha na mão. Só havia um balcão ' +
      'aberto e ninguém dava informações.',
    morada: 'Rua Manuel Neves Nunes de Almeida (Paços do Concelho)', freguesia: MONTIJO, latitude: 38.7049, longitude: -8.9756,
    prioridade: 'normal', canal: 'portal_queixa', municipe_nome: 'Tiago Santos (fictício)', municipe_contacto: 'tiago.santos@exemplo.example',
    origem: 'GM', criada_por: '1103', dia: -10, hora: '13:00',
    passos: [
      { min: 30, acao: 'encaminhar', por: '1103', para: 'UMA' },
      { min: 1400, acao: 'encerrar', por: '1120',
        resposta: 'Exmo. Senhor, lamentamos o tempo de espera. Nesse dia o atendimento funcionou com menos trabalhadores por motivo de ' +
          'formação. Reorganizámos os turnos para manter sempre dois balcões abertos e passámos a disponibilizar marcação prévia online. ' +
          'Com os melhores cumprimentos.' }
    ]
  },

  // 41. → resolvida (UMSEA): visita domiciliária feita, aguarda encerramento
  {
    tipo: 'queixa', categoria: 'Pessoa idosa isolada ou em risco',
    assunto: 'Vizinha idosa sozinha e sem sair de casa há dias',
    descricao: 'A minha vizinha tem quase 90 anos e vive sozinha. Há uns dias que não a vejo sair nem abrir as janelas e não atende o ' +
      'telefone. Os filhos estão no estrangeiro.',
    morada: 'Rua do Castelo, Canha', freguesia: CANHA, latitude: 38.7674, longitude: -8.6266,
    prioridade: 'alta', canal: 'telefone', municipe_nome: 'Clementina Raposo (fictícia)', municipe_contacto: 'Tlm. 9xx xxx 474 (fictício)',
    origem: 'GM', criada_por: '1104', dia: -3, hora: '15:00',
    passos: [
      { min: 10, acao: 'encaminhar', por: '1104', para: 'UMSEA' },
      { min: 40, acao: 'enviar_equipa', por: '6050', pessoas: ['6051'], instrucoes: 'Visita domiciliária; articular com o centro de saúde de Canha e com a Junta.' },
      { min: 1400, acao: 'progresso', por: '6051', estado: 'a_caminho' },
      { min: 1450, acao: 'progresso', por: '6051', estado: 'no_local' },
      { min: 1530, acao: 'progresso', por: '6051', estado: 'concluido',
        mensagem: 'Senhora de 87 anos, sozinha mas sem perigo imediato. Sinalizada ao apoio domiciliário da IPSS local e à teleassistência.' }
    ]
  },

  // 42. → resolvida (UMS)
  {
    tipo: 'queixa', categoria: 'Rega avariada ou fuga de água em jardim',
    assunto: 'Aspersor partido a regar a estrada',
    descricao: 'No canteiro central da avenida há um aspersor partido que deita água para a estrada todas as manhãs. É um desperdício ' +
      'de água e a estrada fica escorregadia.',
    morada: 'Avenida Maestro Jorge Peixinho', freguesia: MONTIJO, latitude: 38.7126, longitude: -8.9688,
    prioridade: 'normal', canal: 'portal_queixa', municipe_nome: 'Nuno Gaspar (fictício)', municipe_contacto: 'nuno.gaspar@exemplo.example',
    origem: 'GM', criada_por: '1101', dia: -2, hora: '08:30',
    passos: [
      { min: 20, acao: 'encaminhar', por: '1101', para: 'UMS' },
      { min: 120, acao: 'enviar_equipa', por: '8010', pessoas: ['8017'], instrucoes: 'Substituir o aspersor e verificar o setor de rega.' },
      { min: 1450, acao: 'progresso', por: '8017', estado: 'a_caminho' },
      { min: 1470, acao: 'progresso', por: '8017', estado: 'no_local' },
      { min: 1530, acao: 'progresso', por: '8017', estado: 'concluido', mensagem: 'Aspersor substituído e programação da rega ajustada.' }
    ]
  },

  // 43. → encerrada (UMEC)
  {
    tipo: 'queixa', categoria: 'Equipamentos culturais (Cinema-Teatro, Galeria, Casa da Música)',
    assunto: 'Elevador do Cinema-Teatro avariado num espetáculo',
    descricao: 'Fui ao espetáculo de sábado com o meu pai, que anda de canadianas, e o elevador estava avariado. Teve de subir as escadas ' +
      'com a ajuda de dois funcionários. Ninguém nos avisou na compra do bilhete.',
    morada: 'Rua Joaquim de Almeida (Cinema-Teatro Joaquim d\'Almeida)', freguesia: MONTIJO, latitude: 38.7059, longitude: -8.9704,
    prioridade: 'normal', canal: 'livro_reclamacoes', municipe_nome: 'Andreia Vaz (fictícia)', municipe_contacto: 'Tlm. 9xx xxx 585 (fictício)',
    origem: 'UMA', criada_por: '1125', dia: -25, hora: '10:00',
    passos: [
      { min: 30, acao: 'encaminhar', por: '1125', para: 'UMEC', mensagem: 'Livro de Reclamações: resposta no prazo de 15 dias.' },
      { min: 200, acao: 'informar_estado', por: '4030', estado: 'em_curso', mensagem: 'Pedida intervenção urgente à empresa de manutenção do elevador.' },
      { min: 5800, acao: 'encerrar', por: '4030',
        resposta: 'Exma. Senhora, lamentamos o sucedido. O elevador do Cinema-Teatro Joaquim d\'Almeida foi reparado pela empresa de ' +
          'manutenção nessa semana. Passámos a informar na bilheteira e no sítio do município sempre que haja limitações de acessibilidade. ' +
          'Com os melhores cumprimentos.' }
    ]
  },

  // 44. → arquivada (GM): participação duplicada
  {
    tipo: 'queixa', categoria: 'Iluminação pública avariada',
    assunto: 'Rua Bulhão Pato sem luz à noite',
    descricao: 'A Rua Bulhão Pato está às escuras há vários dias. É perigoso.',
    morada: 'Rua Bulhão Pato', freguesia: MONTIJO, latitude: 38.705, longitude: -8.9717,
    prioridade: 'normal', canal: 'portal_queixa', municipe_nome: 'Rosa Monteiro (fictícia)', municipe_contacto: 'rosa.monteiro@exemplo.example',
    origem: 'GM', criada_por: '1102', dia: -11, hora: '18:40',
    passos: [
      { min: 900, acao: 'arquivar', por: '1102',
        motivo: 'Participação duplicada: a mesma avaria já tinha sido registada no atendimento e encaminhada para a UMOM. A munícipe foi informada do número do processo principal.' }
    ]
  },

  // 45. → encerrada (UMS)
  {
    tipo: 'queixa', categoria: 'Parque infantil danificado ou inseguro',
    assunto: 'Escorrega partido no parque infantil',
    descricao: 'O escorrega do parque infantil junto às piscinas tem a rampa rachada com uma ponta de plástico afiada. As crianças ' +
      'continuam a usá-lo porque não há nenhum aviso.',
    morada: 'Rua das Piscinas, Pegões-Gare', freguesia: PEGOES, latitude: 38.6662, longitude: -8.6188,
    prioridade: 'alta', canal: 'portal_queixa', municipe_nome: 'Filomena Courinha (fictícia)', municipe_contacto: 'Tlm. 9xx xxx 696 (fictício)',
    origem: 'GM', criada_por: '1102', dia: -18, hora: '17:30',
    passos: [
      { min: 900, acao: 'encaminhar', por: '1102', para: 'UMS' },
      { min: 960, acao: 'enviar_equipa', por: '8010', pessoas: ['8013'], instrucoes: 'Interditar o equipamento de imediato e avaliar a reparação.' },
      { min: 1020, acao: 'progresso', por: '8013', estado: 'a_caminho' },
      { min: 1080, acao: 'progresso', por: '8013', estado: 'no_local' },
      { min: 1120, acao: 'progresso', por: '8013', estado: 'concluido', mensagem: 'Escorrega interditado e desmontado; rampa nova encomendada ao fornecedor.' },
      { min: 2600, acao: 'encerrar', por: '8010',
        resposta: 'Exma. Senhora, o escorrega danificado foi interditado e retirado no próprio dia. A rampa de substituição já foi encomendada ' +
          'e o equipamento será reinstalado depois da inspeção de segurança. Agradecemos o seu alerta.' }
    ]
  },

  // 46. → encerrada (UMFC): deteção interna da fiscalização
  {
    tipo: 'interna', categoria: 'Obra sem licença ou com incumprimentos',
    assunto: 'Construção de anexo sem licença num logradouro',
    descricao: 'Detetado em ronda da fiscalização: construção de um anexo em blocos com cerca de 25 m² no logradouro, sem aviso de obra afixado.',
    morada: 'Estrada da Figueira da Vergonha, Afonsoeiro', freguesia: MONTIJO, latitude: 38.7049, longitude: -8.9352,
    prioridade: 'normal', canal: 'interno', origem: 'UMFC', criada_por: '1010', dia: -9, hora: '09:30',
    passos: [
      { min: 20, acao: 'enviar_equipa', por: '1010', pessoas: ['1012'], instrucoes: 'Confirmar se existe comunicação prévia e levantar auto, se for o caso.' },
      { min: 90, acao: 'progresso', por: '1012', estado: 'no_local' },
      { min: 180, acao: 'progresso', por: '1012', estado: 'concluido',
        mensagem: 'Sem comunicação prévia. Auto de notícia levantado e proprietário notificado para legalização (art. 102.º-A do RJUE).' },
      { min: 1500, acao: 'encerrar', por: '1010', mensagem: 'Processo de legalização acompanhado pela UMAU.' }
    ]
  },

  // 47. → encerrada (GTF): fumo de queima — queima comunicada, sem infração
  {
    tipo: 'queixa', categoria: 'Queima ou queimada sem autorização / fumo',
    assunto: 'Fumo de queimada junto ao pinhal',
    descricao: 'Está a sair muito fumo de uma queimada num terreno junto ao pinhal, à beira da EN4. Não sei se é permitido nesta altura do ano.',
    morada: 'Estrada Nacional 4, Faias', freguesia: PEGOES, latitude: 38.6905, longitude: -8.747,
    prioridade: 'alta', canal: 'telefone', municipe_nome: 'Gilberto Mendes (fictício)', municipe_contacto: 'Tlm. 9xx xxx 707 (fictício)',
    origem: 'UMA', criada_por: '1123', dia: -4, hora: '16:30',
    passos: [
      { min: 10, acao: 'encaminhar', por: '1123', para: 'GTF' },
      { min: 25, acao: 'enviar_equipa', por: '9500', pessoas: ['9501'], instrucoes: 'Verificar no local e na plataforma de queimas do ICNF.' },
      { min: 30, acao: 'progresso', por: '9501', estado: 'a_caminho' },
      { min: 70, acao: 'progresso', por: '9501', estado: 'no_local' },
      { min: 100, acao: 'progresso', por: '9501', estado: 'concluido',
        mensagem: 'Queima de sobrantes agrícolas comunicada na plataforma do ICNF; perigo de incêndio reduzido. Sem infração; proprietário sensibilizado.' },
      { min: 1500, acao: 'encerrar', por: '9500',
        resposta: 'Exmo. Senhor, a técnica do Gabinete Técnico Florestal verificou que se tratava de uma queima de sobrantes agrícolas ' +
          'devidamente comunicada e feita com perigo de incêndio reduzido, pelo que não houve infração. Agradecemos a sua atenção.' }
    ]
  },

  // 48. → atribuida (UMOM): REABERTA — o candeeiro voltou a apagar-se
  {
    tipo: 'queixa', categoria: 'Iluminação pública avariada',
    assunto: 'Candeeiro apagado à porta do prédio',
    descricao: 'O candeeiro em frente ao meu prédio está apagado e a entrada fica às escuras. Os moradores mais velhos têm medo de sair à noite.',
    morada: 'Rua Conde Paço Vieira', freguesia: MONTIJO, latitude: 38.704, longitude: -8.9748,
    prioridade: 'normal', canal: 'telefone', municipe_nome: 'Fernanda Valente (fictícia)', municipe_contacto: 'Tlm. 9xx xxx 818 (fictício)',
    origem: 'GM', criada_por: '1104', dia: -16, hora: '11:20',
    passos: [
      { min: 15, acao: 'encaminhar', por: '1104', para: 'UMOM' },
      { min: 120, acao: 'enviar_equipa', por: '8030', pessoas: ['8032'], instrucoes: 'Verificar a luminária.' },
      { min: 1450, acao: 'progresso', por: '8032', estado: 'a_caminho' },
      { min: 1470, acao: 'progresso', por: '8032', estado: 'no_local' },
      { min: 1500, acao: 'progresso', por: '8032', estado: 'concluido', mensagem: 'Substituída a fonte de alimentação (driver) da luminária LED.' },
      { min: 1600, acao: 'encerrar', por: '8030',
        resposta: 'Exma. Senhora, a luminária da Rua Conde Paço Vieira foi reparada (substituição da fonte de alimentação). Agradecemos a sua participação.' },
      { min: 8700, acao: 'reabrir', por: '8030',
        motivo: 'A munícipe informou que o candeeiro voltou a apagar-se ao fim de poucos dias. Possível avaria no cabo subterrâneo.' },
      { min: 8760, acao: 'enviar_equipa', por: '8030', pessoas: ['8033', '8032'],
        instrucoes: 'Testar o cabo de alimentação com o detetor de defeitos; se a avaria for na rede, comunicar à E-Redes.' }
    ]
  },

  // ===================================================================
  // VISTORIAS A OBRAS (criadas pelo módulo de obras, já «atribuidas»)
  // ===================================================================

  // V1. → atribuida (UMAU): vistoria AMANHÃ com os engenheiros 7011 e 7012 e a arquiteta 7014
  {
    tipo: 'vistoria', obra: 'PROC-96/2026', tipo_vistoria: 'vistoria_utilizacao',
    data_agendada_dia: 1, data_agendada_hora: '10:00',
    origem: 'UMAU', criada_por: '7010', dia: -2, hora: '16:30',
    pessoas: ['7011', '7012', '7014'],
    instrucoes: 'Comissão de 3 técnicos (art. 65.º do RJUE): verificar a exaustão de fumos da cozinha e a conformidade das obras de adaptação. ' +
      'Levar o projeto de especialidades.',
    passos: []
  },

  // V2. → atribuida (UMOM): receção provisória do parque infantil
  {
    tipo: 'vistoria', obra: 'EMP-19/2026', tipo_vistoria: 'rececao_provisoria',
    data_agendada_dia: 5, data_agendada_hora: '10:30',
    origem: 'UMOM', criada_por: '8030', dia: -1, hora: '11:00',
    pessoas: ['8031', '8037'],
    instrucoes: 'Convocatória enviada ao empreiteiro e à UMS (unidade utilizadora). Verificar os certificados dos equipamentos e o piso amortecedor.',
    passos: []
  },

  // V3. → atribuida (DTRAS): receção provisória da obra de coletores dos SMAS
  {
    tipo: 'vistoria', obra: 'SMAS-04/2025', tipo_vistoria: 'rececao_provisoria',
    data_agendada_dia: 2, data_agendada_hora: '09:30',
    origem: 'DTRAS', criada_por: '5001', dia: -4, hora: '10:00',
    pessoas: ['5100', '5004'],
    instrucoes: 'Inspeção vídeo do coletor e verificação da reposição dos pavimentos, com a presença do empreiteiro.',
    passos: []
  },

  // V4. → encerrada (UMOM): vistoria feita e APROVADA → a obra EMP-27/2025 passa a «rececao_provisoria»
  {
    tipo: 'vistoria', obra: 'EMP-27/2025', tipo_vistoria: 'rececao_provisoria',
    data_agendada_dia: -8, data_agendada_hora: '10:00',
    origem: 'UMOM', criada_por: '8030', dia: -14, hora: '09:00',
    pessoas: ['8031', '8033'],
    instrucoes: 'Convocar o empreiteiro, o coordenador de segurança e a UMEE (unidade utilizadora).',
    passos: [
      { min: 8580, acao: 'progresso', por: '8031', estado: 'a_caminho' },
      { min: 8582, acao: 'progresso', por: '8033', estado: 'a_caminho' },
      { min: 8700, acao: 'progresso', por: '8031', estado: 'no_local' },
      { min: 8702, acao: 'progresso', por: '8033', estado: 'no_local' },
      { min: 8810, acao: 'progresso', por: '8033', estado: 'concluido', resultado_vistoria: 'aprovada',
        mensagem: 'Instalações elétricas e ventilação dos balneários conformes.' },
      { min: 8820, acao: 'progresso', por: '8031', estado: 'concluido', resultado_vistoria: 'aprovada',
        mensagem: 'Obra em condições de ser recebida. Auto de receção provisória lavrado; prazo de garantia a contar desta data.' },
      { min: 9000, acao: 'encerrar', por: '8030', mensagem: 'Auto de receção provisória assinado e enviado à DGFP.' }
    ]
  }
];
