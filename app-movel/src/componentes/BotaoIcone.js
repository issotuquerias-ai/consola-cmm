// Botões pequenos só com ícone (ou ícone + rótulo por baixo).
//
// <BotaoIcone icone="call" rotulo="Telefonar a Ana" onPress={...} cor={cores.sucesso} />
//   círculo de 44 px com fundo tingido — ex.: telefonar a um elemento da equipa.
//
// <BotaoCompacto icone="camera-outline" rotulo="Fotografia" onPress={...} carregando={false} />
//   ícone com o texto por baixo, para barras com 3–4 ações lado a lado
//   (cabem num telemóvel pequeno de 360 px, ao contrário de botões com o texto ao lado).
import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { ALVO_TOQUE, cores, espaco, peso, raio, tingir } from '../tema';

export default function BotaoIcone({ icone, rotulo, onPress, cor = cores.primaria, desativado = false, style }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={desativado}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      hitSlop={6}
      style={({ pressed }) => [
        estilos.circulo,
        { backgroundColor: tingir(desativado ? cores.desativado : cor, 0.12) },
        pressed && estilos.premido,
        style,
      ]}
    >
      <Ionicons name={icone} size={21} color={desativado ? cores.desativado : cor} />
    </Pressable>
  );
}

export function BotaoCompacto({ icone, rotulo, onPress, cor = cores.primaria, carregando = false, desativado = false }) {
  const inativo = desativado || carregando;
  return (
    <Pressable
      onPress={onPress}
      disabled={inativo}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      accessibilityState={{ disabled: inativo, busy: carregando }}
      style={({ pressed }) => [estilos.compacto, pressed && !inativo && estilos.compactoPremido]}
    >
      {carregando ? (
        <ActivityIndicator color={cor} />
      ) : (
        <Ionicons name={icone} size={22} color={desativado ? cores.desativado : cor} />
      )}
      <Text style={[estilos.rotulo, { color: desativado ? cores.desativado : cor }]} numberOfLines={2}>
        {rotulo}
      </Text>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  circulo: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  premido: { opacity: 0.7 },
  compacto: {
    flex: 1,
    minHeight: ALVO_TOQUE + 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: raio.md,
    paddingHorizontal: espaco.xs,
    paddingVertical: espaco.xs,
  },
  compactoPremido: { backgroundColor: cores.primariaClara },
  // 2 linhas no máximo: "Informar estado" não é cortado num ecrã de 360 dp
  rotulo: { fontSize: 12.5, fontWeight: peso.medio, textAlign: 'center' },
});
