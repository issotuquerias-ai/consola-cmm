// Ecrã de entrada (login) — o mesmo fluxo da consola do PC:
//   1. escolher a unidade orgânica (lista agrupada e com pesquisa, de GET /api/login/estrutura)
//   2. escolher o perfil (Chefe de Divisão / Chefe de Unidade / Trabalhador...; os do SMPC a laranja)
//      e o nome na lista de trabalhadores desse perfil
//   3. escrever a senha pessoal → POST /api/auth/login com dispositivo 'movel'
// Depois do login, o layout raiz leva o utilizador para os separadores.
// A última escolha (unidade, aba, pessoa) fica guardada no AsyncStorage para "Continuar como...".
import { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import {
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Botao from '../componentes/Botao';
import CampoTexto from '../componentes/CampoTexto';
import Carregando from '../componentes/Carregando';
import EstadoVazio from '../componentes/EstadoVazio';
import PilulaLigacao from '../componentes/PilulaLigacao';
import SeletorLista from '../componentes/SeletorLista';
import Separadores from '../componentes/Separadores';
import { api, ErroApi } from '../lib/api';
import { correspondePesquisa, iniciais } from '../lib/formatacao';
import { vibrar } from '../lib/notificacoes';
import { useSessao } from '../lib/sessao';
import { cores, espaco, fonte, peso, raio, sombra, texto, tingir } from '../tema';

const CHAVE_ULTIMA = 'cmm.login.ultima';
const emblema = require('../../assets/emblema.png');

// As abas do Serviço Municipal de Proteção Civil aparecem a laranja
function eProtecaoCivil(entrada) {
  return entrada?.sigla === 'SMPC' || entrada?.tipo === 'servico';
}

// Procura na estrutura a última escolha guardada ({ unidade_id, perfil, funcionario_id })
function procurarUltima(ultima, estrutura) {
  if (!ultima || !estrutura) return null;
  for (const grupo of estrutura.grupos ?? []) {
    const entrada = (grupo.entradas ?? []).find((e) => e.unidade_id === ultima.unidade_id);
    const aba = entrada?.abas?.find((a) => a.perfil === ultima.perfil);
    const pessoa = aba?.pessoas?.find((x) => x.id === ultima.funcionario_id);
    if (pessoa) return { entrada, aba, pessoa };
  }
  return null;
}

export default function EcraLogin() {
  const margens = useSafeAreaInsets();
  const { entrar, servidorUrl, mensagemSessao, limparMensagemSessao, verificarLigacao } = useSessao();

  // Estrutura de unidades/abas/pessoas vinda do servidor
  const [estrutura, setEstrutura] = useState(null);
  const [aCarregar, setACarregar] = useState(true);
  const [erroEstrutura, setErroEstrutura] = useState(null); // { mensagem, semLigacao }

  // Escolhas do utilizador
  const [passo, setPasso] = useState('unidade'); // 'unidade' | 'nome' | 'senha'
  const [pesquisa, setPesquisa] = useState('');
  const [unidade, setUnidade] = useState(null); // entrada da estrutura
  const [perfil, setPerfil] = useState(null); // perfil da aba escolhida
  const [pessoa, setPessoa] = useState(null);
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState(null);
  const [aEntrar, setAEntrar] = useState(false);
  const [ultima, setUltima] = useState(null);

  const [versao, setVersao] = useState(0); // muda para forçar um novo pedido ("Tentar novamente")

  // Pede a estrutura ao servidor (ao abrir, quando o servidor muda e ao tentar de novo)
  useEffect(() => {
    if (!servidorUrl) return undefined;
    let cancelado = false;
    api('/api/login/estrutura', { semToken: true })
      .then((dados) => {
        if (cancelado) return;
        setEstrutura(dados);
        setErroEstrutura(null);
      })
      .catch((e) => {
        if (!cancelado) setErroEstrutura({ mensagem: e.message, semLigacao: e instanceof ErroApi && e.semLigacao });
      })
      .finally(() => {
        if (!cancelado) setACarregar(false);
      });
    return () => {
      cancelado = true;
    };
  }, [servidorUrl, versao]);

  const carregarEstrutura = () => {
    setACarregar(true);
    setErroEstrutura(null);
    verificarLigacao(); // atualiza também a pílula de ligação
    setVersao((v) => v + 1);
  };

  // Última escolha guardada
  useEffect(() => {
    AsyncStorage.getItem(CHAVE_ULTIMA)
      .then((texto) => setUltima(texto ? JSON.parse(texto) : null))
      .catch(() => setUltima(null));
  }, []);

  // Botão "voltar" do Android: recua um passo em vez de sair da app
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (passo === 'senha') {
        setPasso('nome');
        return true;
      }
      if (passo === 'nome') {
        setPasso('unidade');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [passo]);

  // Secções da lista de unidades (filtradas pela pesquisa)
  const seccoes = useMemo(() => {
    const grupos = estrutura?.grupos ?? [];
    return grupos
      .map((grupo) => ({
        titulo: grupo.titulo,
        data: (grupo.entradas ?? []).filter((e) =>
          correspondePesquisa(pesquisa, e.sigla, e.nome, ...(e.subunidades ?? []).flatMap((s) => [s.sigla, s.nome])),
        ),
      }))
      .filter((s) => s.data.length > 0);
  }, [estrutura, pesquisa]);

  // "Continuar como ..." — procura a última escolha na estrutura atual
  const continuar = procurarUltima(ultima, estrutura);

  const abaAtual = unidade?.abas?.find((a) => a.perfil === perfil) ?? null;

  const escolherUnidade = (entrada) => {
    setUnidade(entrada);
    setPerfil(entrada.abas?.[0]?.perfil ?? null);
    setPessoa(null);
    setErro(null);
    setPasso('nome');
  };

  const escolherPessoa = (p) => {
    setPessoa(p);
    setSenha('');
    setErro(null);
    setPasso('senha');
  };

  const usarUltima = () => {
    if (!continuar) return;
    setUnidade(continuar.entrada);
    setPerfil(continuar.aba.perfil);
    setPessoa(continuar.pessoa);
    setSenha('');
    setErro(null);
    setPasso('senha');
  };

  const fazerLogin = async () => {
    if (!senha) {
      setErro('Escreva a sua senha.');
      return;
    }
    setAEntrar(true);
    setErro(null);
    limparMensagemSessao();
    try {
      await entrar(pessoa.id, perfil, senha);
      vibrar('sucesso');
      AsyncStorage.setItem(
        CHAVE_ULTIMA,
        JSON.stringify({ unidade_id: unidade.unidade_id, perfil, funcionario_id: pessoa.id }),
      ).catch(() => {});
      // O layout raiz deteta a sessão e abre os separadores
    } catch (e) {
      vibrar('erro');
      setErro(e.message);
      setAEntrar(false);
    }
  };

  // ------------------------------------------------------------------ cabeçalho
  const topo = (
    <View style={[estilos.topo, { paddingTop: margens.top + espaco.md }]}>
      <View style={estilos.marca}>
        <Image source={emblema} style={estilos.emblema} accessibilityIgnoresInvertColors />
        <View style={estilos.marcaTextos}>
          <Text style={estilos.nomeApp}>CMM Terreno</Text>
          <Text style={estilos.municipio}>Simulação · Município do Montijo</Text>
        </View>
      </View>
      <View style={estilos.aviso}>
        <Ionicons name="school-outline" size={14} color="#ffd8a8" />
        <Text style={estilos.avisoTexto}>Projeto escolar (PAP) — simulação</Text>
      </View>
      <PilulaLigacao onPress={() => router.push('/servidor')} style={estilos.pilula} />
    </View>
  );

  const avisoSessao = mensagemSessao ? (
    <View style={estilos.alertaSessao}>
      <Ionicons name="time-outline" size={18} color={cores.aviso} />
      <Text style={estilos.alertaSessaoTexto}>{mensagemSessao}</Text>
    </View>
  ) : null;

  // ------------------------------------------------------------------ passo 1: unidade
  if (passo === 'unidade') {
    let conteudo;
    if (aCarregar && !estrutura) {
      conteudo = <Carregando texto="A carregar as unidades…" />;
    } else if (!estrutura) {
      // A mensagem de falta de ligação (api.js) já explica o que verificar (Wi-Fi, computador ligado)
      conteudo = (
        <ScrollView contentContainerStyle={estilos.centro}>
          <EstadoVazio
            icone={erroEstrutura?.semLigacao === false ? 'alert-circle-outline' : 'cloud-offline-outline'}
            cor={cores.perigo}
            titulo={
              erroEstrutura?.semLigacao === false ? 'Não foi possível carregar as unidades' : 'Sem ligação ao servidor'
            }
            mensagem={erroEstrutura?.mensagem ?? 'O telemóvel e o computador têm de estar na mesma rede Wi-Fi.'}
            acao={{ titulo: 'Tentar novamente', icone: 'refresh-outline', onPress: carregarEstrutura }}
          />
          <Botao
            titulo="Configurar servidor"
            variante="fantasma"
            icone="settings-outline"
            onPress={() => router.push('/servidor')}
          />
        </ScrollView>
      );
    } else {
      conteudo = (
        <SectionList
          sections={seccoes}
          keyExtractor={(item) => String(item.unidade_id)}
          keyboardShouldPersistTaps="handled"
          stickySectionHeadersEnabled={false}
          contentContainerStyle={[estilos.lista, { paddingBottom: margens.bottom + espaco.xl }]}
          ListHeaderComponent={
            <View style={estilos.cabecalhoLista}>
              {avisoSessao}
              {continuar ? (
                <Pressable
                  onPress={usarUltima}
                  accessibilityRole="button"
                  accessibilityLabel={`Continuar como ${continuar.pessoa.nome}, ${continuar.entrada.sigla}, ${continuar.aba.rotulo}`}
                  style={({ pressed }) => [estilos.continuar, pressed && { opacity: 0.85 }]}
                >
                  <View style={estilos.avatarPequeno}>
                    <Text style={estilos.avatarPequenoTexto}>{iniciais(continuar.pessoa.nome)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={estilos.continuarTitulo}>Continuar como {continuar.pessoa.nome}</Text>
                    <Text style={estilos.continuarSub} numberOfLines={1}>
                      {continuar.entrada.sigla} · {continuar.aba.rotulo}
                    </Text>
                  </View>
                  <Ionicons name="arrow-forward" size={20} color={cores.primaria} />
                </Pressable>
              ) : null}
              <Text style={texto.subtitulo}>Escolha a sua unidade orgânica</Text>
              <CampoTexto
                icone="search"
                placeholder="Pesquisar unidade (ex.: SMAS, Urbanismo…)"
                value={pesquisa}
                onChangeText={setPesquisa}
                limpar
                autoCorrect={false}
              />
            </View>
          }
          renderSectionHeader={({ section }) => <Text style={[texto.seccao, estilos.seccao]}>{section.titulo}</Text>}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => escolherUnidade(item)}
              accessibilityRole="button"
              accessibilityLabel={`${item.sigla} — ${item.nome}`}
              android_ripple={{ color: cores.primariaClara }}
              style={({ pressed }) => [estilos.unidade, pressed && { opacity: 0.85 }]}
            >
              <View style={[estilos.sigla, { backgroundColor: tingir(item.cor ?? cores.primaria, 0.14) }]}>
                <Text
                  style={[estilos.siglaTexto, { color: item.cor ?? cores.primaria }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {item.sigla}
                </Text>
              </View>
              <View style={estilos.unidadeTextos}>
                <Text style={estilos.unidadeNome} numberOfLines={2}>
                  {item.nome}
                </Text>
                {item.descricao ? (
                  <Text style={estilos.unidadeDescricao} numberOfLines={1}>
                    {item.descricao}
                  </Text>
                ) : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={cores.desativado} />
            </Pressable>
          )}
          ListEmptyComponent={<Text style={estilos.semResultados}>Nenhuma unidade corresponde à pesquisa.</Text>}
        />
      );
    }
    return (
      <View style={estilos.ecra}>
        {topo}
        {conteudo}
      </View>
    );
  }

  // Linha com a unidade escolhida e botão para voltar ao passo anterior
  const barraPasso = (textoVoltar, aoVoltar) => (
    <View style={estilos.barraPasso}>
      <Pressable onPress={aoVoltar} accessibilityRole="button" hitSlop={8} style={estilos.voltar}>
        <Ionicons name="chevron-back" size={20} color={cores.primaria} />
        <Text style={estilos.voltarTexto}>{textoVoltar}</Text>
      </Pressable>
      <Text style={estilos.unidadeEscolhida} numberOfLines={2}>
        <Text style={{ fontWeight: peso.forte }}>{unidade?.sigla}</Text> — {unidade?.nome}
      </Text>
    </View>
  );

  // ------------------------------------------------------------------ passo 2: aba + nome
  if (passo === 'nome') {
    const laranja = eProtecaoCivil(unidade);
    return (
      <View style={estilos.ecra}>
        {topo}
        {barraPasso('Unidades', () => setPasso('unidade'))}
        <View style={estilos.abas}>
          <Separadores
            rolavel
            opcoes={(unidade?.abas ?? []).map((a) => ({
              valor: a.perfil,
              rotulo: a.rotulo,
              cor: laranja ? cores.pc : cores.primaria,
            }))}
            valor={perfil}
            aoMudar={(v) => {
              setPerfil(v);
              setPessoa(null);
            }}
          />
          {abaAtual?.descricao ? <Text style={estilos.abaDescricao}>{abaAtual.descricao}</Text> : null}
        </View>
        <SeletorLista
          itens={abaAtual?.pessoas ?? []}
          aoEscolher={escolherPessoa}
          selecionado={pessoa?.id}
          obterTitulo={(p) => p.nome}
          obterSubtitulo={(p) => [p.unidade_sigla, p.cargo].filter(Boolean).join(' · ')}
          obterDetalhe={(p) => (p.numero_mecanografico ? `n.º ${p.numero_mecanografico}` : null)}
          placeholder="Pesquisar o seu nome…"
          vazio="Não há trabalhadores neste perfil."
          contentContainerStyle={{ paddingBottom: margens.bottom + espaco.xl }}
        />
      </View>
    );
  }

  // ------------------------------------------------------------------ passo 3: senha
  return (
    <View style={estilos.ecra}>
      {topo}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          contentContainerStyle={[estilos.senhaConteudo, { paddingBottom: margens.bottom + espaco.xl }]}
          keyboardShouldPersistTaps="handled"
        >
          {barraPasso('Escolher outra pessoa', () => setPasso('nome'))}
          <View style={estilos.formulario}>
            {avisoSessao}
            <View style={estilos.cartaoPessoa}>
              <View style={[estilos.avatar, eProtecaoCivil(unidade) && { backgroundColor: cores.pc }]}>
                <Text style={estilos.avatarTexto}>{iniciais(pessoa?.nome)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={estilos.pessoaNome}>{pessoa?.nome}</Text>
                <Text style={estilos.pessoaCargo}>{pessoa?.cargo}</Text>
                <Text style={estilos.pessoaDetalhe}>
                  {[
                    pessoa?.unidade_sigla,
                    abaAtual?.rotulo,
                    pessoa?.numero_mecanografico && `n.º ${pessoa.numero_mecanografico}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            </View>

            <CampoTexto
              rotulo="Senha pessoal"
              seguro
              autoFocus
              value={senha}
              onChangeText={(v) => {
                setSenha(v);
                setErro(null);
              }}
              placeholder="Escreva a sua senha"
              returnKeyType="go"
              onSubmitEditing={fazerLogin}
              erro={erro}
              textContentType="password"
              autoComplete="password"
            />

            <Botao
              titulo="Entrar"
              icone="log-in-outline"
              tamanho="grande"
              larguraTotal
              carregando={aEntrar}
              onPress={fazerLogin}
            />

            <Text style={estilos.ajuda}>
              Demonstração: as senhas dependem do perfil (ver README). Os dados e as pessoas são fictícios.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const estilos = StyleSheet.create({
  ecra: { flex: 1, backgroundColor: cores.fundo },
  // cabeçalho
  topo: {
    backgroundColor: cores.primariaEscura,
    paddingHorizontal: espaco.lg,
    paddingBottom: espaco.lg,
    gap: espaco.md,
  },
  marca: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  emblema: { width: 52, height: 52, borderRadius: 12 },
  marcaTextos: { flex: 1 },
  nomeApp: { color: cores.textoInverso, fontSize: fonte.titulo, fontWeight: peso.forte },
  municipio: { color: '#c9d8e8', fontSize: fonte.normal },
  aviso: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: raio.pilula,
    backgroundColor: 'rgba(232, 89, 12, 0.25)',
  },
  avisoTexto: { color: '#ffd8a8', fontSize: 13, fontWeight: peso.medio },
  pilula: { alignSelf: 'flex-start', backgroundColor: cores.superficie },
  // lista de unidades
  lista: { padding: espaco.lg, gap: espaco.sm },
  cabecalhoLista: { gap: espaco.md, marginBottom: espaco.xs },
  seccao: { marginTop: espaco.md, marginBottom: espaco.xs },
  unidade: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    minHeight: 64,
    padding: espaco.md,
    backgroundColor: cores.superficie,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.borda,
  },
  sigla: {
    width: 64,
    height: 44,
    borderRadius: raio.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  siglaTexto: { fontSize: 13, fontWeight: peso.forte },
  unidadeTextos: { flex: 1, gap: 2 },
  unidadeNome: { fontSize: fonte.normal, fontWeight: peso.medio, color: cores.texto },
  unidadeDescricao: { fontSize: 13, color: cores.textoSuave },
  semResultados: { textAlign: 'center', color: cores.textoSuave, padding: espaco.xl },
  centro: { flexGrow: 1, justifyContent: 'center', padding: espaco.lg },
  continuar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    padding: espaco.md,
    borderRadius: raio.md,
    backgroundColor: cores.primariaClara,
    borderWidth: 1,
    borderColor: tingir(cores.primaria, 0.25),
  },
  continuarTitulo: { fontSize: fonte.normal, fontWeight: peso.forte, color: cores.primariaEscura },
  continuarSub: { fontSize: 13, color: cores.textoSuave },
  avatarPequeno: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: cores.primaria,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarPequenoTexto: { color: cores.textoInverso, fontWeight: peso.forte },
  alertaSessao: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    padding: espaco.md,
    borderRadius: raio.md,
    backgroundColor: tingir(cores.aviso, 0.12),
  },
  alertaSessaoTexto: { flex: 1, color: '#854d0e', fontWeight: peso.medio },
  // passos 2 e 3
  barraPasso: {
    gap: espaco.xs,
    paddingHorizontal: espaco.lg,
    paddingTop: espaco.md,
  },
  voltar: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: 36 },
  voltarTexto: { color: cores.primaria, fontSize: fonte.normal, fontWeight: peso.medio },
  unidadeEscolhida: { fontSize: fonte.normal, color: cores.texto },
  abas: { paddingHorizontal: espaco.lg, paddingTop: espaco.md, gap: espaco.sm },
  abaDescricao: { fontSize: 13, color: cores.textoSuave },
  senhaConteudo: { gap: espaco.md },
  formulario: { gap: espaco.lg, paddingHorizontal: espaco.lg },
  cartaoPessoa: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    padding: espaco.lg,
    backgroundColor: cores.superficie,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.borda,
    ...sombra(1),
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: cores.primaria,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarTexto: { color: cores.textoInverso, fontSize: fonte.grande, fontWeight: peso.forte },
  pessoaNome: { fontSize: fonte.media, fontWeight: peso.forte, color: cores.texto },
  pessoaCargo: { fontSize: 14, color: cores.texto, marginTop: 2 },
  pessoaDetalhe: { fontSize: 13, color: cores.textoSuave, marginTop: 2 },
  ajuda: { fontSize: 13, color: cores.textoSuave, textAlign: 'center' },
});
