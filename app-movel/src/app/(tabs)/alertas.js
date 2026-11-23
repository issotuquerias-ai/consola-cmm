// Separador "Alertas": avisos de Proteção Civil à população — SIMULAÇÃO (tudo marcado "EXERCÍCIO").
//   GET /api/pc/estado  → avisos ativos + situação municipal (situação de alerta, PMEPC, CCOM, EPM,
//                         perigo de incêndio rural, EPE, avisos do IPMA)
//   GET /api/pc/alertas → histórico (e rascunhos, só para os membros do SMPC)
//   Membros do SMPC: botão "Emitir aviso (simulação)" → /alerta-novo.
//   Quem tem competência (pc_validar / pc_terminar_alertas) pode validar rascunhos e terminar avisos.
// Atualiza em tempo real quando um aviso é emitido/terminado ou há uma decisão municipal.
// É a extensão E6: com a Proteção Civil desligada no servidor (modulos.protecao_civil = false) o
// separador fica escondido e, se a rota for aberta diretamente, mostra «Esta extensão está desligada».
import { useCallback, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Botao from '../../componentes/Botao';
import Cabecalho from '../../componentes/Cabecalho';
import Carregando from '../../componentes/Carregando';
import Cartao from '../../componentes/Cartao';
import CartaoAlerta from '../../componentes/CartaoAlerta';
import Chip from '../../componentes/Chip';
import EstadoVazio from '../../componentes/EstadoVazio';
import ExtensaoDesligada from '../../componentes/ExtensaoDesligada';
import { useModalAcao } from '../../componentes/ModalAcao';
import { api, eNaoEncontrado } from '../../lib/api';
import { cor, entrada, listar, pesoNivelAlerta, rotulo, rotuloNivel } from '../../lib/constantes';
import { dataHora } from '../../lib/formatacao';
import { vibrar } from '../../lib/notificacoes';
import { useSessao } from '../../lib/sessao';
import { useRecarregarComTempoReal } from '../../lib/tempo-real';
import { cores, espaco, fonte, peso, texto, tingir } from '../../tema';

function resultado(r) {
  if (r.status === 'fulfilled') return { dados: r.value, erro: null };
  return { dados: null, erro: eNaoEncontrado(r.reason) ? 'Ainda não disponível no servidor.' : r.reason?.message };
}

// Quem pode validar avisos (cargos por extenso)
const QUEM_VALIDA =
  'Coordenador(a) Municipal de Proteção Civil, Vereador(a) com o pelouro da Proteção Civil ou Presidente da Câmara';

// Marca "EXERCÍCIO · " no início do texto, se ainda não disser EXERCÍCIO (os dados novos já dizem)
function comExercicio(textoAviso) {
  const t = String(textoAviso ?? '');
  return t.includes('EXERCÍCIO') ? t : `EXERCÍCIO · ${t}`;
}

export default function EcraAlertas() {
  const margens = useSafeAreaInsets();
  const { utilizador, constantes, modulos } = useSessao();
  const permissoes = utilizador?.permissoes ?? {};
  const smpc = Boolean(permissoes.protecao_civil);
  const ligada = modulos.protecao_civil;
  const [modal, perguntar] = useModalAcao();

  const [estado, setEstado] = useState(null); // { dados, erro } de /api/pc/estado
  const [lista, setLista] = useState(null); // { dados, erro } de /api/pc/alertas
  const [aAtualizar, setAAtualizar] = useState(false);
  const [emCurso, setEmCurso] = useState(null);
  const [aberto, setAberto] = useState(null); // aviso do histórico expandido

  const carregar = useCallback(async () => {
    if (!ligada) return; // extensão desligada: nem pergunta (o servidor responderia 404)
    const [e, a] = await Promise.allSettled([api('/api/pc/estado'), api('/api/pc/alertas?estado=todos&limite=60')]);
    setEstado(resultado(e));
    setLista(resultado(a));
  }, [ligada]);

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  useRecarregarComTempoReal(carregar, { recursos: ['alerta', 'pc'], tipos: ['alerta', 'pc_evento'] });

  const puxarParaAtualizar = async () => {
    setAAtualizar(true);
    await carregar();
    setAAtualizar(false);
  };

  // Terminar um aviso ativo ("fim de situação") — POST /api/pc/alertas/:id/terminar
  const terminar = async (alerta) => {
    const valores = await perguntar({
      titulo: 'Terminar aviso',
      mensagem: `«${alerta.titulo}» deixa de estar ativo e todos os trabalhadores recebem «Fim de situação». (EXERCÍCIO)`,
      textoConfirmar: 'Terminar aviso',
      varianteConfirmar: 'pc',
      campos: [{ tipo: 'texto', nome: 'mensagem', rotulo: 'Mensagem', multilinha: true }],
      aoConfirmar: (v) => api(`/api/pc/alertas/${alerta.id}/terminar`, { metodo: 'POST', corpo: v }),
    });
    if (valores) {
      vibrar('sucesso');
      carregar();
    }
  };

  // Validar e emitir um rascunho preparado por um técnico — POST /api/pc/alertas/:id/emitir
  const emitirRascunho = (alerta) => {
    Alert.alert(
      'Validar e emitir aviso',
      `Emitir o aviso ${rotuloNivel(constantes, alerta.nivel).toLowerCase()} «${alerta.titulo}»? Todos os trabalhadores são notificados. (EXERCÍCIO)`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Emitir',
          onPress: async () => {
            setEmCurso(alerta.id);
            try {
              await api(`/api/pc/alertas/${alerta.id}/emitir`, { metodo: 'POST', corpo: {} });
              vibrar('sucesso');
              await carregar();
            } catch (e) {
              vibrar('erro');
              Alert.alert('Não foi possível emitir', e.message);
            } finally {
              setEmCurso(null);
            }
          },
        },
      ],
    );
  };

  if (!ligada) return <ExtensaoDesligada extensao="protecao_civil" titulo="Alertas" />;

  if (!estado || !lista) {
    return (
      <View style={estilos.ecra}>
        <Cabecalho titulo="Alertas" subtitulo="Avisos à população — EXERCÍCIO" />
        <Carregando texto="A carregar os avisos…" />
      </View>
    );
  }

  const todos = lista.dados?.alertas ?? [];
  const ordenarPorGravidade = (a, b) => pesoNivelAlerta(constantes, b.nivel) - pesoNivelAlerta(constantes, a.nivel);
  const ativos = [...(estado.dados?.alertas_ativos ?? todos.filter((a) => a.estado === 'ativo'))].sort(ordenarPorGravidade);
  const rascunhos = smpc ? todos.filter((a) => a.estado === 'rascunho') : [];
  const historico = todos.filter((a) => a.estado === 'terminado');
  const erro = estado.erro ?? lista.erro;

  return (
    <View style={estilos.ecra}>
      <Cabecalho titulo="Alertas" subtitulo="Avisos à população — EXERCÍCIO" />
      <ScrollView
        contentContainerStyle={[estilos.conteudo, { paddingBottom: margens.bottom + espaco.xl }]}
        refreshControl={
          <RefreshControl refreshing={aAtualizar} onRefresh={puxarParaAtualizar} colors={[cores.pc]} />
        }
      >
        <View style={estilos.simulacao}>
          <Ionicons name="school-outline" size={18} color={cores.pc} />
          <Text style={estilos.simulacaoTexto}>
            Simulação para o projeto escolar: todos os avisos são EXERCÍCIOS e não são enviados à população.
          </Text>
        </View>

        {erro ? (
          <Cartao>
            <EstadoVazio compacto icone="cloud-offline-outline" cor={cores.perigo} titulo="Dados incompletos" mensagem={erro} />
          </Cartao>
        ) : null}

        {smpc ? (
          <Botao
            titulo="Emitir aviso (simulação)"
            icone="megaphone"
            variante="pc"
            tamanho="grande"
            larguraTotal
            onPress={() => router.push('/alerta-novo')}
          />
        ) : null}

        {/* ---------------- avisos em vigor */}
        <Text style={texto.seccao}>Avisos em vigor{ativos.length ? ` (${ativos.length})` : ''}</Text>
        {ativos.length === 0 ? (
          <Cartao>
            <EstadoVazio
              compacto
              icone="checkmark-circle-outline"
              cor={cores.sucesso}
              titulo="Sem avisos em vigor"
              mensagem="Quando o SMPC emitir um aviso, recebe uma notificação (com a app aberta) e o aviso aparece aqui."
            />
          </Cartao>
        ) : (
          ativos.map((a) => (
            <CartaoAlerta key={a.id} alerta={a} constantes={constantes}>
              {permissoes.pc_terminar_alertas ? (
                <Botao titulo="Terminar aviso" icone="stop-circle-outline" variante="secundario" onPress={() => terminar(a)} />
              ) : null}
            </CartaoAlerta>
          ))
        )}

        {/* ---------------- rascunhos (SMPC) */}
        {rascunhos.length ? (
          <>
            <Text style={texto.seccao}>Rascunhos por validar ({rascunhos.length})</Text>
            {rascunhos.map((a) => {
              const podeValidar = permissoes.pc_validar && (permissoes.pc_niveis ?? []).includes(a.nivel);
              return (
                <CartaoAlerta key={a.id} alerta={a} constantes={constantes}>
                  {podeValidar ? (
                    <Botao
                      titulo="Validar e emitir"
                      icone="checkmark-done"
                      variante="pc"
                      carregando={emCurso === a.id}
                      onPress={() => emitirRascunho(a)}
                    />
                  ) : (
                    <Text style={estilos.nota}>A aguardar validação ({QUEM_VALIDA}).</Text>
                  )}
                </CartaoAlerta>
              );
            })}
          </>
        ) : null}

        {/* ---------------- situação municipal */}
        <Text style={texto.seccao}>Situação municipal — EXERCÍCIO</Text>
        <SituacaoMunicipal pc={estado.dados} constantes={constantes} />

        {/* ---------------- histórico */}
        <Text style={texto.seccao}>Histórico de avisos</Text>
        <Cartao semPadding>
          {historico.length === 0 ? (
            <Text style={[estilos.nota, estilos.vazio]}>Sem avisos anteriores.</Text>
          ) : (
            historico.map((a, i) => (
              <View key={a.id}>
                <Pressable
                  onPress={() => setAberto(aberto === a.id ? null : a.id)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: aberto === a.id }}
                  style={({ pressed }) => [estilos.historico, i > 0 && estilos.separador, pressed && estilos.premido]}
                >
                  <View style={[estilos.bola, { backgroundColor: cor(constantes, 'niveis_alerta', a.nivel, cores.pc) }]} />
                  <View style={estilos.flex}>
                    <Text style={estilos.historicoTitulo} numberOfLines={aberto === a.id ? undefined : 1}>
                      {comExercicio(a.titulo)}
                    </Text>
                    <Text style={estilos.historicoMeta}>
                      {rotuloNivel(constantes, a.nivel)} · {rotulo(constantes, 'riscos', a.tipo_risco)}
                    </Text>
                    <Text style={estilos.historicoMeta}>
                      {a.terminado_em
                        ? `${dataHora(a.emitido_em)} até ${dataHora(a.terminado_em)}`
                        : `Emitido em ${dataHora(a.emitido_em)}`}
                    </Text>
                  </View>
                  <Ionicons name={aberto === a.id ? 'chevron-up' : 'chevron-down'} size={18} color={cores.desativado} />
                </Pressable>
                {aberto === a.id ? (
                  <View style={estilos.historicoAberto}>
                    <CartaoAlerta alerta={a} constantes={constantes} />
                    {a.terminado_por_nome ? (
                      <Text style={estilos.nota}>Terminado por {a.terminado_por_nome}.</Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
            ))
          )}
        </Cartao>

        {/* ---------------- legenda dos níveis */}
        <Cartao>
          <Text style={texto.seccao}>Níveis de aviso</Text>
          <View style={estilos.legenda}>
            {listar(constantes, 'niveis_alerta').map((n) => (
              <View key={n.chave} style={estilos.legendaLinha}>
                <View style={[estilos.bola, estilos.bolaLegenda, { backgroundColor: n.cor }]} />
                <Text style={estilos.legendaTexto}>
                  <Text style={estilos.legendaNivel}>{rotuloNivel(constantes, n.chave)}</Text>
                  {n.descricao ? ` — ${n.descricao}` : ''}
                </Text>
              </View>
            ))}
          </View>
        </Cartao>
      </ScrollView>
      {modal}
    </View>
  );
}

// Cartão com o "estado" da Proteção Civil municipal (GET /api/pc/estado)
function SituacaoMunicipal({ pc, constantes }) {
  if (!pc) {
    return (
      <Cartao>
        <Text style={estilos.nota}>Sem informação.</Text>
      </Cartao>
    );
  }
  const desde = (o) => (o?.desde ? `desde ${dataHora(o.desde)}${o.por_nome ? ` · ${o.por_nome}` : ''}` : null);
  // PMEPC / CCOM: "Desativado" só depois de uma desativação; se nunca foi ativado, "Não ativado"
  const interruptor = (o, corAtivo) => {
    if (o?.ativo) return { chip: { texto: 'Ativado', cor: corAtivo }, detalhe: desde(o) };
    if (o?.desde) return { chip: { texto: 'Desativado', cor: cores.textoSuave }, detalhe: desde(o) };
    return { chip: { texto: 'Não ativado', cor: cores.textoSuave }, detalhe: null };
  };
  const epm = pc.epm ?? { nivel: 0 };
  const corEpm = cor(constantes, 'niveis_epm', String(epm.nivel), cores.textoSuave);
  const classe = pc.perigo_incendio?.classe;
  const epe = pc.epe?.nivel ?? 'normal';
  const meteo = pc.avisos_meteo ?? [];

  const linhas = [
    {
      icone: 'flag-outline',
      rotulo: 'Situação de alerta municipal',
      chip: pc.situacao_alerta?.ativa
        ? { texto: 'Declarada', cor: cores.perigo }
        : { texto: 'Não declarada', cor: cores.sucesso },
      detalhe: pc.situacao_alerta?.ativa ? desde(pc.situacao_alerta) : null,
    },
    {
      icone: 'document-text-outline',
      rotulo: 'Plano Municipal de Emergência de Proteção Civil (PMEPC)',
      ...interruptor(pc.pmepc, cores.perigo),
    },
    {
      icone: 'radio-outline',
      rotulo: 'Centro de Coordenação Operacional Municipal (CCOM)',
      ...interruptor(pc.ccom, cores.pc),
    },
    {
      icone: 'speedometer-outline',
      rotulo: 'Estado de Prontidão Municipal (EPM)',
      chip: { texto: `Nível ${epm.nivel} — ${epm.rotulo ?? rotulo(constantes, 'niveis_epm', String(epm.nivel))}`, cor: corEpm },
      detalhe: entrada(constantes, 'niveis_epm', String(epm.nivel))?.objetivo ?? null,
    },
    {
      icone: 'flame-outline',
      rotulo: 'Perigo de incêndio rural',
      chip: classe
        ? { texto: rotulo(constantes, 'classes_perigo_incendio', classe), cor: cor(constantes, 'classes_perigo_incendio', classe) }
        : { texto: '—', cor: cores.textoSuave },
    },
    {
      icone: 'shield-outline',
      rotulo: 'Estado de Prontidão Especial — ANEPC (EPE)',
      chip: { texto: rotulo(constantes, 'niveis_epe', epe), cor: cor(constantes, 'niveis_epe', epe) },
    },
    {
      icone: 'rainy-outline',
      rotulo: 'Avisos meteorológicos (IPMA)',
      chip: meteo.length
        ? { texto: `${meteo.length} ${meteo.length === 1 ? 'ativo' : 'ativos'}`, cor: cores.aviso }
        : { texto: 'Nenhum', cor: cores.sucesso },
      detalhe: meteo.length
        ? meteo
            .map(
              (m) =>
                `${rotulo(constantes, 'parametros_meteo', m.parametro)} · ${rotuloNivel(constantes, m.nivel)} até ${dataHora(m.fim)}`,
            )
            .join('\n')
        : null,
    },
  ];

  return (
    <Cartao semPadding>
      {linhas.map((l, i) => (
        <View key={l.rotulo} style={[estilos.situacao, i > 0 && estilos.separador]}>
          <Ionicons name={l.icone} size={20} color={cores.textoSuave} style={estilos.situacaoIcone} />
          <View style={estilos.flex}>
            <Text style={estilos.situacaoRotulo}>{l.rotulo}</Text>
            <Chip ponto pequeno texto={l.chip.texto} cor={l.chip.cor} style={estilos.situacaoChip} />
            {l.detalhe ? <Text style={estilos.historicoMeta}>{l.detalhe}</Text> : null}
          </View>
        </View>
      ))}
    </Cartao>
  );
}

const estilos = StyleSheet.create({
  ecra: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { padding: espaco.lg, gap: espaco.md },
  flex: { flex: 1 },
  simulacao: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    padding: espaco.md,
    borderRadius: 10,
    backgroundColor: tingir(cores.pc, 0.08),
    borderWidth: 1,
    borderColor: tingir(cores.pc, 0.3),
  },
  simulacaoTexto: { flex: 1, fontSize: 13, color: '#9a3a06', lineHeight: 18 },
  nota: { fontSize: 13, color: cores.textoSuave },
  vazio: { padding: espaco.lg },
  historico: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.lg, minHeight: 56 },
  separador: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: cores.borda },
  premido: { backgroundColor: cores.primariaClara },
  bola: { width: 12, height: 12, borderRadius: 6 },
  bolaLegenda: { marginTop: 4 },
  historicoTitulo: { fontSize: fonte.normal, fontWeight: peso.medio, color: cores.texto },
  historicoMeta: { fontSize: 13, color: cores.textoSuave, marginTop: 2 },
  historicoAberto: { paddingHorizontal: espaco.md, paddingBottom: espaco.md, gap: espaco.sm },
  situacao: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.md, padding: espaco.lg },
  situacaoIcone: { marginTop: 1 },
  situacaoRotulo: { fontSize: 14, color: cores.texto, fontWeight: peso.medio },
  situacaoChip: { marginTop: 6 },
  legenda: { gap: espaco.sm, marginTop: espaco.md },
  legendaLinha: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm },
  legendaTexto: { flex: 1, fontSize: 14, color: cores.textoSuave, lineHeight: 20 },
  legendaNivel: { fontWeight: peso.forte, color: cores.texto },
});
