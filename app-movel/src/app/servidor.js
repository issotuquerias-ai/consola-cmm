// Ecrã "Servidor": configurar o endereço do PC onde corre a consola (porta 3000).
//   - mostra o endereço detetado automaticamente (a partir do Expo) e o endereço em uso
//   - permite escrever "192.168.1.50" ou "192.168.1.50:3000"
//   - "Testar ligação" (GET /api/constantes) sem guardar; "Guardar"; "Usar automático"
import { useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Botao from '../componentes/Botao';
import Cabecalho from '../componentes/Cabecalho';
import CampoTexto from '../componentes/CampoTexto';
import Cartao from '../componentes/Cartao';
import PilulaLigacao from '../componentes/PilulaLigacao';
import { testarLigacao } from '../lib/api';
import {
  descreverEndereco,
  enderecoPersonalizado,
  normalizarEndereco,
  PORTA_SERVIDOR,
  urlServidorPadrao,
} from '../lib/config';
import { vibrar } from '../lib/notificacoes';
import { useSessao } from '../lib/sessao';
import { cores, espaco, fonte, peso, raio, texto, tingir } from '../tema';

export default function EcraServidor() {
  const margens = useSafeAreaInsets();
  const { servidorUrl, definirServidor } = useSessao();
  const automatico = urlServidorPadrao();

  const [endereco, setEndereco] = useState(descreverEndereco(servidorUrl));
  const [personalizado, setPersonalizado] = useState(false);
  const [teste, setTeste] = useState(null); // { ok, mensagem }
  const [aTestar, setATestar] = useState(false);
  const [aGuardar, setAGuardar] = useState(false);
  const [erro, setErro] = useState(null);

  useEffect(() => {
    enderecoPersonalizado().then(setPersonalizado);
  }, [servidorUrl]);

  const urlEscrito = normalizarEndereco(endereco);

  const testar = async () => {
    if (!urlEscrito) {
      setErro('Escreva um endereço válido, por exemplo 192.168.1.50 ou 192.168.1.50:3000.');
      return;
    }
    setATestar(true);
    setTeste(null);
    const resultado = await testarLigacao(urlEscrito);
    setTeste(resultado);
    vibrar(resultado.ok ? 'sucesso' : 'erro');
    setATestar(false);
  };

  const guardar = async () => {
    if (!urlEscrito) {
      setErro('Escreva um endereço válido, por exemplo 192.168.1.50 ou 192.168.1.50:3000.');
      return;
    }
    setAGuardar(true);
    // Se for igual ao automático, não fica "fixo" (assim acompanha mudanças de IP do PC)
    await definirServidor(urlEscrito === automatico ? null : urlEscrito);
    setAGuardar(false);
    vibrar('sucesso');
    voltar();
  };

  const usarAutomatico = async () => {
    setAGuardar(true);
    const final = await definirServidor(null);
    setEndereco(descreverEndereco(final));
    setTeste(null);
    setAGuardar(false);
  };

  const voltar = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <View style={estilos.ecra}>
      <Cabecalho titulo="Servidor" subtitulo="Ligação ao computador da consola" voltar={voltar} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          contentContainerStyle={[estilos.conteudo, { paddingBottom: margens.bottom + espaco.xl }]}
          keyboardShouldPersistTaps="handled"
        >
          <Cartao>
            <Text style={texto.seccao}>Em uso</Text>
            <Text style={estilos.enderecoAtual}>{descreverEndereco(servidorUrl)}</Text>
            <Text style={estilos.detalhe}>
              {personalizado ? 'Endereço escrito manualmente.' : 'Endereço detetado automaticamente.'}
            </Text>
            <PilulaLigacao style={estilos.pilula} />
          </Cartao>

          <Cartao>
            <CampoTexto
              rotulo="Endereço do servidor"
              icone="server-outline"
              value={endereco}
              onChangeText={(v) => {
                setEndereco(v);
                setTeste(null);
                setErro(null);
              }}
              placeholder="192.168.1.50:3000"
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
              limpar
              erro={erro}
              ajuda={`IP do computador (a porta ${PORTA_SERVIDOR} é usada se não indicar outra). Automático: ${descreverEndereco(automatico)}`}
              returnKeyType="done"
              onSubmitEditing={testar}
            />

            {teste ? (
              <View
                style={[estilos.resultado, { backgroundColor: tingir(teste.ok ? cores.sucesso : cores.perigo, 0.1) }]}
              >
                <Ionicons
                  name={teste.ok ? 'checkmark-circle' : 'alert-circle'}
                  size={20}
                  color={teste.ok ? cores.sucesso : cores.perigo}
                />
                <Text style={[estilos.resultadoTexto, { color: teste.ok ? '#166534' : cores.perigo }]}>
                  {teste.mensagem}
                </Text>
              </View>
            ) : null}

            <View style={estilos.botoes}>
              <Botao
                titulo="Testar ligação"
                icone="pulse-outline"
                variante="secundario"
                carregando={aTestar}
                onPress={testar}
                larguraTotal
              />
              <Botao titulo="Guardar" icone="checkmark" carregando={aGuardar} onPress={guardar} larguraTotal />
            </View>
            {personalizado ? (
              <Botao
                titulo="Usar o endereço automático"
                variante="fantasma"
                icone="refresh-outline"
                onPress={usarAutomatico}
              />
            ) : null}
          </Cartao>

          <View style={estilos.ajudaCaixa}>
            <Ionicons name="information-circle-outline" size={22} color={cores.primaria} />
            <View style={{ flex: 1, gap: espaco.xs }}>
              <Text style={estilos.ajudaTitulo}>Não consegue ligar?</Text>
              <Text style={estilos.ajudaTexto}>
                O telemóvel e o computador têm de estar na mesma rede Wi-Fi; no Windows, permita o Node.js na firewall
                (redes privadas).
              </Text>
              <Text style={estilos.ajudaTexto}>
                O endereço aparece no terminal quando inicia o servidor («Na rede (telemóvel): http://…»). Redes de
                escola ou de convidados podem bloquear a ligação entre aparelhos — nesse caso use a partilha de
                Internet (hotspot) do telemóvel.
              </Text>
            </View>
          </View>

          <Text style={estilos.rodape}>Projeto escolar (PAP) — simulação</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const estilos = StyleSheet.create({
  ecra: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { padding: espaco.lg, gap: espaco.lg },
  enderecoAtual: { fontSize: fonte.grande, fontWeight: peso.forte, color: cores.texto, marginTop: espaco.sm },
  detalhe: { fontSize: 13, color: cores.textoSuave, marginTop: 2 },
  pilula: { alignSelf: 'flex-start', marginTop: espaco.md },
  resultado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    padding: espaco.md,
    borderRadius: raio.sm,
    marginTop: espaco.md,
  },
  resultadoTexto: { flex: 1, fontWeight: peso.medio },
  // Botões um por baixo do outro: lado a lado, "Testar ligação" ficava cortado num ecrã de 360 dp
  botoes: { gap: espaco.sm, marginTop: espaco.lg },
  rodape: { textAlign: 'center', fontSize: 12, color: cores.textoSuave },
  ajudaCaixa: {
    flexDirection: 'row',
    gap: espaco.md,
    padding: espaco.lg,
    borderRadius: raio.md,
    backgroundColor: cores.primariaClara,
  },
  ajudaTitulo: { fontSize: fonte.normal, fontWeight: peso.forte, color: cores.primariaEscura },
  ajudaTexto: { fontSize: 14, color: cores.texto, lineHeight: 20 },
});
