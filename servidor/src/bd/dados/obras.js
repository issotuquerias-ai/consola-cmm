// =====================================================================
// Dados de demonstração — pessoas fictícias; estrutura e locais reais.
// Obras do concelho: empreitadas municipais (CCP), obras particulares e
// loteamentos (RJUE) e obras de redes dos SMAS. Designações e locais
// inspirados no PPI/GOP do Município; estados, percentagens, valores e
// empresas são FICTÍCIOS.
//   inicio / fim_previsto / conclusao / historico[].dia → dias relativos ao
//   dia da semente (negativo = passado); null = ainda sem data
//   tecnico / por → número mecanográfico
//   valor → euros sem IVA (preço contratual, preço base ou estimativa)
// Nota: a obra EMP-27/2025 entra como «aguarda_vistoria»; a vistoria de
// receção provisória dos cenários (ocorrencias.js) é aprovada e o motor
// passa-a automaticamente a «rececao_provisoria» (em garantia).
// =====================================================================
export const obras = [
  // -------------------------------------------------------------------
  // Empreitadas municipais (UMOM / DOSUAQV)
  // -------------------------------------------------------------------
  {
    codigo: 'EMP-41/2025', designacao: 'Requalificação da Avenida dos Pescadores — 2.ª fase',
    tipo: 'empreitada', estado: 'em_curso',
    descricao: 'Renovação de pavimentos e passeios, mobiliário urbano e iluminação LED entre o Cais das Faluas e o Edifício dos Serviços Técnicos. Concurso público, processo F-41/2025.',
    morada: 'Avenida dos Pescadores', freguesia: 'União das Freguesias de Montijo e Afonsoeiro',
    latitude: 38.7067, longitude: -8.9776, entidade: 'Construções Tejo Sul, Lda. (fictícia)', valor: 1186450, percentagem: 58,
    inicio: -214, fim_previsto: 86, conclusao: null, unidade: 'UMOM', tecnico: '8031',
    historico: [
      { dia: -263, por: '8030', estado: 'licenciada', percentagem: 0, mensagem: 'Contrato celebrado; submetido a visto do Tribunal de Contas.' },
      { dia: -228, por: '8030', estado: 'licenciada', percentagem: 0, mensagem: 'Visto do Tribunal de Contas concedido. Plano de Segurança e Saúde aprovado.' },
      { dia: -214, por: '8031', estado: 'em_curso', percentagem: 0, mensagem: 'Auto de consignação assinado. Prazo de execução: 300 dias.' },
      { dia: -96, por: '8031', estado: 'em_curso', percentagem: 31, mensagem: 'Concluída a substituição das redes enterradas no troço norte.' },
      { dia: -5, por: '8031', estado: 'em_curso', percentagem: 58, mensagem: 'Auto de medição n.º 7 aprovado. Pavimentação do troço central em curso.' }
    ]
  },
  {
    codigo: 'EMP-09/2026', designacao: 'Beneficiação da cobertura e das instalações sanitárias do Mercado Municipal',
    tipo: 'empreitada', estado: 'suspensa',
    descricao: 'Substituição da cobertura e remodelação das instalações sanitárias do Mercado Municipal do Montijo (edifício de 1957). Suspensão parcial para estudo de patologia na estrutura metálica.',
    morada: 'Praça Gomes Freire de Andrade', freguesia: 'União das Freguesias de Montijo e Afonsoeiro',
    latitude: 38.7062, longitude: -8.9762, entidade: 'Reabilita Sado — Engenharia e Construção, Lda. (fictícia)', valor: 356200, percentagem: 41,
    inicio: -159, fim_previsto: 21, conclusao: null, unidade: 'UMOM', tecnico: '8037',
    historico: [
      { dia: -159, por: '8037', estado: 'em_curso', percentagem: 0, mensagem: 'Auto de consignação. Prazo de execução: 180 dias.' },
      { dia: -60, por: '8037', estado: 'em_curso', percentagem: 33, mensagem: 'Instalações sanitárias concluídas; início dos trabalhos na cobertura.' },
      { dia: -25, por: '8000', estado: 'suspensa', percentagem: 41, mensagem: 'Suspensão parcial (art. 365.º do CCP): corrosão na estrutura metálica da cobertura; aguarda estudo de reforço.' }
    ]
  },
  {
    codigo: 'EMP-31/2026', designacao: 'Pavimentação e drenagem pluvial de arruamentos — Santo Isidro de Pegões',
    tipo: 'empreitada', estado: 'licenciada',
    descricao: 'Pavimentação betuminosa e rede de drenagem pluvial de arruamentos de Santo Isidro de Pegões. Contrato celebrado; PSS em validação pelo coordenador de segurança.',
    morada: 'Avenida Rovisco Pais, Santo Isidro de Pegões', freguesia: 'União das Freguesias de Pegões',
    latitude: 38.6848, longitude: -8.6662, entidade: 'Alentejo Vias, S.A. (fictícia)', valor: 412300, percentagem: 0,
    inicio: 10, fim_previsto: 160, conclusao: null, unidade: 'UMOM', tecnico: '8037',
    historico: [
      { dia: -150, por: '8037', estado: 'em_projeto', percentagem: 0, mensagem: 'Projeto de execução concluído e aprovado.' },
      { dia: -95, por: '8030', estado: 'em_contratacao', percentagem: 0, mensagem: 'Decisão de contratar; concurso público lançado (F-31/2026).' },
      { dia: -18, por: '8030', estado: 'licenciada', percentagem: 0, mensagem: 'Contrato celebrado. Consignação agendada após aprovação do PSS.' }
    ]
  },
  {
    codigo: 'EMP-38/2026', designacao: 'Rotunda e reperfilamento do acesso à Zona Industrial do Pau Queimado',
    tipo: 'empreitada', estado: 'em_contratacao',
    descricao: 'Construção de rotunda e reperfilamento da Estrada do Pau Queimado no acesso à zona industrial. Concurso público em fase de análise de propostas; sujeito a visto do Tribunal de Contas.',
    morada: 'Estrada do Pau Queimado', freguesia: 'União das Freguesias de Montijo e Afonsoeiro',
    latitude: 38.6947, longitude: -8.9489, entidade: null, valor: 890000, percentagem: 0,
    inicio: null, fim_previsto: null, conclusao: null, unidade: 'UMOM', tecnico: '8037',
    historico: [
      { dia: -43, por: '8000', estado: 'em_contratacao', percentagem: 0, mensagem: 'Anúncio do concurso publicado (preço base 890 000 €).' },
      { dia: -11, por: '8037', estado: 'em_contratacao', percentagem: 0, mensagem: 'Abertura das propostas: 4 concorrentes. Júri em análise.' }
    ]
  },
  {
    codigo: 'EMP-12/2026', designacao: 'Requalificação do espaço público do centro de Canha',
    tipo: 'empreitada', estado: 'em_projeto',
    descricao: 'Projeto de execução (externo) para o largo da igreja e arruamentos envolventes: pavimentos, acessibilidade, iluminação e arborização.',
    morada: 'Largo da Igreja, Canha', freguesia: 'Canha',
    latitude: 38.7678, longitude: -8.6244, entidade: 'Atelier Planalto — Arquitetura e Engenharia, Lda. (fictícia, projetista)', valor: 265000, percentagem: 0,
    inicio: null, fim_previsto: null, conclusao: null, unidade: 'UMOM', tecnico: '8037',
    historico: [
      { dia: -90, por: '8030', estado: 'em_projeto', percentagem: 0, mensagem: 'Adjudicado o projeto de execução. Levantamento topográfico pedido à UMPT-SIG.' },
      { dia: -20, por: '8037', estado: 'em_projeto', percentagem: 0, mensagem: 'Estudo prévio entregue; aguarda parecer dos SMAS sobre as redes.' }
    ]
  },
  {
    codigo: 'EMP-19/2026', designacao: 'Parque infantil inclusivo e zona de estadia — Jardim das Nascentes',
    tipo: 'empreitada', estado: 'aguarda_vistoria',
    descricao: 'Parque infantil com equipamentos inclusivos, piso amortecedor e zona de estadia junto à Casa da Música Jorge Peixinho. Consulta prévia F-19/2026; unidade utilizadora: UMS.',
    morada: 'Jardim das Nascentes, Avenida António Machado Mourão', freguesia: 'União das Freguesias de Montijo e Afonsoeiro',
    latitude: 38.7062, longitude: -8.959, entidade: 'Verde Lúdico — Espaços Exteriores, Lda. (fictícia)', valor: 128900, percentagem: 100,
    inicio: -131, fim_previsto: -11, conclusao: null, unidade: 'UMOM', tecnico: '8031',
    historico: [
      { dia: -131, por: '8031', estado: 'em_curso', percentagem: 0, mensagem: 'Auto de consignação. Prazo de execução: 120 dias.' },
      { dia: -50, por: '8031', estado: 'em_curso', percentagem: 70, mensagem: 'Equipamentos instalados; falta o piso amortecedor.' },
      { dia: -10, por: '8031', estado: 'aguarda_vistoria', percentagem: 100, mensagem: 'O empreiteiro comunicou a conclusão e pediu a vistoria de receção provisória.' }
    ]
  },
  {
    codigo: 'EMP-07/2021', designacao: 'Substituição da iluminação pública por tecnologia LED — Bairro do Esteval',
    tipo: 'empreitada', estado: 'concluida',
    descricao: 'Substituição de 412 luminárias por tecnologia LED no Bairro do Esteval. Receção definitiva e cauções libertadas.',
    morada: 'Rua Dr. Francisco Sá Carneiro, Bairro do Esteval', freguesia: 'União das Freguesias de Montijo e Afonsoeiro',
    latitude: 38.715, longitude: -8.964, entidade: 'Lumitejo — Instalações Elétricas, Lda. (fictícia)', valor: 264900, percentagem: 100,
    inicio: -2010, fim_previsto: -1940, conclusao: -94, unidade: 'UMOM', tecnico: '8033',
    historico: [
      { dia: -2010, por: '8033', estado: 'em_curso', percentagem: 0, mensagem: 'Auto de consignação.' },
      { dia: -1944, por: '8033', estado: 'aguarda_vistoria', percentagem: 100, mensagem: 'Pedido de vistoria de receção provisória.' },
      { dia: -1943, por: '8030', estado: 'rececao_provisoria', percentagem: 100, mensagem: 'Auto de receção provisória assinado. Início do prazo de garantia.' },
      { dia: -102, por: '8033', estado: 'aguarda_vistoria', percentagem: 100, mensagem: 'Fim do prazo de garantia dos equipamentos: vistoria de receção definitiva agendada.' },
      { dia: -94, por: '8030', estado: 'concluida', percentagem: 100, mensagem: 'Auto de receção definitiva. Cauções libertadas.' }
    ]
  },
  {
    codigo: 'EMP-22/2025', designacao: 'Remoção de coberturas em fibrocimento e isolamento térmico — EB do Afonsoeiro',
    tipo: 'empreitada', estado: 'rececao_provisoria',
    descricao: 'Remoção de coberturas com fibrocimento e reforço do isolamento térmico da escola básica. Unidade utilizadora: DE/UMEE.',
    morada: 'Rua de Moçambique, Afonsoeiro', freguesia: 'União das Freguesias de Montijo e Afonsoeiro',
    latitude: 38.6984, longitude: -8.9521, entidade: 'Coberturas Seguras do Sul, Lda. (fictícia)', valor: 138600, percentagem: 100,
    inicio: -474, fim_previsto: -399, conclusao: null, unidade: 'UMOM', tecnico: '8031',
    historico: [
      { dia: -474, por: '8031', estado: 'em_curso', percentagem: 0, mensagem: 'Consignação durante as férias escolares. Prazo: 75 dias.' },
      { dia: -397, por: '8031', estado: 'aguarda_vistoria', percentagem: 100, mensagem: 'Trabalhos concluídos; pedido de vistoria.' },
      { dia: -393, por: '8030', estado: 'rececao_provisoria', percentagem: 100, mensagem: 'Vistoria aprovada com reservas (remates de caleiras). Auto de receção provisória.' }
    ]
  },
  {
    codigo: 'EMP-27/2025', designacao: 'Reformulação dos antigos balneários da EB de Pegões',
    tipo: 'empreitada', estado: 'aguarda_vistoria',
    descricao: 'Reformulação dos balneários e instalações sanitárias da escola básica de Pegões. Unidade utilizadora: DE/UMEE.',
    morada: 'Rua Humberto Cardoso, Pegões', freguesia: 'União das Freguesias de Pegões',
    latitude: 38.6787, longitude: -8.6066, entidade: 'Obras Planície, Lda. (fictícia)', valor: 138550, percentagem: 100,
    inicio: -120, fim_previsto: -20, conclusao: null, unidade: 'UMOM', tecnico: '8031',
    historico: [
      { dia: -120, por: '8031', estado: 'em_curso', percentagem: 0, mensagem: 'Auto de consignação. Prazo: 90 dias.' },
      { dia: -45, por: '8031', estado: 'em_curso', percentagem: 80, mensagem: 'Atraso na entrega das loiças sanitárias; prorrogação de 10 dias aceite.' },
      { dia: -16, por: '8031', estado: 'aguarda_vistoria', percentagem: 100, mensagem: 'Conclusão comunicada pelo empreiteiro; pedido de vistoria de receção provisória.' }
    ]
  },
  {
    codigo: 'EMP-15/2025', designacao: 'Repavimentação da Estrada do Seixalinho',
    tipo: 'empreitada', estado: 'em_curso',
    descricao: 'Fresagem e repavimentação da Estrada do Seixalinho entre a rotunda do Ecocentro e o Terminal Fluvial, com nova sinalização horizontal.',
    morada: 'Estrada do Seixalinho', freguesia: 'União das Freguesias de Montijo e Afonsoeiro',
    latitude: 38.7065, longitude: -9.0032, entidade: 'Asfaltos da Margem Sul, Lda. (fictícia)', valor: 1420000, percentagem: 78,
    inicio: -175, fim_previsto: -5, conclusao: null, unidade: 'UMOM', tecnico: '8031',
    historico: [
      { dia: -175, por: '8031', estado: 'em_curso', percentagem: 0, mensagem: 'Auto de consignação. Prazo de execução: 170 dias.' },
      { dia: -70, por: '8031', estado: 'em_curso', percentagem: 52, mensagem: 'Troço 1 concluído. Trabalho noturno junto ao terminal fluvial.' },
      { dia: -4, por: '8031', estado: 'em_curso', percentagem: 78, mensagem: 'Prazo ultrapassado; empreiteiro notificado para apresentar plano de recuperação (sanção por atraso, art. 403.º do CCP).' }
    ]
  },

  // -------------------------------------------------------------------
  // Obras particulares e loteamentos (RJUE) — UMAU / DPTU; fiscalização UMFC
  // -------------------------------------------------------------------
  {
    codigo: 'PROC-118/2025', designacao: 'Edifício de habitação coletiva (12 fogos e 2 frações comerciais) — Rua Almirante Cândido dos Reis',
    tipo: 'particular', estado: 'em_curso',
    descricao: 'Licença de obras de construção. Estrutura em betão armado concluída até ao 2.º piso. Percentagem estimada pela fiscalização.',
    morada: 'Rua Almirante Cândido dos Reis', freguesia: 'União das Freguesias de Montijo e Afonsoeiro',
    latitude: 38.7061, longitude: -8.973, entidade: 'Sociedade Imobiliária Ribeirinha, S.A. (fictícia)', valor: 1450000, percentagem: 35,
    inicio: -271, fim_previsto: 460, conclusao: null, unidade: 'UMAU', tecnico: '7015',
    historico: [
      { dia: -451, por: '7014', estado: 'em_apreciacao', percentagem: 0, mensagem: 'Pedido de licença submetido; saneamento liminar sem pedido de aperfeiçoamento.' },
      { dia: -324, por: '7010', estado: 'licenciada', percentagem: 0, mensagem: 'Licença deferida; taxas pagas (título emitido).' },
      { dia: -271, por: '7015', estado: 'em_curso', percentagem: 0, mensagem: 'Início dos trabalhos comunicado (art. 80.º-A do RJUE).' },
      { dia: -23, por: '7015', estado: 'em_curso', percentagem: 35, mensagem: 'Inspeção da fiscalização: obra conforme ao projeto aprovado.' }
    ]
  },
  {
    codigo: 'PROC-207/2025', designacao: 'Armazém logístico e escritórios — Zona Industrial do Pau Queimado',
    tipo: 'particular', estado: 'embargada',
    descricao: 'Embargo parcial por despacho do Presidente: mezanino de 640 m² não licenciado e implantação alterada. Dono da obra notificado para legalização (art. 102.º-A do RJUE).',
    morada: 'Estrada do Pau Queimado, Zona Industrial', freguesia: 'União das Freguesias de Montijo e Afonsoeiro',
    latitude: 38.696, longitude: -8.944, entidade: 'LogiTejo Armazenagem, S.A. (fictícia)', valor: 2300000, percentagem: 55,
    inicio: -341, fim_previsto: 120, conclusao: null, unidade: 'UMFC', tecnico: '1012',
    historico: [
      { dia: -361, por: '7010', estado: 'licenciada', percentagem: 0, mensagem: 'Título emitido (licença de construção).' },
      { dia: -341, por: '1012', estado: 'em_curso', percentagem: 0, mensagem: 'Início dos trabalhos; acompanhamento pela fiscalização municipal.' },
      { dia: -16, por: '1012', estado: 'em_curso', percentagem: 55, mensagem: 'Auto de notícia: mezanino não previsto no projeto e implantação alterada.' },
      { dia: -10, por: '1010', estado: 'embargada', percentagem: 55, mensagem: 'Despacho de embargo parcial notificado ao dono da obra; pedido de corte de água aos SMAS.' }
    ]
  },
  {
    codigo: 'PROC-96/2026', designacao: 'Alteração de utilização de fração (comércio para restauração) — Praça da República',
    tipo: 'particular', estado: 'aguarda_vistoria',
    descricao: 'Comunicação prévia com prazo (art. 62.º-B do RJUE) com obras interiores de adaptação. Vistoria determinada pelo Presidente por dúvidas sobre a exaustão de fumos.',
    morada: 'Praça da República', freguesia: 'União das Freguesias de Montijo e Afonsoeiro',
    latitude: 38.706, longitude: -8.9746, entidade: 'Sabores do Cais, Unipessoal, Lda. (fictícia)', valor: 85000, percentagem: 100,
    inicio: -70, fim_previsto: -3, conclusao: null, unidade: 'UMAU', tecnico: '7014',
    historico: [
      { dia: -70, por: '7014', estado: 'em_curso', percentagem: 0, mensagem: 'Comunicação de início das obras interiores de adaptação.' },
      { dia: -9, por: '7014', estado: 'aguarda_vistoria', percentagem: 100, mensagem: 'Submetida a comunicação prévia com prazo para restauração.' },
      { dia: -3, por: '7010', estado: 'aguarda_vistoria', percentagem: 100, mensagem: 'Despacho a determinar a realização de vistoria (art. 64.º do RJUE), por uma comissão de 3 técnicos (art. 65.º do RJUE).' }
    ]
  },
  {
    codigo: 'PROC-31/2025', designacao: 'Moradia unifamiliar — Lote 7, Rua de Cabo Verde',
    tipo: 'particular', estado: 'concluida',
    descricao: 'Comunicação prévia em lote de loteamento. Comunicação prévia de utilização entregue com termo de responsabilidade do diretor de obra (art. 62.º-A do RJUE).',
    morada: 'Rua de Cabo Verde, Lote 7, Afonsoeiro', freguesia: 'União das Freguesias de Montijo e Afonsoeiro',
    latitude: 38.6995, longitude: -8.9535, entidade: 'Requerente particular (fictício)', valor: 228000, percentagem: 100,
    inicio: -551, fim_previsto: -20, conclusao: -8, unidade: 'UMAU', tecnico: '7012',
    historico: [
      { dia: -579, por: '7012', estado: 'licenciada', percentagem: 0, mensagem: 'Comunicação prévia admitida e taxas pagas.' },
      { dia: -551, por: '7012', estado: 'em_curso', percentagem: 0, mensagem: 'Início dos trabalhos.' },
      { dia: -15, por: '7012', estado: 'em_curso', percentagem: 100, mensagem: 'Obra concluída segundo o diretor de obra.' },
      { dia: -8, por: '7010', estado: 'concluida', percentagem: 100, mensagem: 'Comunicação prévia de utilização entregue; controlo sucessivo durante 1 ano.' }
    ]
  },
  {
    codigo: 'PROC-64/2024', designacao: 'Reabilitação de edifício para comércio e habitação — Rua Miguel Pais',
    tipo: 'particular', estado: 'concluida',
    descricao: 'Reabilitação de edifício antigo junto ao Cais dos Vapores (área de reabilitação urbana): 4 fogos e loja no rés-do-chão.',
    morada: 'Rua Miguel Pais', freguesia: 'União das Freguesias de Montijo e Afonsoeiro',
    latitude: 38.7036, longitude: -8.9758, entidade: 'Casa do Cais — Reabilitação Urbana, Lda. (fictícia)', valor: 610000, percentagem: 100,
    inicio: -560, fim_previsto: -60, conclusao: -41, unidade: 'UMAU', tecnico: '7011',
    historico: [
      { dia: -560, por: '7011', estado: 'em_curso', percentagem: 0, mensagem: 'Início dos trabalhos de reabilitação.' },
      { dia: -200, por: '7011', estado: 'em_curso', percentagem: 60, mensagem: 'Fachada recuperada com manutenção da cantaria original.' },
      { dia: -41, por: '7010', estado: 'concluida', percentagem: 100, mensagem: 'Utilização comunicada com termo de responsabilidade.' }
    ]
  },
  {
    codigo: 'PROC-142/2026', designacao: 'Ampliação de adega e armazém agrícola — Pegões',
    tipo: 'particular', estado: 'em_apreciacao',
    descricao: 'Licença de ampliação. Consulta à CCDR LVT (RAN/REN) e pareceres internos do GTF e dos SMAS em curso (silêncio = concordância ao fim de 20 dias).',
    morada: 'Avenida 25 de Abril (EN10), Pegões', freguesia: 'União das Freguesias de Pegões',
    latitude: 38.6773, longitude: -8.6343, entidade: 'Adega Cooperativa da Planície (fictícia)', valor: 890000, percentagem: 0,
    inicio: null, fim_previsto: null, conclusao: null, unidade: 'UMAU', tecnico: '7014',
    historico: [
      { dia: -53, por: '7013', estado: 'em_apreciacao', percentagem: 0, mensagem: 'Pedido submetido na plataforma; gestora do procedimento nomeada.' },
      { dia: -33, por: '7014', estado: 'em_apreciacao', percentagem: 0, mensagem: 'Saneamento concluído sem aperfeiçoamento.' },
      { dia: -15, por: '7014', estado: 'em_apreciacao', percentagem: 0, mensagem: 'Pedidos de parecer enviados à CCDR LVT, ao GTF e aos SMAS.' }
    ]
  },
  {
    codigo: 'PROC-388/2024', designacao: 'Construção de moradia — Rua do Pinhal do Gancho',
    tipo: 'particular', estado: 'arquivada',
    descricao: 'Licença caducada: a obra não se iniciou no prazo de 12 meses após o pagamento das taxas (art. 71.º do RJUE). Caducidade declarada após audiência prévia.',
    morada: 'Rua do Pinhal do Gancho, Sarilhos Grandes', freguesia: 'Sarilhos Grandes',
    latitude: 38.6674, longitude: -8.9677, entidade: 'Requerente particular (fictício)', valor: 195000, percentagem: 0,
    inicio: null, fim_previsto: null, conclusao: null, unidade: 'UMAU', tecnico: '7016',
    historico: [
      { dia: -690, por: '7010', estado: 'licenciada', percentagem: 0, mensagem: 'Licença deferida e taxas pagas.' },
      { dia: -110, por: '7016', estado: 'licenciada', percentagem: 0, mensagem: 'Audiência prévia: proposta de declaração de caducidade.' },
      { dia: -62, por: '7000', estado: 'arquivada', percentagem: 0, mensagem: 'Caducidade declarada pela Câmara Municipal. Processo arquivado.' }
    ]
  },
  {
    codigo: 'LOT-02/2025', designacao: 'Loteamento «Quinta das Oliveiras» — 22 lotes e obras de urbanização',
    tipo: 'loteamento', estado: 'em_curso',
    descricao: 'Licença de loteamento com obras de urbanização. Caução por garantia bancária reduzida após a execução das redes. Cedências para espaços verdes e equipamento.',
    morada: 'Rua dos Russos, Alto Estanqueiro', freguesia: 'União das Freguesias de Atalaia e Alto Estanqueiro-Jardia',
    latitude: 38.6805, longitude: -8.9297, entidade: 'Oliveiras do Tejo — Promoção Imobiliária, Lda. (fictícia)', valor: 684000, percentagem: 46,
    inicio: -250, fim_previsto: 296, conclusao: null, unidade: 'UMAU', tecnico: '7015',
    historico: [
      { dia: -346, por: '7010', estado: 'licenciada', percentagem: 0, mensagem: 'Loteamento deferido; título emitido com as cedências formalizadas.' },
      { dia: -250, por: '7015', estado: 'em_curso', percentagem: 0, mensagem: 'Início das obras de urbanização (prazo de 18 meses).' },
      { dia: -87, por: '7015', estado: 'em_curso', percentagem: 40, mensagem: 'Redes de água e saneamento executadas e verificadas pelos SMAS. Caução reduzida.' },
      { dia: -12, por: '7015', estado: 'em_curso', percentagem: 46, mensagem: 'Arruamentos em fase de base; passeios por executar.' }
    ]
  },
  {
    codigo: 'LOT-03/2019', designacao: 'Loteamento «Jardia Sul» — 14 lotes (obras de urbanização)',
    tipo: 'loteamento', estado: 'rececao_provisoria',
    descricao: 'Obras de urbanização recebidas provisoriamente pela Câmara (alvará de loteamento antigo n.º 3/2019). Prazo de garantia de 5 anos; caução remanescente de 10 %.',
    morada: 'Rua Principal, Jardia', freguesia: 'União das Freguesias de Atalaia e Alto Estanqueiro-Jardia',
    latitude: 38.6603, longitude: -8.9274, entidade: 'Jardia Sul — Urbanizações, Lda. (fictícia)', valor: 512000, percentagem: 100,
    inicio: -1500, fim_previsto: -900, conclusao: null, unidade: 'UMAU', tecnico: '7011',
    historico: [
      { dia: -1500, por: '7011', estado: 'em_curso', percentagem: 0, mensagem: 'Início das obras de urbanização.' },
      { dia: -893, por: '7011', estado: 'aguarda_vistoria', percentagem: 100, mensagem: 'Pedido de receção provisória das obras de urbanização.' },
      { dia: -871, por: '7000', estado: 'rececao_provisoria', percentagem: 100, mensagem: 'Vistoria aprovada com reservas (sinalização e 6 árvores). Receção provisória deliberada pela Câmara.' }
    ]
  },

  // -------------------------------------------------------------------
  // Obras de redes de água e saneamento (SMAS — DTRAS / SPORPASGC)
  // -------------------------------------------------------------------
  {
    codigo: 'SMAS-04/2025', designacao: 'Remodelação de coletores no Pocinho das Nascentes',
    tipo: 'rede_smas', estado: 'aguarda_vistoria',
    descricao: 'Substituição de 380 m de coletores de saneamento em fibrocimento por PVC corrugado e renovação de ramais domiciliários.',
    morada: 'Pocinho das Nascentes, Bairro da Vila das Nascentes', freguesia: 'União das Freguesias de Montijo e Afonsoeiro',
    latitude: 38.7052, longitude: -8.9608, entidade: 'Hidrorredes Montagens, Lda. (fictícia)', valor: 312000, percentagem: 100,
    inicio: -140, fim_previsto: -15, conclusao: null, unidade: 'SPORPASGC', tecnico: '5100',
    historico: [
      { dia: -140, por: '5100', estado: 'em_curso', percentagem: 0, mensagem: 'Auto de consignação.' },
      { dia: -60, por: '5100', estado: 'em_curso', percentagem: 65, mensagem: 'Coletor principal instalado; ensaios de estanquidade aprovados.' },
      { dia: -6, por: '5100', estado: 'aguarda_vistoria', percentagem: 100, mensagem: 'Repavimentação concluída; pedido de vistoria de receção provisória.' }
    ]
  },
  {
    codigo: 'SMAS-11/2025', designacao: 'Nova conduta adutora entre a captação F33 e o reservatório R11 — Pegões Velhos',
    tipo: 'rede_smas', estado: 'em_curso',
    descricao: 'Conduta adutora em PEAD DN200 entre a nova captação F33 e o reservatório elevado R11 (zona de abastecimento de Santo Isidro de Pegões).',
    morada: 'Santo Isidro de Pegões (Pegões Velhos)', freguesia: 'União das Freguesias de Pegões',
    latitude: 38.6854, longitude: -8.665, entidade: 'Hidrorredes Montagens, Lda. (fictícia)', valor: 455000, percentagem: 64,
    inicio: -150, fim_previsto: 40, conclusao: null, unidade: 'SPORPASGC', tecnico: '5101',
    historico: [
      { dia: -150, por: '5101', estado: 'em_curso', percentagem: 0, mensagem: 'Auto de consignação.' },
      { dia: -40, por: '5101', estado: 'em_curso', percentagem: 50, mensagem: 'Travessia da EN4 concluída com perfuração horizontal.' },
      { dia: -7, por: '5101', estado: 'em_curso', percentagem: 64, mensagem: 'Faltam a ligação ao R11 e a desinfeção da conduta.' }
    ]
  }
];
