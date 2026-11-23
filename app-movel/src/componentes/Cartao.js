// Cartão branco com cantos arredondados e sombra leve (base de quase todas as listas).
// Props:
//   onPress     opcional: torna o cartão tocável (com efeito ao premir)
//   faixaCor    opcional: faixa colorida à esquerda (ex.: cor da prioridade da tarefa)
//   semPadding  true para controlar o espaçamento interior por fora
//   style       estilos extra para o cartão
//   acessibilidade  texto lido pelo leitor de ecrã (quando é tocável)
import { Pressable, StyleSheet, View } from 'react-native';

import { cores, espaco, raio, sombra } from '../tema';

export default function Cartao({ children, onPress, faixaCor, semPadding = false, style, acessibilidade }) {
  const conteudo = (
    <>
      {faixaCor ? <View style={[estilos.faixa, { backgroundColor: faixaCor }]} /> : null}
      <View style={[estilos.interior, !semPadding && estilos.comPadding, faixaCor && estilos.comFaixa]}>
        {children}
      </View>
    </>
  );

  if (!onPress) return <View style={[estilos.cartao, style]}>{conteudo}</View>;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={acessibilidade}
      android_ripple={{ color: cores.primariaClara }}
      style={({ pressed }) => [estilos.cartao, pressed && estilos.premido, style]}
    >
      {conteudo}
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  cartao: {
    backgroundColor: cores.superficie,
    borderRadius: raio.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: cores.borda,
    overflow: 'hidden',
    flexDirection: 'row',
    ...sombra(1),
  },
  interior: { flex: 1 },
  comPadding: { padding: espaco.lg },
  comFaixa: { paddingLeft: espaco.md },
  faixa: { width: 5 },
  premido: { opacity: 0.85 },
});
