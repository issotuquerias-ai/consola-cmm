// Indicador de carregamento ("a carregar...").
// Props:
//   texto        opcional: frase por baixo do indicador
//   ecraInteiro  true (padrão) = ocupa o ecrã todo, com o fundo da app; false = só o espaço necessário
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { cores, espaco, fonte } from '../tema';

export default function Carregando({ texto, ecraInteiro = true }) {
  return (
    <View style={[estilos.caixa, ecraInteiro && estilos.ecraInteiro]} accessibilityRole="progressbar">
      <ActivityIndicator size="large" color={cores.primaria} />
      {texto ? <Text style={estilos.texto}>{texto}</Text> : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  caixa: { alignItems: 'center', justifyContent: 'center', padding: espaco.xl, gap: espaco.md },
  ecraInteiro: { flex: 1, backgroundColor: cores.fundo },
  texto: { fontSize: fonte.normal, color: cores.textoSuave },
});
