// Ecrã "Esta extensão está desligada neste servidor" — para quando se abre diretamente (ligação,
// notificação antiga…) um ecrã de uma extensão que o servidor tem desligada (CMM_MODULOS).
// Os separadores dessas extensões ficam escondidos; isto só aparece por esses caminhos.
// Props:
//   extensao   nome da extensão ('mapa', 'protecao_civil', …) — rótulo e código vêm das constantes
//   titulo     título do cabeçalho do ecrã (ex.: 'Mapa do concelho')
//   voltar     true = cabeçalho com seta para trás (ecrãs fora dos separadores)
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { infoExtensao, MENSAGEM_EXTENSAO_DESLIGADA, NUCLEO } from '../lib/modulos';
import { useSessao } from '../lib/sessao';
import { cores } from '../tema';
import Cabecalho from './Cabecalho';
import EstadoVazio from './EstadoVazio';

export default function ExtensaoDesligada({ extensao, titulo, voltar = false }) {
  const { constantes } = useSessao();
  const info = infoExtensao(constantes, extensao);
  return (
    <View style={estilos.ecra}>
      <Cabecalho titulo={titulo ?? info.rotulo} voltar={voltar} />
      <EstadoVazio
        icone="power-outline"
        cor={cores.textoSuave}
        titulo={MENSAGEM_EXTENSAO_DESLIGADA}
        mensagem={`A extensão «${info.rotulo}» (${info.codigo}) não está ligada neste servidor. O núcleo — ${NUCLEO.descricao.toLowerCase()} — continua disponível.`}
        acao={{
          titulo: 'Ir para o Início',
          icone: 'home-outline',
          onPress: () => router.navigate('/(tabs)'),
        }}
      />
    </View>
  );
}

const estilos = StyleSheet.create({
  ecra: { flex: 1, backgroundColor: cores.fundo },
});
