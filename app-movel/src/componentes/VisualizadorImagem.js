// Fotografias em ecrã inteiro (fundo preto). Desliza para o lado para ver a seguinte.
// As fotografias estão no servidor (/uploads/...): urlAbsoluta() junta o endereço do PC.
// Props:
//   imagens   lista de anexos do detalhe da ocorrência: [{ id, url, legenda, funcionario_nome, criado_em }]
//   indice    posição da fotografia a abrir (null = fechado)
//   aoFechar  função chamada ao tocar no "X" ou no botão "voltar" do Android
import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { urlAbsoluta } from '../lib/api';
import { dataHora } from '../lib/formatacao';
import { cores, espaco, fonte, peso } from '../tema';

export default function VisualizadorImagem({ imagens = [], indice = null, aoFechar }) {
  const { width, height } = useWindowDimensions();
  const margens = useSafeAreaInsets();
  const [atual, setAtual] = useState(indice ?? 0);

  // Quando se abre outra fotografia, começa nessa (ajuste de estado sem useEffect)
  const [indiceAntes, setIndiceAntes] = useState(indice);
  if (indice !== indiceAntes) {
    setIndiceAntes(indice);
    if (indice != null) setAtual(indice);
  }

  const visivel = indice != null && imagens.length > 0;
  const imagem = imagens[atual] ?? imagens[0];

  return (
    <Modal
      visible={visivel}
      animationType="fade"
      onRequestClose={aoFechar}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={estilos.fundo}>
        <FlatList
          data={imagens}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={Math.min(indice ?? 0, Math.max(imagens.length - 1, 0))}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          keyExtractor={(a, i) => String(a.id ?? i)}
          onMomentumScrollEnd={(e) => setAtual(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => <Foto url={urlAbsoluta(item.url)} largura={width} altura={height} />}
        />

        <View style={[estilos.topo, { paddingTop: margens.top + espaco.sm }]}>
          <Text style={estilos.contador}>
            {imagens.length > 1 ? `${atual + 1} / ${imagens.length}` : 'Fotografia'}
          </Text>
          <Pressable
            onPress={aoFechar}
            accessibilityRole="button"
            accessibilityLabel="Fechar fotografia"
            hitSlop={10}
            style={estilos.fechar}
          >
            <Ionicons name="close" size={28} color="#ffffff" />
          </Pressable>
        </View>

        {imagem ? (
          <View style={[estilos.rodape, { paddingBottom: margens.bottom + espaco.lg }]}>
            {imagem.legenda ? <Text style={estilos.legenda}>{imagem.legenda}</Text> : null}
            <Text style={estilos.autor}>
              {[imagem.funcionario_nome, dataHora(imagem.criado_em)].filter(Boolean).join(' · ')}
            </Text>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

// Uma fotografia com indicador enquanto carrega (pode demorar no Wi-Fi da escola)
function Foto({ url, largura, altura }) {
  const [estado, setEstado] = useState('a_carregar'); // 'a_carregar' | 'pronta' | 'erro'
  return (
    <View style={[estilos.pagina, { width: largura, height: altura }]}>
      <Image
        source={{ uri: url }}
        style={{ width: largura, height: altura }}
        resizeMode="contain"
        onLoad={() => setEstado('pronta')}
        onError={() => setEstado('erro')}
        accessibilityIgnoresInvertColors
      />
      {estado === 'a_carregar' ? <ActivityIndicator size="large" color="#ffffff" style={estilos.indicador} /> : null}
      {estado === 'erro' ? (
        <View style={estilos.indicador}>
          <Ionicons name="image-outline" size={40} color="#9aa7b4" />
          <Text style={estilos.erro}>Não foi possível carregar a fotografia.</Text>
        </View>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  fundo: { flex: 1, backgroundColor: '#000000' },
  pagina: { alignItems: 'center', justifyContent: 'center' },
  indicador: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: espaco.sm },
  erro: { color: '#c9d3dd', fontSize: fonte.normal },
  topo: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: espaco.lg,
    paddingBottom: espaco.sm,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  contador: { color: '#ffffff', fontSize: fonte.normal, fontWeight: peso.medio },
  fechar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  rodape: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: espaco.lg,
    paddingTop: espaco.md,
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  legenda: { color: '#ffffff', fontSize: fonte.normal + 1 },
  autor: { color: cores.desativado, fontSize: 13 },
});
