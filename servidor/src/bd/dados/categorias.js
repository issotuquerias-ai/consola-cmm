// =====================================================================
// Dados de demonstração — pessoas fictícias; estrutura e locais reais.
// Categorias de queixa/ocorrência e a unidade que normalmente as resolve,
// segundo as atribuições do Regulamento n.º 308/2024 e do Regulamento
// Orgânico dos SMAS (tabela de mapeamento da pesquisa).
//   unidade           sigla da unidade sugerida na triagem
//   prioridade        prioridade sugerida (baixa | normal | alta | urgente)
//   entidade_externa  preenchido quando não é competência municipal
//                     (a triagem informa o munícipe e arquiva, ou acompanha)
// =====================================================================
export const categorias = [
  // --- Água e saneamento (SMAS) -----------------------------------------
  { grupo: 'Água e saneamento', nome: 'Rotura de conduta / fuga de água na via pública', unidade: 'DTRAS', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Água e saneamento', nome: 'Falta de água ou baixa pressão', unidade: 'DTRAS', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Água e saneamento', nome: 'Coletor de esgoto partido / abatimento', unidade: 'DTRAS', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Água e saneamento', nome: 'Esgoto entupido ou a transbordar', unidade: 'DTRAS', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Água e saneamento', nome: 'Tampa de caixa de visita partida ou em falta', unidade: 'DTRAS', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Água e saneamento', nome: 'Sarjeta ou sumidouro entupido / água acumulada na via', unidade: 'DTRAS', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Água e saneamento', nome: 'Maus cheiros da rede de saneamento', unidade: 'DTRAS', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Água e saneamento', nome: 'Qualidade da água (cor, cheiro ou sabor)', unidade: 'SCQAAPARU', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Água e saneamento', nome: 'Alarme em captação, reservatório ou estação elevatória', unidade: 'SECE', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Água e saneamento', nome: 'Contador, leituras ou faturação da água', unidade: 'SGCA', prioridade: 'baixa', entidade_externa: null },
  { grupo: 'Água e saneamento', nome: 'Pedido de limpeza de fossa sética', unidade: 'SGFS', prioridade: 'baixa', entidade_externa: null },

  // --- Vias e iluminação pública (UMOM) ---------------------------------
  { grupo: 'Vias e iluminação', nome: 'Buraco ou pavimento degradado na via', unidade: 'UMOM', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Vias e iluminação', nome: 'Calçada ou passeio levantado', unidade: 'UMOM', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Vias e iluminação', nome: 'Abatimento ou afundamento da via', unidade: 'UMOM', prioridade: 'urgente', entidade_externa: null },
  { grupo: 'Vias e iluminação', nome: 'Iluminação pública avariada', unidade: 'UMOM', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Vias e iluminação', nome: 'Coluna de iluminação caída ou cabos expostos', unidade: 'UMOM', prioridade: 'urgente', entidade_externa: null },
  { grupo: 'Vias e iluminação', nome: 'Barreira à acessibilidade (passeio obstruído, rampa em falta)', unidade: 'UMOM', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Vias e iluminação', nome: 'Pedido de novo ponto de luz', unidade: 'UMOM', prioridade: 'baixa', entidade_externa: null },

  // --- Limpeza urbana e resíduos (UMGO) ---------------------------------
  { grupo: 'Limpeza urbana e resíduos', nome: 'Contentor a transbordar / recolha não efetuada', unidade: 'UMGO', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Limpeza urbana e resíduos', nome: 'Contentor danificado ou em falta', unidade: 'UMGO', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Limpeza urbana e resíduos', nome: 'Recolha de monos e volumosos', unidade: 'UMGO', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Limpeza urbana e resíduos', nome: 'Depósito ilegal de entulho ou lixo', unidade: 'UMGO', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Limpeza urbana e resíduos', nome: 'Limpeza de rua insuficiente', unidade: 'UMGO', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Limpeza urbana e resíduos', nome: 'Ecoponto cheio ou danificado', unidade: null, prioridade: 'normal', entidade_externa: 'Amarsul (recolha seletiva)' },

  // --- Trânsito e sinalização (UMGO) ------------------------------------
  { grupo: 'Trânsito e sinalização', nome: 'Sinal de trânsito danificado ou em falta', unidade: 'UMGO', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Trânsito e sinalização', nome: 'Semáforo avariado', unidade: 'UMGO', prioridade: 'urgente', entidade_externa: null },
  { grupo: 'Trânsito e sinalização', nome: 'Marcas rodoviárias ou passadeira apagadas', unidade: 'UMGO', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Trânsito e sinalização', nome: 'Veículo abandonado na via pública', unidade: 'UMGO', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Trânsito e sinalização', nome: 'Pedido de lomba ou alteração de trânsito', unidade: 'UMGO', prioridade: 'baixa', entidade_externa: null },
  { grupo: 'Trânsito e sinalização', nome: 'Estacionamento abusivo ou em cima do passeio', unidade: null, prioridade: 'normal', entidade_externa: 'PSP (cidade) / GNR (zona rural)' },

  // --- Espaços verdes, cemitérios e mercados (UMS) ----------------------
  { grupo: 'Espaços verdes e equipamentos', nome: 'Árvore em risco de queda ou ramo partido', unidade: 'UMS', prioridade: 'urgente', entidade_externa: null },
  { grupo: 'Espaços verdes e equipamentos', nome: 'Árvore caída na via', unidade: 'UMS', prioridade: 'urgente', entidade_externa: null },
  { grupo: 'Espaços verdes e equipamentos', nome: 'Poda, abate ou raízes a levantar o passeio', unidade: 'UMS', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Espaços verdes e equipamentos', nome: 'Manutenção de jardim ou ervas nos passeios', unidade: 'UMS', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Espaços verdes e equipamentos', nome: 'Rega avariada ou fuga de água em jardim', unidade: 'UMS', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Espaços verdes e equipamentos', nome: 'Parque infantil danificado ou inseguro', unidade: 'UMS', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Espaços verdes e equipamentos', nome: 'Cemitério municipal (limpeza, sepulturas, horários)', unidade: 'UMS', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Espaços verdes e equipamentos', nome: 'Mercado municipal (limpeza, bancas, horários)', unidade: 'UMS', prioridade: 'normal', entidade_externa: null },

  // --- Fiscalização, ruído e edificado (UMFC / UMAU) --------------------
  { grupo: 'Fiscalização e edificado', nome: 'Obra sem licença ou com incumprimentos', unidade: 'UMFC', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Fiscalização e edificado', nome: 'Ocupação da via pública não licenciada (esplanada, andaime, contentor de obra)', unidade: 'UMFC', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Fiscalização e edificado', nome: 'Ruído de estabelecimento (bar, café, restaurante)', unidade: 'UMFC', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Fiscalização e edificado', nome: 'Ruído de obras fora de horas', unidade: 'UMFC', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Fiscalização e edificado', nome: 'Publicidade ou toldo não licenciado', unidade: 'UMFC', prioridade: 'baixa', entidade_externa: null },
  { grupo: 'Fiscalização e edificado', nome: 'Terreno urbano por limpar ou insalubre', unidade: 'UMFC', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Fiscalização e edificado', nome: 'Edifício degradado ou devoluto (dever de conservação)', unidade: 'UMAU', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Fiscalização e edificado', nome: 'Edifício ou muro em risco de colapso', unidade: 'UMAU', prioridade: 'urgente', entidade_externa: null },

  // --- Animais e higiene pública (GSV) ----------------------------------
  { grupo: 'Animais e higiene pública', nome: 'Animal errante ou abandonado', unidade: 'GSV', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Animais e higiene pública', nome: 'Animal agressivo ou mordedura', unidade: 'GSV', prioridade: 'urgente', entidade_externa: null },
  { grupo: 'Animais e higiene pública', nome: 'Animal morto na via pública', unidade: 'GSV', prioridade: 'alta', entidade_externa: null },
  // desratização e desinfestação: UMGO (Reg. 308/2024, art. 34.º, al. j)
  { grupo: 'Animais e higiene pública', nome: 'Ratos ou baratas no espaço público', unidade: 'UMGO', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Animais e higiene pública', nome: 'Suspeita de maus-tratos a animais', unidade: null, prioridade: 'alta', entidade_externa: 'GNR (SEPNA) / PSP' },

  // --- Floresta e queimadas (GTF) ---------------------------------------
  { grupo: 'Floresta e queimadas', nome: 'Terreno rural ou florestal por limpar (gestão de combustível)', unidade: 'GTF', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Floresta e queimadas', nome: 'Queima ou queimada sem autorização / fumo', unidade: 'GTF', prioridade: 'alta', entidade_externa: null },

  // --- Habitação, ação social e saúde (DDSPS) ---------------------------
  { grupo: 'Habitação e ação social', nome: 'Avaria ou infiltração em habitação municipal', unidade: 'UMH', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Habitação e ação social', nome: 'Partes comuns de bairro municipal', unidade: 'UMH', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Habitação e ação social', nome: 'Pessoa em situação de sem-abrigo ou vulnerabilidade', unidade: 'UMAS', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Habitação e ação social', nome: 'Pessoa idosa isolada ou em risco', unidade: 'UMSEA', prioridade: 'alta', entidade_externa: null },

  // --- Educação (DE) -----------------------------------------------------
  { grupo: 'Educação', nome: 'Avaria em edifício ou equipamento escolar', unidade: 'UMEE', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Educação', nome: 'Transportes escolares', unidade: 'UMGE', prioridade: 'alta', entidade_externa: null },
  { grupo: 'Educação', nome: 'Refeições escolares', unidade: 'UMGE', prioridade: 'normal', entidade_externa: null },

  // --- Desporto e cultura (DCBJD) ---------------------------------------
  { grupo: 'Desporto e cultura', nome: 'Equipamento desportivo municipal avariado ou sujo (piscina, pavilhão, campo)', unidade: 'UMEDJ', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Desporto e cultura', nome: 'Equipamentos culturais (Cinema-Teatro, Galeria, Casa da Música)', unidade: 'UMEC', prioridade: 'baixa', entidade_externa: null },

  // --- Atendimento e serviços -------------------------------------------
  { grupo: 'Atendimento e serviços', nome: 'Atendimento ou tempo de espera nos serviços municipais', unidade: 'UMA', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Atendimento e serviços', nome: 'Taxas, licenças e pagamentos', unidade: 'UMT', prioridade: 'normal', entidade_externa: null },
  { grupo: 'Atendimento e serviços', nome: 'Serviços online ou portal municipal indisponível', unidade: 'UMTSI', prioridade: 'normal', entidade_externa: null },

  // --- Proteção Civil (SMPC) — perigo iminente: ligar 112 ---------------
  { grupo: 'Proteção Civil', nome: 'Situação de perigo iminente (estrutura instável, deslizamento)', unidade: 'SMPC', prioridade: 'urgente', entidade_externa: null },
  { grupo: 'Proteção Civil', nome: 'Inundação ou alagamento', unidade: 'SMPC', prioridade: 'urgente', entidade_externa: null },

  // --- Fora da competência municipal ------------------------------------
  { grupo: 'Entidades externas', nome: 'Ruído de vizinhança (habitação)', unidade: null, prioridade: 'normal', entidade_externa: 'PSP (cidade) / GNR (zona rural)' },
  { grupo: 'Entidades externas', nome: 'Rede elétrica ou baixada de energia', unidade: null, prioridade: 'normal', entidade_externa: 'E-Redes' },
  { grupo: 'Entidades externas', nome: 'Autocarros: horários e paragens', unidade: null, prioridade: 'baixa', entidade_externa: 'Carris Metropolitana (TML)' },
  { grupo: 'Entidades externas', nome: 'Estradas nacionais e autoestradas (EN4, EN10, A12, A33)', unidade: null, prioridade: 'normal', entidade_externa: 'Infraestruturas de Portugal / concessionária' }
];
