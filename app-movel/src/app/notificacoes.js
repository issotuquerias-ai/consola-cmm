// Lista de notificações (/notificacoes) — aberta pelo sino do Início.
//   GET /api/notificacoes?limite=100 → { notificacoes, nao_lidas }
//   As por ler aparecem a negrito, com um ponto azul.
//   "Marcar todas como lidas" e o toque numa notificação usam as funções de lib/notificacoes.js
//   (marcarTodasComoLidas / abrirNotificacao), que avisam o resto da app → o número no sino atualiza.
//   Toque: ocorrência/tarefa → /tarefa/[id]; aviso de Proteção Civil → separador Alertas;
//   assiduidade (ex.: falta registada) → Início (cartão "Hoje").
import { useCallback, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Botao from '../componentes/Botao';
import Cabecalho from '../componentes/Cabecalho';
import Carregando from '../componentes/Carregando';
import Chip from '../componentes/Chip';
import EstadoVazio from '../componentes/EstadoVazio';
import { api } from '../lib/api';
import { rotulo } from '../lib/constantes';
import { tempoRelativo } from '../lib/formatacao';
import { abrirNotificacao, marcarComoLida, marcarTodasComoLidas, rotaDaNotificacao } from '../lib/notificacoes';
import { useSessao } from '../lib/sessao';
import { useRecarregarComTempoReal } from '../lib/tempo-real';
import { cores, espaco, fonte, peso, raio, tingir } from '../tema';

// Ícone e cor de cada tipo de notificação (constantes.tipos_notificacao)
const ESTILO_TIPO = {
  tarefa: { icone: 'clipboard', cor: cores.primaria },
  ocorrencia: { icone: 'document-text', cor: cores.acento },
  alerta: { icone: 'warning', cor: cores.pc },
  protecao_civil: { icone: 'shield', cor: cores.pc },
  assiduidade: { icone: 'calendar', cor: '#7c3aed' },
  obra: { icone: 'construct', cor: '#2563eb' },
  sistema: { icone: 'information-circle', cor: cores.textoSuave },
};

export default function EcraNotificacoes() {
  const margens = useSafeAreaInsets();
  const { constantes } = useSessao();
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState(null);
  const [aAtualizar, setAAtualizar] = useState(false);
  const [aMarcar, setAMarcar] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const dados = await api('/api/notificacoes?limite=100');
      setLista(dados?.notificacoes ?? []);
      setErro(null);
    } catch (e) {
      setErro(e.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  // Chegou uma notificação nova enquanto o ecrã está aberto → aparece no topo
  useRecarregarComTempoReal(carregar, { tipos: ['notificacao'] });

  const puxarParaAtualizar = async () => {
    setAAtualizar(true);
    await carregar();
    setAAtualizar(false);
  };

  const naoLidas = (lista ?? []).filter((n) => !n.lida).length;

  const marcarTodas = async () => {
    setAMarcar(true);
    try {
      await marcarTodasComoLidas();
      setLista((l) => (l ?? []).map((n) => ({ ...n, lida: 1 })));
    } catch (e) {
      Alert.alert('Não foi possível marcar como lidas', e.message);
    } finally {
      setAMarcar(false);
    }
  };

  const abrir = (n) => {
    if (!n.lida) setLista((l) => (l ?? []).map((x) => (x.id === n.id ? { ...x, lida: 1 } : x)));
    const dados = { notificacao_id: n.lida ? undefined : n.id, tipo: n.tipo, ref_tipo: n.ref_tipo, ref_id: n.ref_id };
    // Sem destino (ex.: mensagem do sistema): só marca como lida e fica neste ecrã
    if (rotaDaNotificacao(dados) === '/notificacoes') {
      if (!n.lida) marcarComoLida(n.id).catch(() => {});
      return;
    }
    abrirNotificacao(dados);
  };

  return (
    <View style={estilos.ecra}>
      <Cabecalho
        titulo="Notificações"
        subtitulo={lista ? (naoLidas ? `${naoLidas} por ler` : 'Todas lidas') : undefined}
        voltar
      />
      {lista === null ? (
        erro ? (
          <EstadoVazio
            icone="cloud-offline-outline"
            cor={cores.perigo}
            titulo="Não foi possível carregar as notificações"
            mensagem={erro}
            acao={{ titulo: 'Tentar novamente', icone: 'refresh-outline', onPress: puxarParaAtualizar }}
          />
        ) : (
          <Carregando texto="A carregar as notificações…" />
        )
      ) : (
        <FlatList
          data={lista}
          keyExtractor={(n) => String(n.id)}
          contentContainerStyle={[estilos.lista, { paddingBottom: margens.bottom + espaco.xl }]}
          refreshControl={
            <RefreshControl refreshing={aAtualizar} onRefresh={puxarParaAtualizar} colors={[cores.primaria]} />
          }
          ListHeaderComponent={
            naoLidas ? (
              <Botao
                titulo="Marcar todas como lidas"
                icone="checkmark-done-outline"
                variante="secundario"
                carregando={aMarcar}
                onPress={marcarTodas}
                style={estilos.botaoTodas}
              />
            ) : null
          }
          ListEmptyComponent={
            <EstadoVazio
              icone="notifications-off-outline"
              titulo="Sem notificações"
              mensagem="As tarefas e os avisos que receber aparecem aqui."
            />
          }
          renderItem={({ item: n }) => {
            const estilo = ESTILO_TIPO[n.tipo] ?? ESTILO_TIPO.sistema;
            const porLer = !n.lida;
            const tipo = rotulo(constantes, 'tipos_notificacao', n.tipo);
            const quando = tempoRelativo(n.criada_em);
            return (
              <Pressable
                onPress={() => abrir(n)}
                accessibilityRole="button"
                accessibilityLabel={[porLer ? 'Por ler' : null, tipo, n.urgente ? 'Urgente' : null, n.titulo, n.mensagem, quando]
                  .filter(Boolean)
                  .join('. ')}
                android_ripple={{ color: cores.primariaClara }}
                style={({ pressed }) => [estilos.item, porLer && estilos.itemPorLer, pressed && estilos.premido]}
              >
                <View style={[estilos.icone, { backgroundColor: tingir(estilo.cor, 0.12) }]}>
                  <Ionicons name={estilo.icone} size={20} color={estilo.cor} />
                </View>
                <View style={estilos.textos}>
                  <View style={estilos.topo}>
                    <Text style={[estilos.tipo, { color: estilo.cor }]} numberOfLines={1}>
                      {tipo}
                    </Text>
                    {n.urgente ? <Chip pequeno solido texto="URGENTE" cor={cores.perigo} /> : null}
                    <View style={estilos.flex} />
                    <Text style={estilos.quando}>{quando}</Text>
                  </View>
                  <Text style={[estilos.titulo, porLer && estilos.tituloPorLer]} numberOfLines={2}>
                    {n.titulo}
                  </Text>
                  {n.mensagem ? (
                    <Text style={estilos.mensagem} numberOfLines={3}>
                      {n.mensagem}
                    </Text>
                  ) : null}
                </View>
                {porLer ? <View style={estilos.ponto} /> : null}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  ecra: { flex: 1, backgroundColor: cores.fundo },
  flex: { flex: 1 },
  lista: { padding: espaco.lg, gap: espaco.sm, flexGrow: 1 },
  botaoTodas: { marginBottom: espaco.sm },
  item: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: espaco.md,
    padding: espaco.md,
    minHeight: 64,
    backgroundColor: cores.superficie,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.borda,
  },
  itemPorLer: { borderColor: tingir(cores.primaria, 0.45), backgroundColor: '#f7fbff' },
  premido: { opacity: 0.85 },
  icone: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  textos: { flex: 1, gap: 3 },
  topo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  // flexShrink: um tipo comprido ("Aviso de Proteção Civil") encolhe em vez de empurrar a hora para fora
  tipo: { flexShrink: 1, fontSize: 12, fontWeight: peso.forte, textTransform: 'uppercase', letterSpacing: 0.3 },
  quando: { fontSize: 12, color: cores.textoSuave },
  titulo: { fontSize: fonte.normal, color: cores.texto, fontWeight: peso.normal },
  tituloPorLer: { fontWeight: peso.forte },
  mensagem: { fontSize: 14, color: cores.textoSuave, lineHeight: 19 },
  ponto: { width: 10, height: 10, borderRadius: 5, backgroundColor: cores.primaria, marginTop: 6 },
});
