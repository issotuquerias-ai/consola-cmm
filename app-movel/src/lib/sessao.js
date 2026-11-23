// Sessão do utilizador (React Context).
//
// O <SessaoProvider> envolve toda a app (src/app/_layout.js) e guarda:
//   carregando      true enquanto se lê o token guardado e se valida no servidor
//   utilizador      objeto "utilizador" do servidor (spec 02 §3) ou null
//   token           token da sessão (guardado no expo-secure-store, que é cifrado)
//   constantes      enumerações de GET /api/constantes (rótulos e cores) — ver constantes.js
//   modulos         extensões ligadas neste servidor ({ tempo_real, fotografias, mapa, obras,
//                   assiduidade, protecao_civil } → true/false — ver modulos.js); o núcleo está sempre ligado
//   servidorUrl     endereço em uso, ex.: 'http://192.168.1.50:3000'
//   ligado          true/false conforme o último contacto com o servidor (null = ainda a testar)
//   mensagemSessao  aviso a mostrar no login (ex.: "A sessão expirou")
//   entrar(funcionarioId, perfil, senha)  → faz login (dispositivo 'movel') e volta a pedir as constantes
//                                           (o servidor pode ter sido reiniciado com outros módulos)
//   sair()                                → termina a sessão no servidor e no telemóvel
//   atualizarUtilizador()                 → volta a pedir GET /api/auth/eu
//   definirServidor(url)                  → muda o endereço do servidor (null = automático)
//   verificarLigacao()                    → testa o servidor e recarrega as constantes
// Quando a app volta ao primeiro plano ('retomar'), as constantes são pedidas de novo; se os
// módulos mudaram, o utilizador (permissões) também é atualizado.
//
// Nos ecrãs: const { utilizador, constantes, modulos } = useSessao();
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

import { api, configurarApi, ErroApi } from './api';
import { guardarUrlServidor, obterUrlServidor } from './config';
import { assinaturaModulos, definirModulosAtuais, lerModulos } from './modulos';
import { on } from './tempo-real';

const CHAVE_TOKEN = 'cmm_token'; // SecureStore: só letras, números, '.', '-' e '_'
const CHAVE_UTILIZADOR = 'cmm.utilizador'; // cópia em cache (para abrir a app mesmo sem rede)
const CHAVE_CONSTANTES = 'cmm.constantes'; // cache das constantes

const SessaoContexto = createContext(null);

// Pequenas funções de armazenamento que nunca rebentam
async function lerJson(chave) {
  try {
    const texto = await AsyncStorage.getItem(chave);
    return texto ? JSON.parse(texto) : null;
  } catch {
    return null;
  }
}

async function gravarJson(chave, valor) {
  try {
    if (valor == null) await AsyncStorage.removeItem(chave);
    else await AsyncStorage.setItem(chave, JSON.stringify(valor));
  } catch {
    // armazenamento indisponível: não é grave
  }
}

export function SessaoProvider({ children }) {
  const [carregando, setCarregando] = useState(true);
  const [utilizador, setUtilizador] = useState(null);
  const [token, setToken] = useState(null);
  const [constantes, setConstantes] = useState(null);
  const [servidorUrl, setServidorUrl] = useState(null);
  const [ligado, setLigado] = useState(null);
  const [mensagemSessao, setMensagemSessao] = useState(null);
  const tokenRef = useRef(null);

  // Extensões ligadas neste servidor (sem constantes: todas, como num servidor antigo)
  const modulos = useMemo(() => lerModulos(constantes), [constantes]);
  const modulosRef = useRef(modulos);
  useEffect(() => {
    modulosRef.current = modulos;
    definirModulosAtuais(modulos); // para o código fora dos ecrãs (ex.: notificacoes.js)
  }, [modulos]);

  // Apaga a sessão local (token, utilizador em cache). Não fala com o servidor.
  const limparSessao = useCallback(async (mensagem = null) => {
    tokenRef.current = null;
    configurarApi({ token: null });
    setToken(null);
    setUtilizador(null);
    setMensagemSessao(mensagem);
    await gravarJson(CHAVE_UTILIZADOR, null);
    try {
      await SecureStore.deleteItemAsync(CHAVE_TOKEN);
    } catch {
      // nada a apagar
    }
  }, []);

  // Pede as constantes ao servidor (e guarda-as em cache). Também serve de teste de ligação.
  // Devolve as constantes recebidas (ou null se o servidor não respondeu).
  const carregarConstantes = useCallback(async () => {
    try {
      const dados = await api('/api/constantes', { semToken: true, tempoLimite: 8000 });
      setConstantes(dados);
      setLigado(true);
      gravarJson(CHAVE_CONSTANTES, dados);
      return dados;
    } catch (erro) {
      // Um 404 significa que o servidor respondeu (só não tem a rota) → está ligado
      setLigado(erro instanceof ErroApi && erro.estado > 0);
      return null;
    }
  }, []);

  // Valida o token no servidor e atualiza o utilizador
  const atualizarUtilizador = useCallback(async () => {
    if (!tokenRef.current) return null;
    try {
      const dados = await api('/api/auth/eu');
      setUtilizador(dados.utilizador);
      setLigado(true);
      gravarJson(CHAVE_UTILIZADOR, dados.utilizador);
      return dados.utilizador;
    } catch (erro) {
      // 401 → api.js já chamou aoSessaoInvalida (limpa a sessão).
      // Sem rede → mantém o utilizador em cache: a app abre e os ecrãs mostram "sem ligação".
      if (erro instanceof ErroApi && erro.semLigacao) setLigado(false);
      return null;
    }
  }, []);

  // Arranque: endereço do servidor → token guardado → validação → constantes
  useEffect(() => {
    let cancelado = false;
    configurarApi({
      aoSessaoInvalida: () => limparSessao('A sua sessão expirou ou foi terminada. Entre novamente.'),
    });

    (async () => {
      const url = await obterUrlServidor();
      configurarApi({ urlServidor: url });
      if (cancelado) return;
      setServidorUrl(url);

      const [tokenGuardado, utilizadorCache, constantesCache] = await Promise.all([
        SecureStore.getItemAsync(CHAVE_TOKEN).catch(() => null),
        lerJson(CHAVE_UTILIZADOR),
        lerJson(CHAVE_CONSTANTES),
      ]);
      if (cancelado) return;
      if (constantesCache) setConstantes(constantesCache);

      const pedidoConstantes = carregarConstantes();
      if (tokenGuardado) {
        tokenRef.current = tokenGuardado;
        configurarApi({ token: tokenGuardado });
        setToken(tokenGuardado);
        if (utilizadorCache) setUtilizador(utilizadorCache);
        await atualizarUtilizador();
      }
      await pedidoConstantes;
      if (!cancelado) setCarregando(false);
    })();

    return () => {
      cancelado = true;
    };
  }, [carregarConstantes, atualizarUtilizador, limparSessao]);

  // O WebSocket foi recusado (token inválido): confirma com o servidor (um 401 limpa a sessão)
  useEffect(() => on('sessao_invalida', () => atualizarUtilizador()), [atualizarUtilizador]);

  // A app voltou ao primeiro plano (ou religou): o servidor pode ter sido reiniciado com outros
  // módulos (CMM_MODULOS). Volta a pedir as constantes e, se os módulos mudaram, o utilizador
  // (as permissões das extensões desligadas vêm a false).
  useEffect(
    () =>
      on('retomar', async () => {
        if (!tokenRef.current) return;
        const antes = assinaturaModulos(modulosRef.current);
        const dados = await carregarConstantes();
        if (dados && assinaturaModulos(lerModulos(dados)) !== antes) await atualizarUtilizador();
      }),
    [carregarConstantes, atualizarUtilizador],
  );

  // Login: POST /api/auth/login → { token, utilizador }
  const entrar = useCallback(async (funcionarioId, perfil, senha) => {
    const dados = await api('/api/auth/login', {
      metodo: 'POST',
      semToken: true,
      corpo: { funcionario_id: funcionarioId, perfil, senha, dispositivo: 'movel' },
    });
    // O servidor pode ter sido reiniciado noutro modo (CMM_MODULOS) desde a última vez: as
    // constantes dizem que extensões estão ligadas (menus, botões, tempo real ou plano B).
    // Pedem-se ANTES de guardar a sessão, para os separadores aparecerem logo certos.
    await carregarConstantes();
    await SecureStore.setItemAsync(CHAVE_TOKEN, dados.token);
    tokenRef.current = dados.token;
    configurarApi({ token: dados.token });
    setToken(dados.token);
    setUtilizador(dados.utilizador);
    setMensagemSessao(null);
    setLigado(true);
    gravarJson(CHAVE_UTILIZADOR, dados.utilizador);
    return dados.utilizador;
  }, [carregarConstantes]);

  // Terminar sessão: avisa o servidor (se possível) e apaga tudo no telemóvel
  const sair = useCallback(async () => {
    try {
      if (tokenRef.current) await api('/api/auth/sair', { metodo: 'POST', tempoLimite: 5000 });
    } catch {
      // mesmo sem resposta do servidor, a sessão local é apagada
    }
    await limparSessao(null);
  }, [limparSessao]);

  // Muda o servidor. url = null volta ao endereço automático.
  const definirServidor = useCallback(
    async (url) => {
      const final = await guardarUrlServidor(url);
      configurarApi({ urlServidor: final });
      setServidorUrl(final);
      setLigado(null);
      const ok = await carregarConstantes();
      if (ok && tokenRef.current) await atualizarUtilizador();
      return final;
    },
    [carregarConstantes, atualizarUtilizador],
  );

  const valor = useMemo(
    () => ({
      carregando,
      utilizador,
      token,
      constantes,
      modulos,
      servidorUrl,
      ligado,
      mensagemSessao,
      entrar,
      sair,
      atualizarUtilizador,
      definirServidor,
      verificarLigacao: carregarConstantes,
      limparMensagemSessao: () => setMensagemSessao(null),
    }),
    [
      carregando,
      utilizador,
      token,
      constantes,
      modulos,
      servidorUrl,
      ligado,
      mensagemSessao,
      entrar,
      sair,
      atualizarUtilizador,
      definirServidor,
      carregarConstantes,
    ],
  );

  return <SessaoContexto.Provider value={valor}>{children}</SessaoContexto.Provider>;
}

// Hook para os ecrãs: const { utilizador, sair } = useSessao();
export function useSessao() {
  const contexto = useContext(SessaoContexto);
  if (!contexto) throw new Error('useSessao() tem de ser usado dentro de <SessaoProvider>.');
  return contexto;
}
