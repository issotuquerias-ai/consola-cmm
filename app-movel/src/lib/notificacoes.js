// Notificações no telemóvel.
//
// LIMITAÇÃO DO EXPO GO (importante para a defesa da PAP):
//   Desde o SDK 53, o Expo Go em Android NÃO recebe notificações push remotas (Expo Push / FCM),
//   e não corre tarefas em segundo plano. Por isso esta app funciona assim:
//     1. Enquanto a app está aberta, mantém um WebSocket ligado ao servidor (tempo-real.js) ou,
//        se o servidor tem o tempo real (E1) desligado ou o WebSocket falhar, pergunta ao servidor
//        de 15 em 15 s ("plano B") — as notificações novas chegam na mesma mensagem.
//     2. Quando chega uma mensagem { tipo: 'notificacao' }, mostramos de imediato uma
//        NOTIFICAÇÃO LOCAL (scheduleNotificationAsync — funciona no Expo Go) e o telemóvel vibra.
//        (As das extensões desligadas no servidor — obras, assiduidade, Proteção Civil — não aparecem.)
//     3. Tocar na notificação abre a tarefa ou o alerta correspondente.
//     4. Quando a app volta ao primeiro plano, religa e volta a pedir as listas: nada se perde,
//        porque as notificações ficam guardadas no servidor (GET /api/notificacoes).
//        Além disso, no evento 'retomar' pedimos as últimas notificações por ler e mostramos
//        as que chegaram enquanto a app estava em segundo plano (e que ainda não foram mostradas).
//   Num produto real criaríamos uma "development build" e usaríamos Expo Push / FCM para as
//   notificações chegarem também com a app fechada.
//   Nota: ao importar expo-notifications, o Expo Go escreve o aviso
//   "expo-notifications functionality is not fully supported in Expo Go" — é normal. No ecrã do
//   telemóvel fica escondido (LogBox.ignoreLogs em src/lib/avisos-expo-go.js); no terminal continua.
//
// API do SDK 57 usada (docs.expo.dev/versions/v57.0.0/sdk/notifications):
//   setNotificationHandler → { shouldShowBanner, shouldShowList, shouldPlaySound, shouldSetBadge }
//   setNotificationChannelAsync (Android: o canal tem de existir ANTES de pedir permissão)
//   scheduleNotificationAsync com trigger { channelId } (Android) ou null (iOS) = imediata
//   addNotificationResponseReceivedListener / getLastNotificationResponse (toques)
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { router, useFocusEffect } from 'expo-router';

import { api } from './api';
import { modulosAtuais, notificacaoVisivel } from './modulos';
import { emit, on } from './tempo-real';

export const CANAL_TAREFAS = 'tarefas';

let preparacao = null; // promessa da configuração (para só correr uma vez)

/**
 * Define como as notificações aparecem com a app aberta e cria o canal Android.
 * Chamado uma vez, no arranque (layout raiz). Pode ser chamado várias vezes sem problema.
 */
export function configurarNotificacoes() {
  if (preparacao) return preparacao;

  // Sem handler, no SDK 57 as notificações NÃO aparecem com a app em primeiro plano.
  // Tem de responder em menos de 3 s.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  preparacao = (async () => {
    if (Platform.OS !== 'android') return;
    try {
      // Importância MAX = aparece como "banner" no topo do ecrã, com som e vibração
      await Notifications.setNotificationChannelAsync(CANAL_TAREFAS, {
        name: 'Tarefas e alertas',
        description: 'Novas tarefas, atualizações de ocorrências e avisos de Proteção Civil.',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 300, 200, 300],
        enableVibrate: true,
        lightColor: '#0e4f86',
      });
    } catch (erro) {
      console.warn('Não foi possível criar o canal de notificações:', erro);
    }
  })();
  return preparacao;
}

/**
 * Estado da permissão de notificações.
 * @returns {Promise<{ estado: 'concedida'|'negada'|'por_decidir', podePedir: boolean }>}
 */
export async function obterEstadoPermissao() {
  try {
    const atual = await Notifications.getPermissionsAsync();
    return { estado: traduzirEstado(atual), podePedir: atual.canAskAgain !== false };
  } catch {
    return { estado: 'negada', podePedir: false };
  }
}

/**
 * Pede autorização para mostrar notificações (só pergunta se ainda não foi decidido).
 * @returns {Promise<boolean>} true se pode mostrar notificações
 */
export async function pedirPermissao() {
  await configurarNotificacoes(); // Android 13+: o pedido só aparece se já existir um canal
  try {
    const atual = await Notifications.getPermissionsAsync();
    if (traduzirEstado(atual) === 'concedida') return true;
    if (atual.canAskAgain === false) return false;
    const pedido = await Notifications.requestPermissionsAsync();
    return traduzirEstado(pedido) === 'concedida';
  } catch {
    return false;
  }
}

function traduzirEstado(resposta) {
  // No iOS o estado "provisório" também permite mostrar notificações
  const iosAutorizado =
    resposta?.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL ||
    resposta?.ios?.status === Notifications.IosAuthorizationStatus.AUTHORIZED;
  if (resposta?.granted || resposta?.status === 'granted' || iosAutorizado) return 'concedida';
  if (resposta?.status === 'denied') return 'negada';
  return 'por_decidir';
}

/**
 * Mostra JÁ uma notificação local.
 * @param {{ titulo: string, mensagem?: string, dados?: object }} conteudo
 *   dados: { ref_tipo, ref_id, notificacao_id } — usados ao tocar para abrir o ecrã certo
 */
export async function mostrarNotificacaoLocal({ titulo, mensagem = '', dados = {} }) {
  await configurarNotificacoes();
  try {
    return await Notifications.scheduleNotificationAsync({
      content: { title: titulo, body: mensagem ?? '', data: dados, sound: true },
      // Entrega imediata: no Android indicamos o canal; no iOS basta null
      trigger: Platform.OS === 'android' ? { channelId: CANAL_TAREFAS } : null,
    });
  } catch (erro) {
    console.warn('Não foi possível mostrar a notificação:', erro);
    return null;
  }
}

/**
 * Vibração curta (expo-haptics).
 * @param {'aviso'|'sucesso'|'erro'|'leve'} tipo
 */
export function vibrar(tipo = 'leve') {
  const tipos = {
    aviso: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
    sucesso: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
    erro: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
    leve: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  };
  (tipos[tipo] ?? tipos.leve)().catch(() => {});
}

/**
 * Para onde vai a app quando se toca numa notificação.
 * @param {{ ref_tipo?: string, ref_id?: number }} dados
 * @returns {string} caminho do Expo Router
 */
export function rotaDaNotificacao(dados = {}) {
  const { ref_tipo: refTipo, ref_id: refId } = dados ?? {};
  if (refTipo === 'ocorrencia' && refId) return `/tarefa/${refId}`;
  if (refTipo === 'alerta' || refTipo === 'pc_evento' || dados?.tipo === 'alerta') return '/alertas';
  // Assiduidade (falta, justificação...): o cartão "Hoje" está no Início
  if (refTipo === 'assiduidade' || dados?.tipo === 'assiduidade') return '/(tabs)';
  return '/notificacoes';
}

// Rotas que são separadores: usamos router.navigate (volta aos separadores que já estão abertos,
// em vez de empilhar uma segunda cópia deles)
const ROTAS_SEPARADORES = ['/(tabs)', '/alertas', '/tarefas', '/unidade', '/perfil'];

// Marca uma notificação como lida no servidor e avisa os ecrãs (para atualizar o contador)
export async function marcarComoLida(notificacaoId) {
  if (!notificacaoId) return;
  try {
    await api(`/api/notificacoes/${notificacaoId}/lida`, { metodo: 'POST' });
  } finally {
    emit('notificacoes_lidas', { id: notificacaoId });
  }
}

export async function marcarTodasComoLidas() {
  try {
    await api('/api/notificacoes/lidas', { metodo: 'POST' });
  } finally {
    emit('notificacoes_lidas', {});
  }
}

// Abre o ecrã de uma notificação (da lista ou de um toque na notificação do sistema)
export function abrirNotificacao(dados = {}) {
  if (dados?.notificacao_id) marcarComoLida(dados.notificacao_id).catch(() => {});
  const rota = rotaDaNotificacao(dados);
  if (ROTAS_SEPARADORES.includes(rota)) router.navigate(rota);
  else router.push(rota);
}

// ---------------------------------------------------------------------------
// Notificações locais a partir do tempo real (e recuperação das que se perderam)
// ---------------------------------------------------------------------------
// Ids das notificações já mostradas (ou já conhecidas) neste telemóvel, para nunca mostrar a mesma
// duas vezes. Fica em memória: se a app for fechada, a nova "linha de base" é feita ao ligar.
const mostradas = new Set();
let linhaBaseFeita = false;
let maiorIdBase = 0; // maior id por ler no momento da linha de base

function mostrarDoServidor(n) {
  mostrarNotificacaoLocal({
    titulo: n.titulo,
    mensagem: n.mensagem ?? '',
    dados: { notificacao_id: n.id, tipo: n.tipo, ref_tipo: n.ref_tipo, ref_id: n.ref_id },
  });
}

// Ao ligar pela 1.ª vez (depois de entrar ou de abrir a app): as que já estão por ler contam como
// "conhecidas" (o sino mostra-as) — não fazem tocar o telemóvel.
async function definirLinhaBase() {
  try {
    const dados = await api('/api/notificacoes?nao_lidas=1&limite=200');
    for (const n of dados?.notificacoes ?? []) {
      mostradas.add(n.id);
      maiorIdBase = Math.max(maiorIdBase, Number(n.id) || 0);
    }
    linhaBaseFeita = true;
  } catch {
    // sem ligação: tenta outra vez no próximo 'retomar'
  }
}

// 'retomar' (app voltou ao primeiro plano ou religou): pede as últimas 5 por ler e mostra
// as que chegaram entretanto e ainda não tinham sido mostradas.
async function recuperarPerdidas() {
  if (!linhaBaseFeita) {
    await definirLinhaBase();
    return;
  }
  let lista;
  try {
    lista = (await api('/api/notificacoes?nao_lidas=1&limite=5'))?.notificacoes ?? [];
  } catch {
    return; // sem ligação ou sessão terminada: nada a fazer
  }
  // Da mais antiga para a mais recente (a mais recente fica no topo da gaveta de notificações)
  const novas = lista.filter((n) => !mostradas.has(n.id) && (Number(n.id) || 0) > maiorIdBase).reverse();
  if (novas.length === 0) return;
  for (const n of novas) {
    mostradas.add(n.id);
    mostrarDoServidor(n);
  }
  vibrar(novas.some((n) => n.urgente) ? 'aviso' : 'leve');
}

/**
 * Liga o tempo real às notificações locais: cada { tipo: 'notificacao' } recebido (pelo WebSocket
 * ou pela sondagem do plano B — é a mesma mensagem) aparece no telemóvel; ao retomar, mostra as que
 * se perderam. Devolve a função para desligar. (Usado no layout raiz.)
 */
export function ligarAvisosTempoReal() {
  const cancelar = [
    on('notificacao', (mensagem) => {
      const n = mensagem?.notificacao;
      if (!n || !notificacaoVisivel(n, modulosAtuais())) return;
      if (n.id != null) {
        if (mostradas.has(n.id)) return;
        mostradas.add(n.id);
      }
      mostrarDoServidor(n);
      vibrar(n.urgente ? 'aviso' : 'leve');
    }),
    on('ligacao', (estado) => {
      if (estado?.ligado && estado.primeira) {
        // Nova sessão (ou outro servidor/utilizador): os ids antigos podem repetir-se noutra base de
        // dados, por isso esquecemo-los — a linha de base volta a marcar as que estão por ler
        mostradas.clear();
        linhaBaseFeita = false;
        maiorIdBase = 0;
        definirLinhaBase();
      }
    }),
    on('retomar', () => {
      recuperarPerdidas();
    }),
  ];
  return () => cancelar.forEach((c) => c());
}

/**
 * Trata os toques nas notificações do sistema (incluindo a que abriu a app, se houver).
 * Devolve a função para desligar. (Usado no layout raiz, só com sessão iniciada.)
 */
export function ouvirToquesEmNotificacoes() {
  const tratadas = new Set();
  const tratar = (resposta) => {
    if (!resposta) return;
    if (resposta.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const id = resposta.notification?.request?.identifier;
    if (id && tratadas.has(id)) return;
    if (id) tratadas.add(id);
    // Limpa a "última resposta" guardada pelo sistema, para não voltar a abrir este ecrã
    // (por exemplo depois de terminar sessão e entrar outra vez)
    try {
      Notifications.clearLastNotificationResponse();
    } catch {
      // não disponível nesta plataforma
    }
    abrirNotificacao(resposta.notification?.request?.content?.data ?? {});
  };

  const subscricao = Notifications.addNotificationResponseReceivedListener(tratar);

  // Toque que abriu a app (se a app estava fechada)
  try {
    tratar(Notifications.getLastNotificationResponse());
  } catch {
    // não disponível nesta plataforma
  }

  return () => subscricao.remove();
}

/**
 * Número de notificações por ler (para o sino com "badge").
 * Atualiza ao entrar no ecrã, quando chega uma notificação e quando alguma é marcada como lida.
 * @returns {{ naoLidas: number, recarregar: () => Promise<void> }}
 */
export function useNaoLidas() {
  const [naoLidas, setNaoLidas] = useState(0);

  const recarregar = useCallback(async () => {
    try {
      const dados = await api('/api/notificacoes?nao_lidas=1&limite=1');
      setNaoLidas(Number(dados?.nao_lidas) || 0);
    } catch {
      // sem ligação ou rota ainda inexistente: mantém o valor anterior
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      recarregar();
    }, [recarregar]),
  );

  useEffect(() => {
    const cancelar = [
      on('notificacao', (mensagem) => {
        if (notificacaoVisivel(mensagem?.notificacao, modulosAtuais())) setNaoLidas((n) => n + 1);
      }),
      on('notificacoes_lidas', recarregar),
      on('retomar', recarregar),
    ];
    return () => cancelar.forEach((c) => c());
  }, [recarregar]);

  return { naoLidas, recarregar };
}
