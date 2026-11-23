// =====================================================================================
// paginas/pc/decisoes.js — "Decisões municipais" da Sala de Operações
// -------------------------------------------------------------------------------------
// Um cartão por decisão, com a base legal e o estado atual (do GET /api/pc/estado):
//   • Situação de alerta municipal (Lei 27/2006, art. 13.º) — formulário inspirado no Modelo 7
//     do PMEPC (declaração da situação de alerta); declarar ativa automaticamente o CCOM;
//   • PMEPC (Lei 65/2007, art. 6.º — "ouvida a CMPC"); • Convocar a CMPC; • CCOM;
//   • Estado de Prontidão Municipal 0–4 (limitado por pc_epm_max);
//   • Comunicado de ponto de situação (Modelo 6).
// Todas as decisões são registadas com POST /api/pc/eventos { tipo, valor?, mensagem }.
// As ações que o perfil não pode fazer aparecem desativadas com QUEM pode e a base legal.
// =====================================================================================
import { api } from '../../api.js';
import { html, icone, chip, toast, modal, formularioModal, formatarDataHora, formatarData, formatarHora } from '../../ui.js';
import { item, lista } from '../../constantes.js';
import {
  TODO_CONCELHO, utilizador, permissoes, pode, baseLegal, permissaoDe, semCompetencia, tagExercicio, freguesias,
  textoFreguesias, notaInfo, daquiA, dataHoraCurta,
} from './comum.js';

const EXERCICIO = 'EXERCÍCIO — ';

// ---------- Definição dos cartões ----------
const DECISOES = [
  {
    id: 'situacao_alerta', icone: 'sirene', titulo: 'Situação de alerta municipal', evento: 'declarar_situacao_alerta',
    descricao: 'Despacho do Presidente da Câmara (Modelo 7 do PMEPC). Produz efeitos imediatos, aciona a CMPC e ativa automaticamente o CCOM (Lei n.º 27/2006, art. 14.º).',
    estado: (e) => (e.situacao_alerta?.ativa
      ? { ativo: true, rotulo: 'Declarada', cor: '#e8590c', desde: e.situacao_alerta.desde, por: e.situacao_alerta.por_nome, texto: e.situacao_alerta.mensagem, verTexto: 'Ver despacho' }
      : { ativo: false, rotulo: 'Normalidade', cor: '#16a34a', desde: e.situacao_alerta?.desde, por: e.situacao_alerta?.por_nome, prefixo: 'cessou' }),
    acoes: (e) => (e.situacao_alerta?.ativa
      ? [{ tipo: 'terminar_situacao_alerta', texto: 'Cessar situação de alerta', icone: 'check-circle', estilo: 'secundario' }]
      : [{ tipo: 'declarar_situacao_alerta', texto: 'Declarar situação de alerta', icone: 'sirene', estilo: 'pc' }]),
  },
  {
    id: 'pmepc', icone: 'documento', titulo: 'Plano Municipal de Emergência (PMEPC)', evento: 'ativar_pmepc',
    descricao: 'Ativação e desativação pelo Presidente da Câmara, ouvida sempre que possível a Comissão Municipal de Proteção Civil. Automática em contingência ou calamidade.',
    estado: (e) => (e.pmepc?.ativo
      ? { ativo: true, rotulo: 'Ativado', cor: '#d32f2f', desde: e.pmepc.desde, por: e.pmepc.por_nome, texto: e.pmepc.mensagem, verTexto: 'Ver fundamentação' }
      : { ativo: false, rotulo: e.pmepc?.desde ? 'Desativado' : 'Não ativado', cor: '#64748b', desde: e.pmepc?.desde, por: e.pmepc?.por_nome }),
    acoes: (e) => (e.pmepc?.ativo
      ? [{ tipo: 'desativar_pmepc', texto: 'Desativar PMEPC', icone: 'pausa', estilo: 'secundario' }]
      : [{ tipo: 'ativar_pmepc', texto: 'Ativar PMEPC', icone: 'documento', estilo: 'pc' }]),
  },
  {
    id: 'cmpc', icone: 'users', titulo: 'Comissão Municipal de Proteção Civil', evento: 'convocar_cmpc',
    descricao: 'Presidida pelo Presidente da Câmara. Dá parecer sobre a ativação do PMEPC e promove a difusão de comunicados e avisos. Convocação extraordinária por SMS com código da situação.',
    estado: (e) => {
      const c = e.cmpc?.ultima_convocacao;
      return c
        ? { ativo: false, rotulo: 'Convocada', cor: '#7c3aed', desde: c.criado_em, por: c.por_nome, texto: c.mensagem, verTexto: 'Ver convocatória', prefixo: 'última' }
        : { ativo: false, rotulo: 'Sem convocações', cor: '#64748b' };
    },
    acoes: () => [{ tipo: 'convocar_cmpc', texto: 'Convocar a CMPC', icone: 'users', estilo: 'pc' }],
  },
  {
    id: 'ccom', icone: 'mira', titulo: 'Centro de Coordenação Operacional (CCOM)', evento: 'ativar_ccom',
    descricao: 'Coordenado pelo(a) Coordenador(a) Municipal: articula bombeiros, forças de segurança, saúde e juntas de freguesia. Ativa-se automaticamente com a situação de alerta.',
    estado: (e) => (e.ccom?.ativo
      ? { ativo: true, rotulo: 'Ativo', cor: '#0e7490', desde: e.ccom.desde, por: e.ccom.por_nome, texto: e.ccom.mensagem, verTexto: 'Ver registo' }
      : { ativo: false, rotulo: e.ccom?.desde ? 'Desativado' : 'Não ativado', cor: '#64748b', desde: e.ccom?.desde, por: e.ccom?.por_nome }),
    acoes: (e) => (e.ccom?.ativo
      ? [{ tipo: 'desativar_ccom', texto: 'Desativar CCOM', icone: 'pausa', estilo: 'secundario' }]
      : [{ tipo: 'ativar_ccom', texto: 'Ativar CCOM', icone: 'mira', estilo: 'pc' }]),
  },
  {
    id: 'epm', icone: 'atividade', titulo: 'Estado de Prontidão Municipal (EPM)', evento: 'alterar_epm',
    descricao: 'Mecanismo interno do Montijo, independente dos avisos do IPMA e do EPE da ANEPC. Cada nível aplica medidas do plano. Decide o Presidente da Câmara (delegável no(a) Coordenador(a) Municipal).',
    estado: (e) => {
      const n = Number(e.epm?.nivel) || 0;
      const i = item('niveis_epm', String(n));
      return { ativo: n > 0, rotulo: `Nível ${n} — ${e.epm?.rotulo || i?.rotulo || ''}`, cor: i?.cor || '#64748b', desde: e.epm?.desde, por: e.epm?.por_nome, epm: n };
    },
    acoes: () => [{ tipo: 'alterar_epm', texto: 'Alterar nível', icone: 'atividade', estilo: 'pc' }],
  },
  {
    id: 'ponto_situacao', icone: 'jornal', titulo: 'Comunicado de ponto de situação', evento: 'ponto_situacao',
    descricao: 'Modelo 6 do PMEPC: ocorrência e local, vítimas e danos (provisórios), meios no local, evacuações, previsão e hora do próximo comunicado.',
    estado: (e, ctx) => {
      const ultimo = (ctx.dados.eventos || e.eventos || []).find((x) => x.tipo === 'ponto_situacao');
      return ultimo
        ? { ativo: false, rotulo: 'Publicado', cor: '#0e4f86', desde: ultimo.criado_em, por: ultimo.por_nome, texto: ultimo.mensagem, verTexto: 'Ver comunicado', prefixo: 'último' }
        : { ativo: false, rotulo: 'Nenhum comunicado', cor: '#64748b' };
    },
    acoes: () => [{ tipo: 'ponto_situacao', texto: 'Emitir comunicado', icone: 'jornal', estilo: 'pc' }],
  },
];

// O utilizador pode registar esta decisão? (para o EPM conta também o nível atual)
function podeEvento(tipo, e) {
  if (tipo === 'alterar_epm') {
    const max = Number(permissoes().pc_epm_max) || 0;
    return max > 0 && (Number(e.epm?.nivel) || 0) <= max;
  }
  return pode(permissaoDe(tipo));
}

// ---------- Desenho ----------
export function desenharDecisoes(caixa, ctx) {
  const e = ctx.dados.estado || {};
  caixa.innerHTML = html`<div class="pc-decisoes">${DECISOES.map((d) => {
    const s = d.estado(e, ctx);
    const acoes = d.acoes(e);
    const bloqueada = acoes.find((a) => !podeEvento(a.tipo, e));
    return html`<article class="cartao pc-decisao${s.ativo ? ' ativa' : ''}" style="--decisao-cor:${s.cor}" data-decisao="${d.id}">
      <div class="pc-decisao-topo">
        <span class="pc-decisao-icone">${icone(d.icone, 20)}</span>
        <div class="pc-decisao-titulos">
          <h4 class="pc-decisao-titulo">${d.titulo}</h4>
          <p class="pc-decisao-base">${icone('balanca', 12)}${baseLegal(d.evento)}</p>
        </div>
        ${tagExercicio({ mini: true })}
      </div>
      <div class="pc-decisao-estado">
        ${chip(s.rotulo, s.cor, { solido: s.ativo })}
        ${s.desde ? html`<span class="pc-decisao-desde" title="${formatarDataHora(s.desde)}">${s.prefixo ? `${s.prefixo} ` : 'desde '}${dataHoraCurta(s.desde)}${s.por ? html` · ${s.por}` : ''}</span>` : ''}
      </div>
      ${s.epm != null ? escadaEpm(s.epm) : ''}
      ${s.texto ? html`<div class="pc-decisao-texto"><p>${s.texto}</p></div>` : html`<p class="pc-decisao-descricao">${d.descricao}</p>`}
      <div class="pc-decisao-acoes">
        ${acoes.map((a) => html`<button type="button" class="btn btn-${a.estilo} btn-pequeno" data-evento="${a.tipo}"${podeEvento(a.tipo, e) ? '' : ' disabled'}>${icone(podeEvento(a.tipo, e) ? a.icone : 'cadeado', 15)}${a.texto}</button>`)}
        ${s.texto ? html`<button type="button" class="btn btn-fantasma btn-pequeno" data-ver="${d.id}">${icone('olho', 15)}${s.verTexto || 'Ver texto'}</button>` : ''}
      </div>
      ${bloqueada ? (d.id === 'epm' && (Number(permissoes().pc_epm_max) || 0) > 0
        ? html`<p class="pc-sem-competencia">${icone('cadeado', 14)}<span>O EPM está no nível ${e.epm?.nivel}, acima da sua competência (até ao nível ${permissoes().pc_epm_max}). Só o <strong>Presidente da Câmara</strong> o pode alterar · ${baseLegal('alterar_epm')}</span></p>`
        : semCompetencia(d.id === 'epm' ? 'pc_epm_max' : permissaoDe(bloqueada.tipo), baseLegal(bloqueada.tipo))) : ''}
    </article>`;
  })}</div>`;

  caixa.querySelectorAll('[data-evento]').forEach((b) => b.addEventListener('click', () => abrirDecisao(b.dataset.evento, ctx)));
  caixa.querySelectorAll('[data-ver]').forEach((b) => b.addEventListener('click', () => {
    const d = DECISOES.find((x) => x.id === b.dataset.ver);
    const s = d.estado(e, ctx);
    modal({
      titulo: d.titulo, subtitulo: `${s.rotulo}${s.desde ? ` · ${formatarDataHora(s.desde)}` : ''}${s.por ? ` · ${s.por}` : ''}`,
      icone: d.icone, largura: 'largo',
      conteudo: html`<div class="pc-texto-oficial">${tagExercicio()}<p>${s.texto}</p><p class="texto-suave texto-pequeno">${baseLegal(d.evento)}</p></div>`,
    });
  }));
}

// Escada de níveis 0–4 (o atual realçado; acima do máximo do perfil com cadeado)
function escadaEpm(atual) {
  const max = Number(permissoes().pc_epm_max) || 0;
  return html`<div class="pc-escada-epm" role="img" aria-label="Estado de Prontidão Municipal: nível ${atual}">${lista('niveis_epm').map((n) => {
    const v = Number(n.chave);
    return html`<span class="pc-degrau${v === atual ? ' atual' : ''}${v <= atual ? ' cheio' : ''}" style="--degrau-cor:${n.cor}" title="Nível ${v} — ${n.rotulo}">
      ${v}${v > max && max < 4 ? icone('cadeado', 10) : ''}</span>`;
  })}</div>`;
}

// ---------- Registo da decisão ----------
async function registar(corpo) {
  return api('/pc/eventos', { metodo: 'POST', corpo });
}

async function concluir(ctx, titulo, mensagem) {
  toast({ tipo: 'sucesso', titulo, mensagem });
  await ctx.aposAcao();
}

function abrirDecisao(tipo, ctx) {
  const abrir = {
    declarar_situacao_alerta: declararSituacaoAlerta,
    terminar_situacao_alerta: cessarSituacaoAlerta,
    ativar_pmepc: (c) => decidirPmepc(c, true),
    desativar_pmepc: (c) => decidirPmepc(c, false),
    convocar_cmpc: convocarCmpc,
    ativar_ccom: (c) => decidirCcom(c, true),
    desativar_ccom: (c) => decidirCcom(c, false),
    alterar_epm: alterarEpm,
    ponto_situacao: pontoSituacao,
  }[tipo];
  abrir?.(ctx);
}

const opcoesFreguesias = () => [
  { valor: TODO_CONCELHO, rotulo: 'Todo o concelho' },
  ...freguesias().map((f) => ({ valor: f.nome, rotulo: `${f.nome_curto || f.nome} (${f.zona})` })),
];
const validarFreguesias = (v) => (v?.includes(TODO_CONCELHO) && v.length > 1 ? 'Escolha «Todo o concelho» OU freguesias concretas.' : null);

// Modelo 7 — Declaração da situação de alerta (despacho do Presidente)
async function declararSituacaoAlerta(ctx) {
  const r = await formularioModal({
    titulo: 'Declarar a situação de alerta de âmbito municipal',
    subtitulo: `Despacho do Presidente da Câmara · ${baseLegal('declarar_situacao_alerta')} · Modelo 7 do PMEPC`,
    icone: 'sirene',
    largura: 'largo',
    tipoSubmeter: 'pc',
    textoSubmeter: 'Declarar situação de alerta',
    iconeSubmeter: 'sirene',
    campos: [
      { nome: 'info', tipo: 'html', conteudo: notaInfo(html`A declaração <strong>produz efeitos imediatos</strong>, aciona a CMPC (reunião extraordinária) e <strong>ativa automaticamente o CCOM</strong> (Lei n.º 27/2006, art. 14.º, n.os 2 e 3). Os cidadãos ficam obrigados ao dever de colaboração (art. 11.º). <strong>EXERCÍCIO</strong> — nada é publicado de verdade.`, { icone: 'alerta-triangulo', classe: 'pc-nota-pc' }) },
      { nome: 'natureza', rotulo: '1. Natureza do evento', tipo: 'textarea', linhas: 3, obrigatorio: true, maxLength: 600,
        placeholder: 'Ex.: Iminência de inundações na zona ribeirinha devido a precipitação forte (aviso IPMA laranja) coincidente com marés vivas.',
        ajuda: 'Ocorrência ou iminência de acidente grave e consequências previsíveis.' },
      { nome: 'freguesias', rotulo: '2. Âmbito territorial', tipo: 'checkboxes', obrigatorio: true, opcoes: opcoesFreguesias(), validar: validarFreguesias },
      { nome: 'ate', rotulo: '3. Âmbito temporal — válida até', tipo: 'datahora', obrigatorio: true, largura: 'metade',
        valor: paraValor(daquiA(72)), ajuda: 'Produz efeitos imediatos; prorrogável.',
        validar: (v) => (v && new Date(v.replace(' ', 'T')) <= new Date() ? 'Tem de ser posterior ao momento atual.' : null) },
      { nome: 'divulgacao', rotulo: 'Meios de divulgação (simulados)', tipo: 'texto', largura: 'metade',
        valor: 'sítio oficial do município (simulado), editais, redes sociais oficiais e comunicação social' },
      { nome: 'medidas', rotulo: '5. Medidas preventivas e especiais de reação', tipo: 'textarea', linhas: 3, maxLength: 800,
        placeholder: 'Ex.: Interdição da circulação na Av. dos Pescadores na preia-mar; pré-posicionamento de meios dos SMAS e da UMGO; abertura do Pavilhão n.º 1 como ZCAP.' },
    ],
    aoSubmeter: (v) => registar({
      tipo: 'declarar_situacao_alerta',
      mensagem: [
        `${EXERCICIO}Despacho: declarada a situação de alerta de âmbito municipal (Lei n.º 27/2006, arts. 13.º e 14.º).`,
        `1. Natureza do evento: ${v.natureza}`,
        `2. Âmbito territorial: ${textoFreguesias(v.freguesias)}.`,
        `3. Âmbito temporal: efeitos imediatos, até ${formatarDataHora(v.ate)} (prorrogável).`,
        '4. Acionamento da CMPC (reunião extraordinária) e do CCOM; relatórios diários de situação pelo CCOM.',
        v.medidas ? `5. Medidas: ${v.medidas}` : null,
        `6. Divulgação: ${v.divulgacao || 'meios oficiais do município'}. Dever de colaboração (art. 11.º) e da comunicação social (art. 14.º, n.º 4).`,
      ].filter(Boolean).join('\n'),
    }),
  });
  if (!r) return;
  const ccom = (r.efeitos || []).some((x) => x.tipo === 'ativar_ccom');
  await concluir(ctx, 'Situação de alerta declarada', `EXERCÍCIO — ${ccom ? 'o CCOM foi ativado automaticamente. ' : ''}O SMPC e os dirigentes foram notificados.`);
}

// 'AAAA-MM-DD HH:MM' a partir de uma Date (valor inicial dos campos "datahora")
function paraValor(d) {
  const dois = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())} ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

async function cessarSituacaoAlerta(ctx) {
  const r = await formularioModal({
    titulo: 'Cessar a situação de alerta',
    subtitulo: `Despacho do Presidente da Câmara · ${baseLegal('terminar_situacao_alerta')}`,
    icone: 'check-circle',
    descricao: 'O CCOM e o PMEPC (se ativos) mantêm-se até serem desativados por decisão própria.',
    campos: [{ nome: 'motivo', rotulo: 'Fundamentação', tipo: 'textarea', linhas: 3, obrigatorio: true, maxLength: 800,
      valor: 'Reposição das condições de normalidade no território abrangido.' }],
    textoSubmeter: 'Cessar situação de alerta',
    aoSubmeter: (v) => registar({ tipo: 'terminar_situacao_alerta', mensagem: `${EXERCICIO}Cessou a situação de alerta de âmbito municipal. ${v.motivo}` }),
  });
  if (r) await concluir(ctx, 'Situação de alerta cessada', 'EXERCÍCIO — regresso à normalidade registado.');
}

// Critérios de ativação do PMEPC do Montijo (Parte I, §4.2)
const CRITERIOS_PMEPC = [
  'Iminência de acidente grave ou catástrofe no concelho',
  'Efeitos na população (≥ 5 mortos, ≥ 20 feridos graves, ≥ 20 desalojados, ≥ 5 desaparecidos ou ≥ 20 isolados)',
  'Danos no edificado (≥ 20 habitações, edifícios públicos indispensáveis ou património classificado)',
  'Corte de água, energia ou telecomunicações por mais de 12 horas / danos na rede rodoviária fundamental',
  'Incêndio rural que põe habitações em risco e obriga a evacuar',
  'Libertação de matérias perigosas (solo, aquíferos ou atmosfera)',
  'Sismo de magnitude igual ou superior a 6,1',
];

async function decidirPmepc(ctx, ativar) {
  const tipo = ativar ? 'ativar_pmepc' : 'desativar_pmepc';
  const r = await formularioModal({
    titulo: ativar ? 'Ativar o Plano Municipal de Emergência de Proteção Civil' : 'Desativar o PMEPC',
    subtitulo: `Presidente da Câmara · ${baseLegal(tipo)}`,
    icone: 'documento',
    largura: ativar ? 'largo' : 'normal',
    tipoSubmeter: ativar ? 'pc' : 'primario',
    textoSubmeter: ativar ? 'Ativar PMEPC' : 'Desativar PMEPC',
    campos: [
      ...(ativar ? [{ nome: 'criterio', rotulo: 'Critério de ativação (PMEPC, Parte I, §4.2)', tipo: 'select', obrigatorio: true,
        opcoes: CRITERIOS_PMEPC.map((c) => ({ valor: c, rotulo: c })) }] : []),
      { nome: 'fundamentacao', rotulo: 'Fundamentação', tipo: 'textarea', linhas: 3, obrigatorio: true, maxLength: 800,
        valor: ativar ? '' : 'Normalidade reposta; cessaram os critérios que motivaram a ativação.',
        placeholder: 'Ex.: 26 habitações inundadas na zona ribeirinha e corte de energia em Sarilhos Grandes há mais de 12 horas.' },
      { nome: 'cmpc_ouvida', tipo: 'checkbox', valor: true, textoCaixa: 'A Comissão Municipal de Proteção Civil foi ouvida (sempre que possível — Lei n.º 65/2007, art. 6.º)' },
      ...(ativar ? [{ nome: 'info', tipo: 'html', conteudo: notaInfo('A ativação é comunicada ao Comando Sub-Regional da Península de Setúbal e aos municípios vizinhos (Alcochete, Barreiro, Benavente, Coruche, Moita, Montemor-o-Novo, Palmela e Vendas Novas) por telefone, SIRESP, rádio REPC ou e-mail — simulado.') }] : []),
    ],
    aoSubmeter: (v) => registar({
      tipo,
      mensagem: [
        `${EXERCICIO}${ativar ? 'Ativado' : 'Desativado'} o Plano Municipal de Emergência de Proteção Civil do Montijo (Lei n.º 65/2007, art. 6.º).`,
        v.criterio ? `Critério: ${v.criterio}.` : null,
        `Fundamentação: ${v.fundamentacao}`,
        v.cmpc_ouvida ? 'Ouvida a Comissão Municipal de Proteção Civil.' : 'Sem audição prévia da CMPC (urgência) — a ratificar.',
      ].filter(Boolean).join('\n'),
    }),
  });
  if (r) await concluir(ctx, ativar ? 'PMEPC ativado' : 'PMEPC desativado', 'EXERCÍCIO — o SMPC e os dirigentes foram notificados.');
}

// Composição da CMPC (texto) e quem é notificado na consola
const MEMBROS_EXTERNOS_CMPC = 'Bombeiros Voluntários do Montijo e de Canha, GNR (Destacamento Territorial do Montijo), PSP (Esquadra do Montijo), ' +
  'Autoridade de Saúde Local, ULS Arco Ribeirinho, Capitania do Porto de Lisboa, CVP, Segurança Social, ICNF, Base Aérea n.º 6 e o representante das Juntas de Freguesia';

async function convocarCmpc(ctx) {
  const agora = new Date();
  const dois = (n) => String(n).padStart(2, '0');
  const codigo = `CMPC-EX-${dois(agora.getDate())}${dois(agora.getMonth() + 1)}-${dois(agora.getHours())}${dois(agora.getMinutes())}`;
  const r = await formularioModal({
    titulo: 'Convocar a Comissão Municipal de Proteção Civil',
    subtitulo: `Reunião extraordinária · ${baseLegal('convocar_cmpc')}`,
    icone: 'users',
    largura: 'largo',
    tipoSubmeter: 'pc',
    textoSubmeter: 'Convocar CMPC',
    iconeSubmeter: 'enviar',
    campos: [
      { nome: 'composicao', rotulo: 'Composição', tipo: 'radio', estilo: 'cartoes', obrigatorio: true, valor: 'plenario', opcoes: [
        { valor: 'plenario', rotulo: 'Plenário', descricao: 'Todos os membros da Comissão' },
        { valor: 'reduzida', rotulo: 'Composição reduzida', descricao: 'Emergência — ratificação posterior pelo plenário' },
      ] },
      { nome: 'quando', rotulo: 'Data e hora da reunião', tipo: 'datahora', obrigatorio: true, largura: 'metade', valor: paraValor(daquiA(1)) },
      { nome: 'local', rotulo: 'Local', tipo: 'select', obrigatorio: true, largura: 'metade', valor: 'Sala de reuniões dos Paços do Concelho', vazio: false, opcoes: [
        'Sala de reuniões dos Paços do Concelho', 'Casa do Ambiente (local alternativo)', 'Videoconferência'] },
      { nome: 'codigo', rotulo: 'Código identificador da situação (SMS)', tipo: 'texto', largura: 'metade', valor: codigo, maxLength: 40 },
      { nome: 'ordem', rotulo: 'Ordem de trabalhos', tipo: 'textarea', linhas: 2, obrigatorio: true, maxLength: 600,
        valor: 'Avaliação da situação e parecer sobre a eventual ativação do PMEPC.' },
      { nome: 'info', tipo: 'html', conteudo: notaInfo(html`<strong>Notificados na consola:</strong> membros do SMPC, Direção dos SMAS, Chefes de Divisão da DOSUAQV, DPTU e DDSPS e o(a) Coordenador(a) do Gabinete Técnico Florestal.<br><strong>Entidades externas</strong> (convocação simulada por SMS com o código): ${MEMBROS_EXTERNOS_CMPC}.`, { icone: 'users' }) },
    ],
    aoSubmeter: (v) => registar({
      tipo: 'convocar_cmpc',
      mensagem: [
        `${EXERCICIO}Convocada reunião extraordinária da CMPC (${v.composicao === 'reduzida' ? 'composição reduzida, a ratificar pelo plenário' : 'plenário'}).`,
        `Quando: ${formatarDataHora(v.quando)} · Local: ${v.local}.`,
        v.codigo ? `Código da situação: ${v.codigo}.` : null,
        `Ordem de trabalhos: ${v.ordem}`,
      ].filter(Boolean).join('\n'),
    }),
  });
  if (r) await concluir(ctx, 'CMPC convocada', 'EXERCÍCIO — os membros municipais da Comissão foram notificados.');
}

async function decidirCcom(ctx, ativar) {
  const tipo = ativar ? 'ativar_ccom' : 'desativar_ccom';
  const r = await formularioModal({
    titulo: ativar ? 'Ativar o Centro de Coordenação Operacional Municipal' : 'Desativar o CCOM',
    subtitulo: `Coordenador(a) Municipal de Proteção Civil · ${baseLegal(tipo)}`,
    icone: 'mira',
    tipoSubmeter: ativar ? 'pc' : 'primario',
    textoSubmeter: ativar ? 'Ativar CCOM' : 'Desativar CCOM',
    campos: [
      { nome: 'motivo', rotulo: 'Motivo', tipo: 'textarea', linhas: 3, obrigatorio: true, maxLength: 800,
        valor: ativar ? '' : 'Situação estabilizada; deixou de ser necessária a coordenação permanente.',
        placeholder: 'Ex.: Aviso IPMA laranja de precipitação e previsão de galgamentos na zona ribeirinha.' },
      ...(ativar ? [{ nome: 'info', tipo: 'html', conteudo: notaInfo('Oficiais de ligação permanentes (GNR, PSP, bombeiros do Montijo e de Canha, UF de Montijo e Afonsoeiro e UF de Atalaia e Alto Estanqueiro-Jardia) apresentam-se no CCOM em 2 horas, no máximo (projeto de regulamento do SMPC, art. 50.º).') }] : []),
    ],
    aoSubmeter: (v) => registar({ tipo, mensagem: `${EXERCICIO}${ativar ? 'Ativado' : 'Desativado'} o Centro de Coordenação Operacional Municipal. ${v.motivo}` }),
  });
  if (r) await concluir(ctx, ativar ? 'CCOM ativado' : 'CCOM desativado', 'EXERCÍCIO — decisão registada e comunicada.');
}

async function alterarEpm(ctx) {
  const atual = Number(ctx.dados.estado?.epm?.nivel) || 0;
  const max = Number(permissoes().pc_epm_max) || 0;
  const niveis = lista('niveis_epm');
  const htmlMedidas = (n) => {
    const i = item('niveis_epm', String(n));
    return i ? html`<div class="pc-epm-medidas" style="--degrau-cor:${i.cor}"><p class="pc-epm-medidas-titulo">Nível ${n} — ${i.rotulo} · objetivo: ${i.objetivo || '—'}</p><p>${i.medidas}</p></div>` : '';
  };
  const sugerido = Math.min(max, atual + 1) === atual ? Math.max(0, atual - 1) : Math.min(max, atual + 1);
  const r = await formularioModal({
    titulo: 'Alterar o Estado de Prontidão Municipal',
    subtitulo: `Atual: nível ${atual} · Pode definir até ao nível ${max} · ${baseLegal('alterar_epm')}`,
    icone: 'atividade',
    largura: 'largo',
    tipoSubmeter: 'pc',
    textoSubmeter: 'Alterar EPM',
    campos: [
      { nome: 'nivel_epm', rotulo: 'Novo nível', tipo: 'radio', estilo: 'cartoes', obrigatorio: true, valor: String(sugerido),
        opcoes: niveis.map((n) => {
          const v = Number(n.chave);
          const acima = v > max;
          return { valor: n.chave, rotulo: `${v} · ${n.rotulo}`, descricao: v === atual ? 'Nível atual' : acima ? 'Só o Presidente da Câmara' : n.quando,
            cor: n.cor, desativado: acima || v === atual, titulo: acima ? 'Níveis acima da sua competência: Presidente da Câmara' : n.quando };
        }) },
      { nome: 'regra', tipo: 'html', conteudo: notaInfo(html`Regra de competência: só pode alterar o EPM quando <strong>o nível atual e o novo nível</strong> são iguais ou inferiores a <strong>${max}</strong>. Os níveis acima são decididos pelo Presidente da Câmara (delegável no(a) Coordenador(a) Municipal até ao nível 2).`) },
      { nome: 'medidas_epm', rotulo: 'Medidas principais do nível escolhido', tipo: 'html', conteudo: html`<div class="pc-epm-medidas-caixa">${htmlMedidas(sugerido)}</div>` },
      { nome: 'motivo', rotulo: 'Motivo', tipo: 'textarea', linhas: 2, maxLength: 600,
        placeholder: 'Ex.: Aviso IPMA laranja de precipitação para o distrito de Setúbal nas próximas 24 h.' },
    ],
    aoAlterar: (v, controlo) => {
      const caixa = controlo.campo('medidas_epm')?.querySelector('.pc-epm-medidas-caixa');
      if (caixa && v.nivel_epm != null) caixa.innerHTML = htmlMedidas(v.nivel_epm);
    },
    aoSubmeter: (v) => {
      const i = item('niveis_epm', String(v.nivel_epm));
      return registar({
        tipo: 'alterar_epm', valor: String(v.nivel_epm),
        mensagem: `${EXERCICIO}Estado de Prontidão Municipal: nível ${atual} → nível ${v.nivel_epm} (${i?.rotulo || ''}).${v.motivo ? ` Motivo: ${v.motivo}` : ''}`,
      });
    },
  });
  if (r) await concluir(ctx, `EPM alterado para o nível ${r.valor ?? ''}`, 'EXERCÍCIO — as medidas do nível aplicam-se aos serviços municipais.');
}

// Modelo 6 — Comunicado de ponto de situação
async function pontoSituacao(ctx) {
  const u = utilizador();
  const r = await formularioModal({
    titulo: 'Comunicado de ponto de situação',
    subtitulo: `Modelo 6 do PMEPC · ${baseLegal('ponto_situacao')}`,
    icone: 'jornal',
    largura: 'largo',
    tipoSubmeter: 'pc',
    textoSubmeter: 'Emitir comunicado',
    iconeSubmeter: 'jornal',
    campos: [
      { nome: 'ocorrencia', rotulo: 'Ocorrência', tipo: 'texto', obrigatorio: true, largura: 'metade', maxLength: 200, placeholder: 'Ex.: Inundações na zona ribeirinha' },
      { nome: 'local', rotulo: 'Local', tipo: 'texto', obrigatorio: true, largura: 'metade', maxLength: 200, placeholder: 'Ex.: Av. dos Pescadores e Cais do Seixalinho' },
      { nome: 'quando', rotulo: 'Data e hora da ocorrência', tipo: 'datahora', obrigatorio: true, largura: 'metade', valor: paraValor(new Date(Date.now() - 2 * 3600000)) },
      { nome: 'proximo', rotulo: 'Próximo comunicado (hora)', tipo: 'hora', largura: 'metade', valor: (() => { const d = daquiA(3); return `${String(d.getHours()).padStart(2, '0')}:00`; })() },
      { nome: 'vitimas', rotulo: 'Vítimas e danos (dados provisórios)', tipo: 'textarea', linhas: 2, maxLength: 400, placeholder: 'Ex.: Sem vítimas. 12 habitações e 30 garagens inundadas; 4 desalojados.' },
      { nome: 'meios', rotulo: 'Meios no local', tipo: 'textarea', linhas: 2, maxLength: 400, valor: 'Bombeiros Voluntários do Montijo, PSP, SMAS, UMGO e SMPC.' },
      { nome: 'evacuacoes', rotulo: 'Evacuações', tipo: 'texto', maxLength: 300, placeholder: 'Ex.: 4 pessoas realojadas no Pavilhão Desportivo n.º 1 (ZCAP).' },
      { nome: 'previsao', rotulo: 'Previsão', tipo: 'textarea', linhas: 2, maxLength: 400, placeholder: 'Ex.: Descida do nível da água após a preia-mar das 16h40; reabertura da avenida prevista às 19h00.' },
    ],
    aoSubmeter: (v) => registar({
      tipo: 'ponto_situacao',
      mensagem: [
        `${EXERCICIO}Comunicado de ponto de situação (Modelo 6).`,
        `Ocorrência: ${v.ocorrencia} — ${v.local} (${formatarData(v.quando)}, às ${formatarHora(v.quando)}).`,
        v.vitimas ? `Vítimas e danos (provisórios): ${v.vitimas}` : null,
        v.meios ? `Meios no local: ${v.meios}` : null,
        v.evacuacoes ? `Evacuações: ${v.evacuacoes}` : null,
        v.previsao ? `Previsão: ${v.previsao}` : null,
        `Emitido por: ${u.perfil_rotulo || u.cargo || ''}.${v.proximo ? ` Próximo comunicado: ${v.proximo}.` : ''}`,
      ].filter(Boolean).join('\n'),
    }),
  });
  if (r) await concluir(ctx, 'Comunicado de ponto de situação emitido', 'EXERCÍCIO — o SMPC e os dirigentes foram notificados.');
}

// usado pelo registo de eventos (rótulo amigável)
export const ICONE_EVENTO = {
  declarar_situacao_alerta: ['sirene', '#e8590c'], terminar_situacao_alerta: ['check-circle', '#16a34a'],
  ativar_pmepc: ['documento', '#d32f2f'], desativar_pmepc: ['documento', '#64748b'], convocar_cmpc: ['users', '#7c3aed'],
  ativar_ccom: ['mira', '#0e7490'], desativar_ccom: ['pausa', '#64748b'], alterar_epm: ['atividade', '#f57c00'],
  ponto_situacao: ['jornal', '#0e4f86'],
};
