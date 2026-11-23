// Preparar uma fotografia antes de a enviar para o servidor.
//
// O servidor aceita fotografias até 8 MB (depois de descodificado o base64). Com a qualidade 0.5 do
// expo-image-picker quase todas ficam muito abaixo disso, mas um telemóvel com câmara de muitos
// megapíxeis (ou uma imagem grande da galeria) pode passar. Nesse caso a app NÃO envia a fotografia
// para o servidor a recusar: reduz o tamanho e a qualidade (expo-image-manipulator — funciona no
// Expo Go) e só depois envia. Se mesmo assim ficar grande demais, devolve null e o ecrã avisa.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { bytesBase64, MAX_FOTO_BYTES } from './tarefas';

// Tentativas por ordem: lado maior da imagem (px) e qualidade JPEG (0 a 1)
const TENTATIVAS = [
  { ladoMaior: 2048, qualidade: 0.4 },
  { ladoMaior: 1600, qualidade: 0.25 },
];

async function recomprimir(foto, { ladoMaior, qualidade }) {
  const contexto = ImageManipulator.manipulate(foto.uri);
  let imagem = null;
  try {
    const largura = Number(foto.width) || 0;
    const altura = Number(foto.height) || 0;
    if (Math.max(largura, altura) > ladoMaior) {
      contexto.resize(largura >= altura ? { width: ladoMaior } : { height: ladoMaior });
    }
    imagem = await contexto.renderAsync();
    const resultado = await imagem.saveAsync({ format: SaveFormat.JPEG, compress: qualidade, base64: true });
    return resultado?.base64 ?? null;
  } finally {
    // liberta a memória nativa da imagem (não espera pelo "garbage collector")
    imagem?.release?.();
    contexto.release?.();
  }
}

/**
 * Devolve { base64, mimeType, reduzida } pronto a enviar, ou null se não for possível ficar abaixo de 8 MB.
 * @param {{ uri: string, base64: string, mimeType?: string, width?: number, height?: number }} foto
 *        um "asset" do expo-image-picker (pedido com base64: true)
 */
export async function prepararFotografia(foto) {
  if (bytesBase64(foto?.base64) <= MAX_FOTO_BYTES) {
    return { base64: foto.base64, mimeType: foto.mimeType, reduzida: false };
  }
  for (const tentativa of TENTATIVAS) {
    const base64 = await recomprimir(foto, tentativa);
    if (base64 && bytesBase64(base64) <= MAX_FOTO_BYTES) {
      return { base64, mimeType: 'image/jpeg', reduzida: true };
    }
  }
  return null;
}
