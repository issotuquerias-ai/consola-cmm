// Botão da app.
// Props:
//   titulo       texto do botão
//   onPress      função a chamar
//   variante     'primario' (azul) | 'secundario' (contorno) | 'perigo' (vermelho) | 'fantasma' (só texto)
//                | 'sucesso' (verde) | 'pc' (laranja da Proteção Civil)
//   tamanho      'normal' (48 px) | 'grande' (58 px, para as ações principais no terreno)
//   icone        opcional: nome de um ícone Ionicons
//   carregando   true = mostra um indicador e não deixa tocar outra vez
//   desativado   true = cinzento e sem efeito
//   larguraTotal true = ocupa a largura toda
//   style        estilos extra
import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { ALVO_TOQUE, cores, espaco, fonte, peso, raio } from '../tema';

const VARIANTES = {
  primario: { fundo: cores.primaria, texto: cores.textoInverso, borda: cores.primaria },
  secundario: { fundo: cores.superficie, texto: cores.primaria, borda: cores.primaria },
  perigo: { fundo: cores.perigo, texto: cores.textoInverso, borda: cores.perigo },
  fantasma: { fundo: 'transparent', texto: cores.primaria, borda: 'transparent' },
  sucesso: { fundo: cores.sucesso, texto: cores.textoInverso, borda: cores.sucesso },
  pc: { fundo: cores.pc, texto: cores.textoInverso, borda: cores.pc },
};

export default function Botao({
  titulo,
  onPress,
  variante = 'primario',
  tamanho = 'normal',
  icone,
  carregando = false,
  desativado = false,
  larguraTotal = false,
  style,
}) {
  const v = VARIANTES[variante] ?? VARIANTES.primario;
  const inativo = desativado || carregando;
  const grande = tamanho === 'grande';

  return (
    <Pressable
      onPress={onPress}
      disabled={inativo}
      accessibilityRole="button"
      accessibilityLabel={titulo}
      accessibilityState={{ disabled: inativo, busy: carregando }}
      style={({ pressed }) => [
        estilos.botao,
        grande && estilos.grande,
        larguraTotal && estilos.larguraTotal,
        { backgroundColor: v.fundo, borderColor: v.borda },
        desativado && estilos.desativado,
        pressed && !inativo && estilos.premido,
        style,
      ]}
    >
      {carregando ? (
        <ActivityIndicator color={v.texto} />
      ) : (
        <>
          {icone ? (
            <Ionicons name={icone} size={grande ? 22 : 18} color={desativado ? cores.textoSuave : v.texto} />
          ) : null}
          <Text
            style={[estilos.texto, grande && estilos.textoGrande, { color: desativado ? cores.textoSuave : v.texto }]}
            numberOfLines={2}
          >
            {titulo}
          </Text>
        </>
      )}
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  botao: {
    minHeight: ALVO_TOQUE,
    paddingHorizontal: espaco.lg,
    paddingVertical: 6,
    borderRadius: raio.md,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: espaco.sm,
  },
  grande: { minHeight: 58, paddingHorizontal: espaco.xl },
  larguraTotal: { alignSelf: 'stretch' },
  desativado: { backgroundColor: cores.borda, borderColor: cores.borda },
  premido: { opacity: 0.8 },
  // Em ecrãs estreitos (360 dp) o texto passa para 2 linhas em vez de ser cortado
  texto: { fontSize: fonte.normal, fontWeight: peso.forte, textAlign: 'center', flexShrink: 1 },
  textoGrande: { fontSize: fonte.media },
});
