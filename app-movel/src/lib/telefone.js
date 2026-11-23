// Botões "Telefonar" da app.
//
// Os números de telefone desta simulação são FICTÍCIOS (ex.: 'Ext. 5011 (fictícia)',
// 'Tlm. 9xx xxx 111 (fictício)', 'Linha interna 200 (fictícia)'), por isso a app nunca abre o
// marcador do telemóvel para eles: mostra o texto e um aviso. Num produto real, aqui faríamos
// Linking.openURL('tel:...').
// A única exceção é o 112 (número europeu de emergência), que abre mesmo o marcador.
import { Alert, Linking } from 'react-native';

export const AVISO_NUMERO_FICTICIO = 'Número fictício — numa versão real abriria a chamada.';

// true se o contacto parece um telefone (ex.: 'Ext. 5011 (fictícia)', 'Tlm. 9xx xxx 111 (fictício)');
// os contactos por e-mail (ex.: 'joana@exemplo.example') não têm botão "Telefonar"
export function temTelefone(contacto) {
  const texto = String(contacto ?? '');
  return /\d/.test(texto) && !texto.includes('@');
}

/**
 * Toque num botão "Telefonar".
 * @param {string} telefone  número tal como vem do servidor
 * @param {string} [nome]    a quem se telefona (aparece no título do aviso)
 */
export function telefonar(telefone, nome) {
  const digitos = String(telefone ?? '').replace(/[^\d]/g, '');
  if (digitos === '112') {
    Linking.openURL('tel:112').catch(() =>
      Alert.alert('Não foi possível telefonar', 'Este aparelho não faz chamadas. Use outro telefone para ligar 112.'),
    );
    return;
  }
  Alert.alert(nome ? `Telefonar a ${nome}` : 'Telefonar', [telefone, AVISO_NUMERO_FICTICIO].filter(Boolean).join('\n\n'));
}
