// Ponto de entrada da app (package.json → "main": "index.js").
// 1. Primeiro, configurações que têm de correr antes de tudo (esconder avisos do Expo Go).
// 2. Por último, o expo-router/entry, que regista a app e carrega os ecrãs de src/app.
// (Padrão "Custom entry point" da documentação do Expo Router.)
import './src/lib/avisos-expo-go';
import 'expo-router/entry';
