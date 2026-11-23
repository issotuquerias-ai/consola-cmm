// Separador "Perfil": dados do trabalhador, servidor em uso, notificações e terminar sessão.
//   - nome, n.º mecanográfico, cargo, unidade, perfil, contactos
//   - servidor atual (→ ecrã /servidor) e como chegam as atualizações (pílula: «Em tempo real»,
//     «Atualização automática» — o plano B, de 15 em 15 s — ou «Sem ligação»)
//   - «Módulos ativos neste servidor»: o núcleo (sempre ligado) e as extensões E1–E6 ligadas ou
//     desligadas (GET /api/constantes → modulos e extensoes — ver src/lib/modulos.js)
//   - permissão de notificações + "Testar notificação" (notificação local, funciona no Expo Go)
//   - "Alterar senha" (POST /api/auth/senha) e "Terminar sessão" (POST /api/auth/sair)
import { useCallback, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Botao from '../../componentes/Botao';
import Cabecalho from '../../componentes/Cabecalho';
import Cartao from '../../componentes/Cartao';
import Chip from '../../componentes/Chip';
import { useModalAcao } from '../../componentes/ModalAcao';
import PilulaLigacao from '../../componentes/PilulaLigacao';
import { api } from '../../lib/api';
import { descreverEndereco } from '../../lib/config';
import { iniciais } from '../../lib/formatacao';
import { listarExtensoes, NUCLEO } from '../../lib/modulos';
import { mostrarNotificacaoLocal, obterEstadoPermissao, pedirPermissao, vibrar } from '../../lib/notificacoes';
import { useSessao } from '../../lib/sessao';
import { INTERVALO_SONDAGEM_MS } from '../../lib/sondagem';
import { useModoTempoReal } from '../../lib/tempo-real';
import { cores, espaco, fonte, peso, raio, texto, tingir } from '../../tema';

const SEGUNDOS_SONDAGEM = Math.round(INTERVALO_SONDAGEM_MS / 1000);

// Explicação por baixo da pílula da ligação (como chegam as notificações e as listas)
function explicacaoModo(modo, tempoRealNoServidor) {
  if (modo === 'tempo_real') return 'As notificações e as listas chegam no momento (WebSocket).';
  if (modo === 'automatica') {
    return tempoRealNoServidor
      ? `A ligação em tempo real falhou: enquanto não volta, a app pergunta ao servidor de ${SEGUNDOS_SONDAGEM} em ${SEGUNDOS_SONDAGEM} segundos (com a app aberta).`
      : `O tempo real (E1) está desligado neste servidor: a app pergunta ao servidor de ${SEGUNDOS_SONDAGEM} em ${SEGUNDOS_SONDAGEM} segundos, enquanto está aberta.`;
  }
  if (modo === 'sem_ligacao') return 'O servidor não está a responder. A app continua a tentar sozinha.';
  return 'A ligar ao servidor…';
}

const ROTULOS_PERMISSAO = {
  concedida: { texto: 'Ativas', cor: cores.sucesso, icone: 'checkmark-circle' },
  negada: { texto: 'Bloqueadas', cor: cores.perigo, icone: 'close-circle' },
  por_decidir: { texto: 'Por autorizar', cor: cores.aviso, icone: 'help-circle' },
};

export default function EcraPerfil() {
  const margens = useSafeAreaInsets();
  const { utilizador, servidorUrl, sair, constantes, modulos } = useSessao();
  const modo = useModoTempoReal();
  const [permissao, setPermissao] = useState(null); // { estado, podePedir }
  const [aSair, setASair] = useState(false);
  const [modal, perguntar] = useModalAcao();

  const verPermissao = useCallback(async () => {
    setPermissao(await obterEstadoPermissao());
  }, []);

  useFocusEffect(
    useCallback(() => {
      verPermissao();
    }, [verPermissao]),
  );

  const ativarNotificacoes = async () => {
    if (permissao?.estado === 'negada' && !permissao.podePedir) {
      // Já foi recusado: só nas definições do telemóvel se pode voltar a ativar
      Linking.openSettings();
      return;
    }
    await pedirPermissao();
    verPermissao();
  };

  const testarNotificacao = async () => {
    const autorizado = await pedirPermissao();
    verPermissao();
    if (!autorizado) {
      Alert.alert('Notificações bloqueadas', 'Autorize as notificações da app Expo Go nas definições do telemóvel.');
      return;
    }
    await mostrarNotificacaoLocal({
      titulo: 'CMM Terreno — teste',
      mensagem: 'As notificações estão a funcionar neste telemóvel.',
      dados: {},
    });
    vibrar('leve');
  };

  const alterarSenha = () =>
    perguntar({
      titulo: 'Alterar senha',
      mensagem: 'A nova senha passa a ser usada na consola do PC e na app.',
      textoConfirmar: 'Alterar',
      campos: [
        { tipo: 'texto', nome: 'senha_atual', rotulo: 'Senha atual', seguro: true, obrigatorio: true },
        {
          tipo: 'texto',
          nome: 'senha_nova',
          rotulo: 'Nova senha',
          seguro: true,
          obrigatorio: true,
          ajuda: 'Mínimo de 6 caracteres.',
        },
        { tipo: 'texto', nome: 'confirmacao', rotulo: 'Repita a nova senha', seguro: true, obrigatorio: true },
      ],
      aoConfirmar: async ({ senha_atual: senhaAtual, senha_nova: senhaNova, confirmacao }) => {
        if (senhaNova.length < 6) throw new Error('A nova senha tem de ter pelo menos 6 caracteres.');
        if (senhaNova !== confirmacao) throw new Error('A confirmação não coincide com a nova senha.');
        await api('/api/auth/senha', { metodo: 'POST', corpo: { senha_atual: senhaAtual, senha_nova: senhaNova } });
      },
    }).then((valores) => {
      if (valores) {
        vibrar('sucesso');
        Alert.alert('Senha alterada', 'A sua senha foi alterada com sucesso.');
      }
    });

  const terminarSessao = () => {
    Alert.alert('Terminar sessão', 'Deixa de receber notificações de tarefas e avisos neste telemóvel até voltar a entrar.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Terminar sessão',
        style: 'destructive',
        onPress: async () => {
          setASair(true);
          await sair(); // o layout raiz leva para o login
        },
      },
    ]);
  };

  if (!utilizador) return null;
  const infoPermissao = ROTULOS_PERMISSAO[permissao?.estado] ?? null;

  const linhas = [
    { icone: 'id-card-outline', rotulo: 'N.º mecanográfico', valor: utilizador.numero_mecanografico },
    { icone: 'briefcase-outline', rotulo: 'Cargo', valor: utilizador.cargo },
    {
      icone: 'business-outline',
      rotulo: 'Unidade',
      valor: utilizador.unidade ? `${utilizador.unidade.sigla} — ${utilizador.unidade.nome}` : null,
    },
    {
      icone: 'git-network-outline',
      rotulo: 'Unidade de topo',
      valor:
        utilizador.unidade_topo && utilizador.unidade_topo.id !== utilizador.unidade?.id
          ? `${utilizador.unidade_topo.sigla} — ${utilizador.unidade_topo.nome}`
          : null,
    },
    { icone: 'shield-checkmark-outline', rotulo: 'Perfil', valor: utilizador.perfil_rotulo },
    { icone: 'call-outline', rotulo: 'Telefone', valor: utilizador.telefone },
    { icone: 'mail-outline', rotulo: 'E-mail', valor: utilizador.email },
  ].filter((l) => l.valor);

  return (
    <View style={estilos.ecra}>
      <Cabecalho titulo="Perfil" subtitulo="Os seus dados e definições" />
      <ScrollView contentContainerStyle={[estilos.conteudo, { paddingBottom: margens.bottom + espaco.xl }]}>
        <Cartao>
          <View style={estilos.identidade}>
            <View style={[estilos.avatar, utilizador.permissoes?.protecao_civil && { backgroundColor: cores.pc }]}>
              <Text style={estilos.avatarTexto}>{iniciais(utilizador.nome)}</Text>
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={estilos.nome}>{utilizador.nome}</Text>
              <View style={estilos.chips}>
                {utilizador.permissoes?.chefiar ? (
                  <Chip pequeno texto="Chefia" cor={cores.primaria} icone="people" />
                ) : null}
                {utilizador.permissoes?.protecao_civil ? (
                  <Chip pequeno texto="Proteção Civil" cor={cores.pc} icone="warning" />
                ) : null}
                {utilizador.trabalho_terreno ? (
                  <Chip pequeno texto="Trabalho de terreno" cor={cores.acento} icone="navigate" />
                ) : null}
              </View>
            </View>
          </View>
          <View style={estilos.linhas}>
            {linhas.map((l) => (
              <View key={l.rotulo} style={estilos.linha}>
                <Ionicons name={l.icone} size={18} color={cores.textoSuave} style={estilos.linhaIcone} />
                <View style={{ flex: 1 }}>
                  <Text style={estilos.linhaRotulo}>{l.rotulo}</Text>
                  <Text style={estilos.linhaValor}>{l.valor}</Text>
                </View>
              </View>
            ))}
          </View>
        </Cartao>

        <Text style={[texto.seccao, estilos.seccao]}>Ligação</Text>
        <Cartao onPress={() => router.push('/servidor')} acessibilidade="Configurar o servidor">
          <View style={estilos.linhaAcao}>
            <Ionicons name="server-outline" size={22} color={cores.primaria} />
            <View style={{ flex: 1 }}>
              <Text style={estilos.acaoTitulo}>Servidor</Text>
              <Text style={estilos.acaoSub}>{descreverEndereco(servidorUrl)}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={cores.desativado} />
          </View>
          <View style={estilos.estados}>
            <PilulaLigacao style={estilos.pilula} />
          </View>
          <Text style={estilos.explicacaoModo}>{explicacaoModo(modo, modulos.tempo_real)}</Text>
        </Cartao>

        <Text style={[texto.seccao, estilos.seccao]}>Módulos ativos neste servidor</Text>
        <Cartao semPadding>
          <LinhaModulo
            codigo="N"
            rotulo={NUCLEO.rotulo}
            descricao={NUCLEO.descricao}
            chip={{ texto: 'Sempre ligado', cor: cores.sucesso, icone: 'checkmark-circle' }}
            destaque
          />
          {listarExtensoes(constantes).map((e) => (
            <LinhaModulo
              key={e.chave}
              codigo={e.codigo}
              rotulo={e.rotulo}
              descricao={e.descricao}
              chip={
                e.ligada
                  ? { texto: 'Ligada', cor: cores.sucesso, icone: 'checkmark-circle' }
                  : { texto: 'Desligada', cor: cores.textoSuave, icone: 'remove-circle-outline' }
              }
              desligada={!e.ligada}
            />
          ))}
        </Cartao>
        <Text style={estilos.notaModulos}>
          As extensões desligadas não aparecem nos menus da app nem da consola. Escolhem-se ao arrancar o servidor
          (variável CMM_MODULOS).
        </Text>

        <Text style={[texto.seccao, estilos.seccao]}>Notificações</Text>
        <Cartao>
          <View style={estilos.linhaAcao}>
            <Ionicons name="notifications-outline" size={22} color={cores.primaria} />
            <View style={{ flex: 1 }}>
              <Text style={estilos.acaoTitulo}>Notificações no telemóvel</Text>
              <Text style={estilos.acaoSub}>
                {modulos.protecao_civil
                  ? 'Novas tarefas e avisos de Proteção Civil'
                  : 'Novas tarefas e atualizações das ocorrências'}
              </Text>
            </View>
            {infoPermissao ? (
              <Chip pequeno icone={infoPermissao.icone} texto={infoPermissao.texto} cor={infoPermissao.cor} />
            ) : null}
          </View>
          <Text style={estilos.nota}>
            No Expo Go as notificações só chegam com a app aberta (ou em segundo plano há pouco tempo). Ao voltar à app,
            as listas são atualizadas e as notificações que chegaram entretanto aparecem no telemóvel.
          </Text>
          <View style={estilos.botoes}>
            {permissao && permissao.estado !== 'concedida' ? (
              <Botao
                titulo={permissao.podePedir ? 'Ativar notificações' : 'Abrir definições'}
                icone="notifications-outline"
                onPress={ativarNotificacoes}
                style={estilos.botaoFlex}
              />
            ) : null}
            <Botao
              titulo="Testar notificação"
              icone="pulse-outline"
              variante="secundario"
              onPress={testarNotificacao}
              style={estilos.botaoFlex}
            />
          </View>
        </Cartao>

        <Text style={[texto.seccao, estilos.seccao]}>Conta</Text>
        <Cartao semPadding>
          <Pressable
            onPress={alterarSenha}
            style={({ pressed }) => [estilos.opcao, pressed && estilos.premido]}
            accessibilityRole="button"
          >
            <Ionicons name="key-outline" size={22} color={cores.primaria} />
            <Text style={estilos.opcaoTexto}>Alterar senha</Text>
            <Ionicons name="chevron-forward" size={18} color={cores.desativado} />
          </Pressable>
        </Cartao>

        <Botao
          titulo="Terminar sessão"
          icone="log-out-outline"
          variante="perigo"
          tamanho="grande"
          larguraTotal
          carregando={aSair}
          onPress={terminarSessao}
          style={estilos.sair}
        />

        <Text style={estilos.rodape}>
          CMM Terreno v{Constants.expoConfig?.version ?? '1.0.0'} · Projeto escolar (PAP) — simulação.{'\n'}
          Pessoas e dados fictícios.
        </Text>
      </ScrollView>
      {modal}
    </View>
  );
}

// Uma linha da secção «Módulos ativos neste servidor» (núcleo ou extensão E1–E6)
function LinhaModulo({ codigo, rotulo, descricao, chip, destaque = false, desligada = false }) {
  return (
    <View
      style={[estilos.modulo, !destaque && estilos.moduloSeparado]}
      accessible
      accessibilityLabel={`${rotulo}${codigo && codigo !== 'N' ? ` (${codigo})` : ''}: ${chip.texto}. ${descricao}`}
    >
      <View style={[estilos.moduloCodigo, destaque && estilos.moduloCodigoNucleo, desligada && estilos.moduloCodigoDesligado]}>
        <Text
          style={[
            estilos.moduloCodigoTexto,
            destaque && estilos.moduloCodigoTextoNucleo,
            desligada && estilos.moduloTextoDesligado,
          ]}
        >
          {codigo}
        </Text>
      </View>
      <View style={estilos.flex}>
        <Text style={[estilos.moduloRotulo, desligada && estilos.moduloTextoDesligado]}>{rotulo}</Text>
        <Text style={estilos.moduloDescricao}>{descricao}</Text>
      </View>
      <Chip pequeno icone={chip.icone} texto={chip.texto} cor={chip.cor} />
    </View>
  );
}

const estilos = StyleSheet.create({
  ecra: { flex: 1, backgroundColor: cores.fundo },
  flex: { flex: 1 },
  conteudo: { padding: espaco.lg, gap: espaco.md },
  identidade: { flexDirection: 'row', alignItems: 'center', gap: espaco.lg },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: cores.primaria,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarTexto: { color: cores.textoInverso, fontSize: fonte.titulo, fontWeight: peso.forte },
  nome: { fontSize: fonte.grande, fontWeight: peso.forte, color: cores.texto },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.xs },
  linhas: { marginTop: espaco.lg, gap: espaco.md },
  linha: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.md },
  linhaIcone: { marginTop: 2 },
  linhaRotulo: { fontSize: fonte.pequena, color: cores.textoSuave },
  linhaValor: { fontSize: fonte.normal, color: cores.texto },
  seccao: { marginTop: espaco.md },
  linhaAcao: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  acaoTitulo: { fontSize: fonte.normal + 1, fontWeight: peso.medio, color: cores.texto },
  acaoSub: { fontSize: 13, color: cores.textoSuave },
  estados: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: espaco.sm, marginTop: espaco.md },
  pilula: { alignSelf: 'flex-start' },
  explicacaoModo: { fontSize: 13, color: cores.textoSuave, marginTop: espaco.sm, lineHeight: 19 },
  // «Módulos ativos neste servidor»
  modulo: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingHorizontal: espaco.lg, paddingVertical: espaco.md },
  moduloSeparado: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: cores.borda },
  moduloCodigo: {
    width: 34,
    height: 34,
    borderRadius: raio.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tingir(cores.acento, 0.14),
  },
  moduloCodigoNucleo: { backgroundColor: cores.primaria },
  moduloCodigoDesligado: { backgroundColor: cores.fundo },
  moduloCodigoTexto: { fontSize: 13, fontWeight: peso.forte, color: cores.primaria, fontVariant: ['tabular-nums'] },
  moduloCodigoTextoNucleo: { color: cores.textoInverso },
  moduloRotulo: { fontSize: fonte.normal, fontWeight: peso.medio, color: cores.texto },
  moduloDescricao: { fontSize: 12, color: cores.textoSuave, marginTop: 2, lineHeight: 17 },
  moduloTextoDesligado: { color: cores.textoSuave },
  notaModulos: { fontSize: 12, color: cores.textoSuave, lineHeight: 17, paddingHorizontal: espaco.xs },
  nota: {
    fontSize: 13,
    color: cores.textoSuave,
    marginTop: espaco.md,
    padding: espaco.md,
    borderRadius: raio.sm,
    backgroundColor: tingir(cores.primaria, 0.05),
    lineHeight: 19,
  },
  botoes: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm, marginTop: espaco.md },
  botaoFlex: { flexGrow: 1 },
  opcao: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, minHeight: 56, paddingHorizontal: espaco.lg },
  opcaoTexto: { flex: 1, fontSize: fonte.normal + 1, color: cores.texto, fontWeight: peso.medio },
  premido: { backgroundColor: cores.primariaClara },
  sair: { marginTop: espaco.lg },
  rodape: { textAlign: 'center', fontSize: 12, color: cores.textoSuave, marginTop: espaco.md, lineHeight: 18 },
});
