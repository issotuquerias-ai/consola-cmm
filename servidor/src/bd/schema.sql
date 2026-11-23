-- =====================================================================
-- Consola CMM — Base de dados SQLite
-- Este ficheiro é executado sempre que o servidor arranca (CREATE ... IF NOT EXISTS),
-- por isso pode correr várias vezes sem apagar dados.
-- O CREATE TABLE IF NOT EXISTS não acrescenta colunas novas a uma tabela que já existe:
-- as colunas criadas depois da primeira versão (unidades.ver_mapa) chegam às bases de
-- dados antigas pela migração de ligacao.js (migrarEsquema), sem "npm run reset".
-- Valores possíveis das colunas "estado", "perfil", "tipo"... estão em src/constantes.js
-- =====================================================================

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------
-- Unidades orgânicas: Divisões (2.º grau), Unidades Municipais (3.º grau),
-- Gabinetes, Serviço Municipal de Proteção Civil e SMAS.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS unidades (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  sigla           TEXT    NOT NULL UNIQUE,
  nome            TEXT    NOT NULL,
  tipo            TEXT    NOT NULL CHECK (tipo IN ('divisao','unidade','gabinete','servico','smas','smas_setor')),
  unidade_mae_id  INTEGER REFERENCES unidades(id),          -- Unidade de 3.º grau → Divisão; setor SMAS → SMAS
  descricao       TEXT,                                      -- resumo das atribuições (do regulamento)
  recebe_queixas  INTEGER NOT NULL DEFAULT 0,                -- 1 = recebe e faz a triagem das queixas (GM, UMA)
  ver_obras       INTEGER NOT NULL DEFAULT 0,                -- 1 = tem acesso ao módulo de obras
  gerir_obras     INTEGER NOT NULL DEFAULT 0,                -- 1 = os chefes podem alterar obras e agendar vistorias
  ver_mapa        INTEGER NOT NULL DEFAULT 0,                -- 1 = unidade que trabalha sobretudo na rua: tem o «Mapa do concelho»
  cor             TEXT,                                      -- cor do cartão no login (#RRGGBB)
  icone           TEXT,                                      -- nome do ícone (ver consola-pwa/js/icones.js)
  ordem           INTEGER NOT NULL DEFAULT 0
);

-- ---------------------------------------------------------------------
-- Funcionários (pessoas fictícias). A senha nunca é guardada: só o hash scrypt.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS funcionarios (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  numero_mecanografico  TEXT    NOT NULL UNIQUE,
  nome                  TEXT    NOT NULL,
  unidade_id            INTEGER NOT NULL REFERENCES unidades(id),
  perfil                TEXT    NOT NULL,                    -- chave de constantes.PERFIS (define a aba do login e o nível)
  cargo                 TEXT    NOT NULL,                    -- ex.: 'Técnico Superior — Engenharia Civil'
  carreira              TEXT,                                -- 'Dirigente', 'Técnico Superior', 'Assistente Técnico', 'Assistente Operacional', 'Eleito local'
  trabalho_terreno      INTEGER NOT NULL DEFAULT 0,          -- 1 = trabalha sobretudo na rua (recebe tarefas no telemóvel)
  telefone              TEXT,
  email                 TEXT,
  senha_hash            TEXT    NOT NULL,                    -- 'salt_hex:hash_hex' (scrypt)
  ativo                 INTEGER NOT NULL DEFAULT 1,
  criado_em             TEXT    NOT NULL
);

-- Sessões: guardamos apenas o SHA-256 do token (se a BD for copiada, os tokens não servem).
CREATE TABLE IF NOT EXISTS sessoes (
  token_hash      TEXT PRIMARY KEY,
  funcionario_id  INTEGER NOT NULL REFERENCES funcionarios(id) ON DELETE CASCADE,
  dispositivo     TEXT    NOT NULL DEFAULT 'pwa' CHECK (dispositivo IN ('pwa','movel')),
  criada_em       TEXT    NOT NULL,
  expira_em       TEXT    NOT NULL
);

-- ---------------------------------------------------------------------
-- Assiduidade: um registo por funcionário e por dia.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS assiduidade (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  funcionario_id       INTEGER NOT NULL REFERENCES funcionarios(id) ON DELETE CASCADE,
  data                 TEXT    NOT NULL,                     -- 'AAAA-MM-DD'
  estado               TEXT    NOT NULL,                     -- chave de constantes.ESTADOS_ASSIDUIDADE
  hora_entrada         TEXT,                                 -- 'HH:MM'
  hora_saida           TEXT,                                 -- 'HH:MM'
  justificacao         TEXT,                                 -- texto enviado pelo trabalhador
  justificacao_estado  TEXT CHECK (justificacao_estado IN ('pendente','aceite','recusada')),
  observacoes          TEXT,                                 -- notas do chefe
  registado_por        INTEGER REFERENCES funcionarios(id),
  atualizado_em        TEXT    NOT NULL,
  UNIQUE (funcionario_id, data)
);

-- ---------------------------------------------------------------------
-- Categorias de queixa/ocorrência e a unidade que normalmente as resolve.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS categorias (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  grupo                TEXT    NOT NULL,                     -- ex.: 'Água e saneamento'
  nome                 TEXT    NOT NULL,                     -- ex.: 'Rotura de conduta / fuga de água'
  unidade_sugerida_id  INTEGER REFERENCES unidades(id),
  prioridade_sugerida  TEXT    NOT NULL DEFAULT 'normal',
  entidade_externa     TEXT,                                 -- preenchido se não for competência municipal (ex.: 'PSP')
  ordem                INTEGER NOT NULL DEFAULT 0
);

-- ---------------------------------------------------------------------
-- Obras do concelho (empreitadas municipais, obras particulares, loteamentos, redes SMAS).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS obras (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo             TEXT    NOT NULL UNIQUE,                -- ex.: 'EMP-07/2025', 'PROC-412/2024', 'LOT-03/2023'
  designacao         TEXT    NOT NULL,
  tipo               TEXT    NOT NULL,                       -- chave de constantes.TIPOS_OBRA
  estado             TEXT    NOT NULL,                       -- chave de constantes.ESTADOS_OBRA
  descricao          TEXT,
  morada             TEXT,
  freguesia          TEXT,
  latitude           REAL,
  longitude          REAL,
  entidade           TEXT,                                   -- empreiteiro / requerente / promotor
  valor              REAL,                                   -- euros (sem IVA)
  percentagem        INTEGER NOT NULL DEFAULT 0 CHECK (percentagem BETWEEN 0 AND 100),
  data_inicio        TEXT,
  data_fim_prevista  TEXT,
  data_conclusao     TEXT,
  unidade_id         INTEGER NOT NULL REFERENCES unidades(id),   -- unidade responsável pelo acompanhamento
  tecnico_id         INTEGER REFERENCES funcionarios(id),        -- técnico/engenheiro responsável
  criada_em          TEXT    NOT NULL,
  atualizada_em      TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS obra_historico (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  obra_id         INTEGER NOT NULL REFERENCES obras(id) ON DELETE CASCADE,
  funcionario_id  INTEGER REFERENCES funcionarios(id),
  estado          TEXT,
  percentagem     INTEGER,
  mensagem        TEXT    NOT NULL,
  criado_em       TEXT    NOT NULL
);

-- ---------------------------------------------------------------------
-- Ocorrências: queixas dos munícipes, ocorrências internas, vistorias a obras e
-- ocorrências de proteção civil. Todas seguem o mesmo fluxo (ver spec 02).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ocorrencias (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  numero              TEXT    NOT NULL UNIQUE,               -- 'OC-2026-0001' (VT- para vistorias, PC- para proteção civil)
  tipo                TEXT    NOT NULL DEFAULT 'queixa' CHECK (tipo IN ('queixa','interna','vistoria','protecao_civil')),
  categoria_id        INTEGER REFERENCES categorias(id),
  assunto             TEXT    NOT NULL,
  descricao           TEXT    NOT NULL,
  morada              TEXT,
  freguesia           TEXT,
  latitude            REAL,
  longitude           REAL,
  prioridade          TEXT    NOT NULL DEFAULT 'normal' CHECK (prioridade IN ('baixa','normal','alta','urgente')),
  estado              TEXT    NOT NULL DEFAULT 'registada'
                      CHECK (estado IN ('registada','encaminhada','atribuida','em_curso','em_espera','resolvida','encerrada','arquivada')),
  canal               TEXT    NOT NULL DEFAULT 'presencial',  -- chave de constantes.CANAIS
  municipe_nome       TEXT,
  municipe_contacto   TEXT,
  unidade_origem_id   INTEGER NOT NULL REFERENCES unidades(id),   -- quem registou (GM, UMA, SMPC, ou a própria unidade)
  unidade_atual_id    INTEGER NOT NULL REFERENCES unidades(id),   -- quem está a tratar agora
  criada_por          INTEGER REFERENCES funcionarios(id),
  obra_id             INTEGER REFERENCES obras(id),               -- preenchido nas vistorias
  data_agendada       TEXT,                                       -- vistorias: data/hora marcada
  resultado_vistoria  TEXT CHECK (resultado_vistoria IN ('aprovada','aprovada_reservas','reprovada')),
  previsao_conclusao  TEXT,                                       -- 'AAAA-MM-DD' (quando vai demorar)
  resposta_municipe   TEXT,                                       -- resposta final dada ao munícipe
  criada_em           TEXT    NOT NULL,
  atualizada_em       TEXT    NOT NULL,
  encerrada_em        TEXT
);

-- Linha do tempo de cada ocorrência (quem fez o quê e quando).
CREATE TABLE IF NOT EXISTS ocorrencia_historico (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  ocorrencia_id    INTEGER NOT NULL REFERENCES ocorrencias(id) ON DELETE CASCADE,
  funcionario_id   INTEGER REFERENCES funcionarios(id),
  acao             TEXT    NOT NULL,                         -- chave de constantes.ACOES_HISTORICO
  estado_anterior  TEXT,
  estado_novo      TEXT,
  unidade_de_id    INTEGER REFERENCES unidades(id),
  unidade_para_id  INTEGER REFERENCES unidades(id),
  mensagem         TEXT,
  criado_em        TEXT    NOT NULL
);

-- Equipa enviada para cada ocorrência (uma linha por pessoa).
CREATE TABLE IF NOT EXISTS ocorrencia_equipa (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  ocorrencia_id    INTEGER NOT NULL REFERENCES ocorrencias(id) ON DELETE CASCADE,
  funcionario_id   INTEGER NOT NULL REFERENCES funcionarios(id),
  unidade_id       INTEGER NOT NULL REFERENCES unidades(id),     -- unidade que enviou esta pessoa
  estado           TEXT    NOT NULL DEFAULT 'notificado' CHECK (estado IN ('notificado','a_caminho','no_local','concluido')),
  ativo            INTEGER NOT NULL DEFAULT 1,                   -- 0 depois de reencaminhar/remover (fica no histórico)
  atribuido_por    INTEGER REFERENCES funcionarios(id),
  instrucoes       TEXT,
  atribuido_em     TEXT    NOT NULL,
  visto_em         TEXT,                                         -- quando abriu a tarefa pela 1.ª vez
  atualizado_em    TEXT    NOT NULL
);

-- Fotografias tiradas no local (guardadas em servidor/uploads/ocorrencias/).
CREATE TABLE IF NOT EXISTS ocorrencia_anexos (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  ocorrencia_id   INTEGER NOT NULL REFERENCES ocorrencias(id) ON DELETE CASCADE,
  funcionario_id  INTEGER REFERENCES funcionarios(id),
  ficheiro        TEXT    NOT NULL,                          -- caminho relativo, ex.: 'ocorrencias/3f9a...c1.jpg'
  legenda         TEXT,
  criado_em       TEXT    NOT NULL
);

-- ---------------------------------------------------------------------
-- Notificações (também enviadas em tempo real por WebSocket).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notificacoes (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  funcionario_id  INTEGER NOT NULL REFERENCES funcionarios(id) ON DELETE CASCADE,
  tipo            TEXT    NOT NULL,                          -- chave de constantes.TIPOS_NOTIFICACAO
  titulo          TEXT    NOT NULL,
  mensagem        TEXT,
  ref_tipo        TEXT,                                      -- 'ocorrencia' | 'obra' | 'alerta' | 'assiduidade' | null
  ref_id          INTEGER,
  urgente         INTEGER NOT NULL DEFAULT 0,
  lida            INTEGER NOT NULL DEFAULT 0,
  criada_em       TEXT    NOT NULL
);

-- ---------------------------------------------------------------------
-- Proteção Civil (SIMULAÇÃO).
-- ---------------------------------------------------------------------
-- Avisos de proteção civil à população (DL 2/2019): preventivo ou de ação. TODOS são "EXERCÍCIO".
-- Um técnico pode preparar um rascunho; o Coordenador/Vereador/Presidente valida e emite.
CREATE TABLE IF NOT EXISTS alertas (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo          TEXT    NOT NULL UNIQUE,                   -- 'AV-2026-001'
  tipo_aviso      TEXT    NOT NULL DEFAULT 'preventivo' CHECK (tipo_aviso IN ('preventivo','acao')),
  nivel           TEXT    NOT NULL CHECK (nivel IN ('azul','amarelo','laranja','vermelho')),
  tipo_risco      TEXT    NOT NULL,                          -- chave de constantes.RISCOS
  titulo          TEXT    NOT NULL,
  mensagem        TEXT    NOT NULL,                          -- texto do aviso à população
  medidas         TEXT,                                      -- medidas de autoproteção (uma por linha)
  freguesias      TEXT    NOT NULL,                          -- JSON: ["Canha","União das Freguesias de Pegões"] ou ["Todo o concelho"]
  estado          TEXT    NOT NULL DEFAULT 'ativo' CHECK (estado IN ('rascunho','ativo','terminado')),
  criado_por      INTEGER NOT NULL REFERENCES funcionarios(id),   -- quem preparou
  criado_em       TEXT    NOT NULL,
  emitido_por     INTEGER REFERENCES funcionarios(id),            -- quem validou/emitiu (null enquanto rascunho)
  emitido_em      TEXT,
  valido_ate      TEXT,
  terminado_por   INTEGER REFERENCES funcionarios(id),
  terminado_em    TEXT
);

-- Decisões/eventos municipais: declarar situação de alerta, ativar o PMEPC, convocar a Comissão (CMPC),
-- ativar o CCOM, mudar o Estado de Prontidão Municipal (EPM), comunicados de ponto de situação...
CREATE TABLE IF NOT EXISTS pc_eventos (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo            TEXT    NOT NULL,                          -- chave de constantes.TIPOS_EVENTO_PC
  valor           TEXT,                                      -- ex.: nível do EPM ('2') quando tipo = 'alterar_epm'
  mensagem        TEXT,
  funcionario_id  INTEGER NOT NULL REFERENCES funcionarios(id),
  criado_em       TEXT    NOT NULL
);

-- Avisos meteorológicos do IPMA (introduzidos à mão para simulação).
CREATE TABLE IF NOT EXISTS avisos_meteorologicos (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  parametro       TEXT    NOT NULL,                          -- chave de constantes.PARAMETROS_METEO
  nivel           TEXT    NOT NULL CHECK (nivel IN ('amarelo','laranja','vermelho')),
  inicio          TEXT    NOT NULL,
  fim             TEXT    NOT NULL,
  descricao       TEXT,
  registado_por   INTEGER REFERENCES funcionarios(id),
  criado_em       TEXT    NOT NULL
);

-- Indicadores simples (chave/valor): 'epm' → '0'..'4' (Estado de Prontidão Municipal),
-- 'perigo_incendio' → 'elevado' (PIR do IPMA, simulado), 'epe' → 'normal'|'I'..'IV' (SIOPS/ANEPC, simulado).
CREATE TABLE IF NOT EXISTS pc_indicadores (
  chave           TEXT PRIMARY KEY,
  valor           TEXT    NOT NULL,
  atualizado_por  INTEGER REFERENCES funcionarios(id),
  atualizado_em   TEXT    NOT NULL
);

-- Agentes de proteção civil e entidades de apoio (contactos FICTÍCIOS exceto o 112).
CREATE TABLE IF NOT EXISTS pc_contactos (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  entidade        TEXT    NOT NULL,
  tipo            TEXT    NOT NULL,                          -- 'Agente de proteção civil', 'Entidade de apoio', 'Serviço municipal'
  contacto        TEXT,
  observacoes     TEXT,
  ordem           INTEGER NOT NULL DEFAULT 0
);

-- ---------------------------------------------------------------------
-- Índices para as consultas mais frequentes.
-- ---------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_func_unidade        ON funcionarios(unidade_id);
CREATE INDEX IF NOT EXISTS idx_assid_data          ON assiduidade(data);
CREATE INDEX IF NOT EXISTS idx_oc_estado           ON ocorrencias(estado);
CREATE INDEX IF NOT EXISTS idx_oc_unidade_atual    ON ocorrencias(unidade_atual_id);
CREATE INDEX IF NOT EXISTS idx_oc_unidade_origem   ON ocorrencias(unidade_origem_id);
CREATE INDEX IF NOT EXISTS idx_oc_hist_oc          ON ocorrencia_historico(ocorrencia_id);
CREATE INDEX IF NOT EXISTS idx_oc_equipa_func      ON ocorrencia_equipa(funcionario_id, ativo);
CREATE INDEX IF NOT EXISTS idx_oc_equipa_oc        ON ocorrencia_equipa(ocorrencia_id);
CREATE INDEX IF NOT EXISTS idx_notif_func          ON notificacoes(funcionario_id, lida);
CREATE INDEX IF NOT EXISTS idx_obras_estado        ON obras(estado);
CREATE INDEX IF NOT EXISTS idx_alertas_estado      ON alertas(estado);
