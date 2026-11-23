// Endereço do servidor (o PC onde corre a consola, porta 3000).
//
// Como o telemóvel descobre o IP do PC:
//   Durante o desenvolvimento, o Expo diz-nos de onde veio a app em Constants.expoConfig.hostUri,
//   por exemplo "192.168.1.94:8081" (IP do PC + porta do Metro). Basta trocar a porta 8081 pela 3000.
//   Se isso não funcionar (modo túnel, outra rede...), o utilizador escreve o endereço no ecrã
//   "Servidor" e nós guardamos essa escolha no AsyncStorage (não é informação secreta).
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

export const PORTA_SERVIDOR = 3000;
const CHAVE_URL = 'cmm.servidor_url';

// Endereço calculado automaticamente: http://<ip do PC>:3000
export function urlServidorPadrao() {
  // Opcional: ficheiro .env com EXPO_PUBLIC_API_URL=http://192.168.1.50:3000
  const doAmbiente = process.env.EXPO_PUBLIC_API_URL;
  if (doAmbiente) return normalizarEndereco(doAmbiente) ?? doAmbiente;

  const hostUri = Constants.expoConfig?.hostUri; // ex.: "192.168.1.94:8081" (só existe em desenvolvimento)
  const host = hostUri ? hostUri.split(':')[0] : 'localhost';
  return `http://${host}:${PORTA_SERVIDOR}`;
}

// Converte o que o utilizador escreveu num endereço completo.
//   '192.168.1.50'              → 'http://192.168.1.50:3000'
//   '192.168.1.50:3001'         → 'http://192.168.1.50:3001'
//   'http://192.168.1.50:3000/' → 'http://192.168.1.50:3000'
// Devolve null se o texto não parecer um endereço.
export function normalizarEndereco(texto) {
  let valor = String(texto ?? '')
    .trim()
    .replace(/\/+$/, '');
  if (!valor) return null;
  if (!/^https?:\/\//i.test(valor)) valor = `http://${valor}`;
  const partes = valor.match(/^(https?):\/\/([^/:\s]+)(?::(\d{1,5}))?$/i);
  if (!partes) return null;
  const [, protocolo, host, porta] = partes;
  return `${protocolo.toLowerCase()}://${host}:${porta ?? PORTA_SERVIDOR}`;
}

// Endereço em uso: o guardado pelo utilizador ou, se não houver, o automático
export async function obterUrlServidor() {
  try {
    const guardado = await AsyncStorage.getItem(CHAVE_URL);
    if (guardado) return guardado;
  } catch {
    // sem armazenamento disponível → usa o automático
  }
  return urlServidorPadrao();
}

// Guarda o endereço escolhido. Com null (ou vazio) volta ao automático.
export async function guardarUrlServidor(url) {
  if (!url) {
    await AsyncStorage.removeItem(CHAVE_URL);
    return urlServidorPadrao();
  }
  await AsyncStorage.setItem(CHAVE_URL, url);
  return url;
}

// true se o endereço em uso foi escrito à mão (e não detetado automaticamente)
export async function enderecoPersonalizado() {
  try {
    return Boolean(await AsyncStorage.getItem(CHAVE_URL));
  } catch {
    return false;
  }
}

// Endereço do WebSocket: http://ip:3000 → ws://ip:3000/ws?token=...
export function urlWebSocket(urlServidor, token) {
  const base = String(urlServidor).replace(/^http/i, 'ws');
  return `${base}/ws?token=${encodeURIComponent(token)}`;
}

// Versão curta para mostrar ao utilizador: 'http://192.168.1.50:3000' → '192.168.1.50:3000'
export function descreverEndereco(url) {
  return String(url ?? '').replace(/^https?:\/\//i, '');
}
