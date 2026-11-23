// Localização GPS do telemóvel (expo-location — funciona no Expo Go).
//
// Usada em "Cheguei ao local": a app junta as coordenadas à mensagem do progresso, por exemplo
//   "Chegada ao local (GPS: 38.70681, -8.97394), precisão ± 15 m."
// e a chefia vê-as na linha do tempo da ocorrência (consola do PC e app). Não foi preciso mudar o servidor.
// Também usada no botão «A minha localização» do separador Mapa (centra o mapa onde a pessoa está;
// a posição não é enviada ao servidor).
//
// Regras:
//   - só pede autorização "enquanto a app está a ser usada" (nunca em segundo plano);
//   - se a pessoa recusar, se o GPS estiver desligado ou se demorar mais de 10 s, o registo da
//     chegada é feito na mesma, só sem coordenadas (o GPS nunca bloqueia o trabalho).
import * as Location from 'expo-location';

const ESPERA_MAXIMA_MS = 10000;
const IDADE_MAXIMA_ULTIMA_MS = 2 * 60 * 1000; // aceita a última posição conhecida se tiver menos de 2 min

// Espera por uma promessa no máximo "ms" milissegundos (depois disso devolve null)
function comLimite(promessa, ms) {
  let temporizador;
  const limite = new Promise((resolver) => {
    temporizador = setTimeout(() => resolver(null), ms);
  });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(temporizador));
}

function paraPosicao(local) {
  const c = local?.coords;
  if (!c || !Number.isFinite(c.latitude) || !Number.isFinite(c.longitude)) return null;
  return {
    latitude: c.latitude,
    longitude: c.longitude,
    precisao: Number.isFinite(c.accuracy) ? Math.round(c.accuracy) : null,
  };
}

/**
 * Posição atual do telemóvel.
 * @returns {Promise<{ latitude: number, longitude: number, precisao: number|null } | null>}
 *          null se não houver autorização, GPS ou resposta a tempo
 */
export async function obterPosicaoAtual() {
  try {
    let permissao = await Location.getForegroundPermissionsAsync();
    if (!permissao.granted && permissao.canAskAgain !== false) {
      permissao = await Location.requestForegroundPermissionsAsync();
    }
    if (!permissao.granted) return null;

    const atual = await comLimite(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null),
      ESPERA_MAXIMA_MS,
    );
    const posicao = paraPosicao(atual);
    if (posicao) return posicao;

    // Sem resposta a tempo (ex.: dentro de um edifício): usa a última posição conhecida, se for recente
    const ultima = await Location.getLastKnownPositionAsync({ maxAge: IDADE_MAXIMA_ULTIMA_MS }).catch(() => null);
    return paraPosicao(ultima);
  } catch {
    return null;
  }
}
