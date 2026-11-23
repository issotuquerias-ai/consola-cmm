// Layout raiz da app (Expo Router): todos os ecrãs ficam dentro deste ficheiro.
//
// O que faz:
//   1. Envolve a app no <SessaoProvider> (sessão, servidor, constantes).
//   2. Usa uma pilha de ecrãs (<Stack>) sem cabeçalho nativo (cada ecrã usa o componente Cabecalho).
//   3. Protege as rotas: sem sessão → /login; com sessão no /login → separadores.
//   4. Liga o tempo real enquanto houver sessão, e desliga ao sair: WebSocket se o servidor tem a
//      extensão E1 ligada (modulos.tempo_real); senão, ou se o WebSocket falhar, o "plano B"
//      (perguntar ao servidor de 15 em 15 s — ver src/lib/tempo-real.js).
//   5. Notificações: configura o handler e o canal Android, mostra uma notificação local para
//      cada mensagem 'notificacao' (do WebSocket ou da sondagem do plano B; ao voltar à app, também
//      as que se perderam entretanto) e abre o ecrã certo quando se toca nela.
//      (Ver a limitação do Expo Go explicada em src/lib/notificacoes.js. O aviso amarelo do
//      expo-notifications no Expo Go é escondido em src/lib/avisos-expo-go.js, carregado por index.js.)
import { useEffect } from 'react';
import { router, Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import {
  configurarNotificacoes,
  ligarAvisosTempoReal,
  ouvirToquesEmNotificacoes,
  pedirPermissao,
} from '../lib/notificacoes';
import { SessaoProvider, useSessao } from '../lib/sessao';
import { iniciarTempoReal, pararTempoReal } from '../lib/tempo-real';
import { cores } from '../tema';

// Handler das notificações + canal Android: logo no arranque, antes de qualquer ecrã
configurarNotificacoes();

// Rotas que se podem abrir sem sessão iniciada
const ROTAS_PUBLICAS = ['login', 'servidor'];

export default function LayoutRaiz() {
  return (
    <SessaoProvider>
      <StatusBar style="light" />
      <Navegacao />
    </SessaoProvider>
  );
}

function Navegacao() {
  const { carregando, utilizador, token, servidorUrl, modulos } = useSessao();
  const segmentos = useSegments();
  const primeiroSegmento = segmentos[0]; // ex.: '(tabs)', 'login', 'tarefa'; undefined na rota inicial
  const temSessao = Boolean(utilizador && token);
  const tempoReal = modulos.tempo_real;

  // Proteção das rotas (a rota inicial "/" é tratada em src/app/index.js)
  useEffect(() => {
    if (carregando || primeiroSegmento === undefined) return;
    const publica = ROTAS_PUBLICAS.includes(primeiroSegmento);
    if (!temSessao && !publica) router.replace('/login');
    else if (temSessao && primeiroSegmento === 'login') router.replace('/(tabs)');
  }, [carregando, temSessao, primeiroSegmento]);

  // Tempo real: liga com sessão, desliga ao terminar sessão ou ao mudar de servidor.
  // Se o servidor passar a ter (ou deixar de ter) a extensão E1, volta a ligar no modo certo.
  useEffect(() => {
    if (!temSessao || !servidorUrl) return undefined;
    iniciarTempoReal({ urlServidor: servidorUrl, token, tempoReal });
    return () => pararTempoReal();
  }, [temSessao, token, servidorUrl, tempoReal]);

  // Cada { tipo: 'notificacao' } (WebSocket ou plano B) → notificação local + vibração
  useEffect(() => ligarAvisosTempoReal(), []);

  // Com sessão: pede autorização para notificações e trata os toques nelas
  useEffect(() => {
    if (carregando || !temSessao) return undefined;
    pedirPermissao();
    return ouvirToquesEmNotificacoes();
  }, [carregando, temSessao]);

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: cores.fundo },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="index" options={{ animation: 'none' }} />
      <Stack.Screen name="login" options={{ animation: 'fade' }} />
      <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
      <Stack.Screen name="alerta-novo" options={{ animation: 'slide_from_bottom' }} />
    </Stack>
  );
}
