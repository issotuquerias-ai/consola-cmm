// Mensagem centrada para listas vazias, erros ou ecrãs "em construção".
// Props:
//   icone      nome Ionicons (padrão 'file-tray-outline')
//   titulo     frase principal (ex.: "Sem tarefas ativas")
//   mensagem   opcional: explicação mais pequena
//   acao       opcional: { titulo, onPress, icone, variante } → mostra um botão
//   cor        opcional: cor do ícone (ex.: cores.perigo para erros)
//   compacto   true = menos espaço (para usar dentro de um cartão)
import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';

import { cores, espaco, fonte, peso, tingir } from '../tema';
import Botao from './Botao';

export default function EstadoVazio({
  icone = 'file-tray-outline',
  titulo,
  mensagem,
  acao,
  cor = cores.primaria,
  compacto = false,
}) {
  return (
    <View style={[estilos.caixa, compacto && estilos.compacto]}>
      <View style={[estilos.circulo, compacto && estilos.circuloCompacto, { backgroundColor: tingir(cor, 0.1) }]}>
        <Ionicons name={icone} size={compacto ? 26 : 38} color={cor} />
      </View>
      {titulo ? <Text style={estilos.titulo}>{titulo}</Text> : null}
      {mensagem ? <Text style={estilos.mensagem}>{mensagem}</Text> : null}
      {acao ? (
        <Botao
          titulo={acao.titulo}
          onPress={acao.onPress}
          icone={acao.icone}
          variante={acao.variante ?? 'secundario'}
          style={estilos.botao}
        />
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  caixa: { alignItems: 'center', justifyContent: 'center', padding: espaco.xxl, gap: espaco.sm },
  compacto: { padding: espaco.lg },
  circulo: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: espaco.sm,
  },
  circuloCompacto: { width: 52, height: 52, borderRadius: 26, marginBottom: 0 },
  titulo: { fontSize: fonte.media, fontWeight: peso.forte, color: cores.texto, textAlign: 'center' },
  mensagem: { fontSize: fonte.normal, color: cores.textoSuave, textAlign: 'center', lineHeight: 21 },
  botao: { marginTop: espaco.md },
});
