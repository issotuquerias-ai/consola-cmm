// Botão «Como chegar»: abre as direções (de carro) até à ocorrência na app de mapas do telemóvel.
//   iPhone  → pergunta qual a app: Mapas da Apple ou Google Maps;
//   Android → abre logo o Google Maps (a app, se estiver instalada; senão o browser).
// Os endereços são calculados em src/lib/mapa.js (opcoesComoChegar), onde também são testados.
// Usado no cartão do separador Mapa e no ecrã da tarefa (ao lado de «Abrir no mapa»).
// Props:
//   ocorrencia   objeto com latitude/longitude (sem coordenadas, pesquisa a morada no Google Maps)
//   variante     variante do <Botao> (padrão 'primario')
//   icone        padrão 'navigate'
//   (as restantes props passam para o <Botao>: tamanho, larguraTotal, style…)
import { Alert, Linking, Platform } from 'react-native';

import { opcoesComoChegar } from '../lib/mapa';
import Botao from './Botao';

export default function BotaoComoChegar({ ocorrencia, variante = 'primario', icone = 'navigate', ...resto }) {
  const opcoes = opcoesComoChegar(ocorrencia, Platform.OS);
  if (opcoes.length === 0) return null; // sem coordenadas nem morada

  const aoPremir = () => {
    if (opcoes.length === 1) {
      abrirEndereco(opcoes[0].url);
      return;
    }
    Alert.alert('Como chegar', 'Escolha a aplicação de mapas.', [
      ...opcoes.map((o) => ({ text: o.rotulo, onPress: () => abrirEndereco(o.url) })),
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };

  return <Botao titulo="Como chegar" icone={icone} variante={variante} onPress={aoPremir} {...resto} />;
}

// Abre o endereço na app de mapas (ou no browser). Em caso de erro explica em vez de falhar.
async function abrirEndereco(url) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Não foi possível abrir o mapa', 'Não foi possível abrir as direções neste aparelho.');
  }
}
