// "Chip" de estado: texto curto com fundo tingido da mesma cor (ex.: "A caminho" em azul).
// Props:
//   texto     texto a mostrar
//   cor       cor principal (texto e ponto); o fundo é a mesma cor com transparência
//   icone     opcional: nome de um ícone Ionicons (ex.: 'time-outline')
//   solido    true = fundo com a cor cheia e texto branco/escuro (para destacar, ex.: "NOVA")
//   pequeno   true = versão mais compacta
//   ponto     true = mostra um pequeno círculo da cor antes do texto
//   style     estilos extra
import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';

import { cores, corTextoSobre, espaco, fonte, peso, raio, tingir } from '../tema';

export default function Chip({
  texto,
  cor = cores.textoSuave,
  icone,
  solido = false,
  pequeno = false,
  ponto = false,
  style,
}) {
  const corTexto = solido ? corTextoSobre(cor) : cor;
  return (
    <View
      style={[estilos.chip, pequeno && estilos.pequeno, { backgroundColor: solido ? cor : tingir(cor, 0.12) }, style]}
    >
      {ponto ? <View style={[estilos.ponto, { backgroundColor: corTexto }]} /> : null}
      {icone ? <Ionicons name={icone} size={pequeno ? 12 : 14} color={corTexto} /> : null}
      <Text style={[estilos.texto, pequeno && estilos.textoPequeno, { color: corTexto }]} numberOfLines={1}>
        {texto}
      </Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: espaco.xs,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: raio.pilula,
  },
  pequeno: { paddingHorizontal: espaco.sm, paddingVertical: 2 },
  ponto: { width: 7, height: 7, borderRadius: 4 },
  texto: { fontSize: 13, fontWeight: peso.medio },
  textoPequeno: { fontSize: fonte.pequena - 1 },
});
