// Esconde, no ecrã do telemóvel, os avisos de desenvolvimento que o expo-notifications mostra no Expo Go.
//
// Ao ser importado no Expo Go, o expo-notifications escreve logo um aviso amarelo
// ("`expo-notifications` functionality is not fully supported in Expo Go…"). É esperado: a app usa
// apenas notificações LOCAIS, que funcionam no Expo Go (ver src/lib/notificacoes.js). O aviso
// continua a aparecer no terminal do Metro; só deixa de tapar o ecrã durante a demonstração.
//
// IMPORTANTE: este ficheiro tem de correr ANTES de qualquer import do expo-notifications. Por isso é
// importado em primeiro lugar no ponto de entrada da app (index.js, na raiz do projeto).
import { LogBox } from 'react-native';

LogBox.ignoreLogs([
  '`expo-notifications` functionality is not fully supported in Expo Go',
  'expo-notifications: Android Push notifications (remote notifications) functionality',
]);
