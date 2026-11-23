// Cabeçalho azul-escuro do topo dos ecrãs (respeita a zona da câmara/barra de estado).
// Os ecrãs usam este cabeçalho em vez do cabeçalho do navegador (headerShown: false).
// Props:
//   titulo      texto principal
//   subtitulo   opcional: linha mais pequena por baixo
//   voltar      true = botão "voltar" (router.back); ou uma função própria
//   direita     opcional: elementos à direita (ex.: <BotaoCabecalho icone="notifications-outline" />)
//   children    opcional: conteúdo extra dentro da zona azul (ex.: separadores)
//
// Também exporta <BotaoCabecalho icone onPress badge rotulo /> — botão redondo com contador.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ALVO_TOQUE, cores, espaco, fonte, peso } from '../tema';

export default function Cabecalho({ titulo, subtitulo, voltar = false, direita, children }) {
  const margens = useSafeAreaInsets();

  const aoVoltar = () => {
    if (typeof voltar === 'function') return voltar();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <View style={[estilos.cabecalho, { paddingTop: margens.top + espaco.sm }]}>
      <View style={estilos.linha}>
        {voltar ? <BotaoCabecalho icone="chevron-back" rotulo="Voltar" onPress={aoVoltar} /> : null}
        <View style={[estilos.textos, !voltar && estilos.semVoltar]}>
          <Text style={estilos.titulo} numberOfLines={1} accessibilityRole="header">
            {titulo}
          </Text>
          {subtitulo ? (
            <Text style={estilos.subtitulo} numberOfLines={1}>
              {subtitulo}
            </Text>
          ) : null}
        </View>
        {direita ? <View style={estilos.direita}>{direita}</View> : null}
      </View>
      {children ? <View style={estilos.extra}>{children}</View> : null}
    </View>
  );
}

export function BotaoCabecalho({ icone, onPress, badge = 0, rotulo }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      hitSlop={6}
      style={({ pressed }) => [estilos.botao, pressed && estilos.botaoPremido]}
    >
      <Ionicons name={icone} size={24} color={cores.textoInverso} />
      {badge > 0 ? (
        <View style={estilos.badge}>
          <Text style={estilos.badgeTexto}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  cabecalho: {
    backgroundColor: cores.primariaEscura,
    paddingHorizontal: espaco.md,
    paddingBottom: espaco.md,
  },
  linha: { flexDirection: 'row', alignItems: 'center', minHeight: ALVO_TOQUE, gap: espaco.xs },
  textos: { flex: 1 },
  semVoltar: { paddingLeft: espaco.xs },
  titulo: { color: cores.textoInverso, fontSize: fonte.grande, fontWeight: peso.forte },
  subtitulo: { color: '#c9d8e8', fontSize: 13, marginTop: 1 },
  direita: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs },
  extra: { marginTop: espaco.md },
  botao: {
    width: ALVO_TOQUE - 4,
    height: ALVO_TOQUE - 4,
    borderRadius: ALVO_TOQUE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoPremido: { backgroundColor: 'rgba(255,255,255,0.15)' },
  badge: {
    position: 'absolute',
    top: 4,
    right: 2,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: cores.perigo,
    borderWidth: 1.5,
    borderColor: cores.primariaEscura,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeTexto: { color: cores.textoInverso, fontSize: 10, fontWeight: peso.forte },
});
