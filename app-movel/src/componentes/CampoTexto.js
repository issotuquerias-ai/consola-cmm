// Campo de texto com rótulo, ícone, mensagem de ajuda/erro e (opcional) modo senha com "mostrar/ocultar".
// Props próprias:
//   rotulo      texto por cima do campo
//   icone       opcional: ícone Ionicons à esquerda (ex.: 'search')
//   seguro      true = campo de senha (texto escondido + botão de olho)
//   multilinha  true = várias linhas (relatórios, mensagens)
//   ajuda       opcional: texto pequeno por baixo
//   erro        opcional: mensagem de erro (fica a vermelho)
//   limpar      true = mostra um "x" para apagar o texto quando tem conteúdo
//   style       estilos extra para o bloco todo
// Todas as outras props passam para o <TextInput> (value, onChangeText, placeholder, keyboardType...).
import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { ALVO_TOQUE, cores, espaco, fonte, peso, raio } from '../tema';

// (React 19: "ref" é uma prop normal — permite ao ecrã fazer ref.current.focus())
export default function CampoTexto({
  rotulo,
  icone,
  seguro = false,
  multilinha = false,
  ajuda,
  erro,
  limpar = false,
  style,
  ref,
  ...propsInput
}) {
  const [visivel, setVisivel] = useState(false);
  const [focado, setFocado] = useState(false);

  return (
    <View style={[estilos.bloco, style]}>
      {rotulo ? <Text style={estilos.rotulo}>{rotulo}</Text> : null}
      <View
        style={[
          estilos.caixa,
          multilinha && estilos.caixaMultilinha,
          focado && estilos.caixaFocada,
          erro && estilos.caixaErro,
        ]}
      >
        {icone ? <Ionicons name={icone} size={20} color={cores.textoSuave} style={estilos.icone} /> : null}
        <TextInput
          ref={ref}
          accessibilityLabel={rotulo ?? propsInput.placeholder}
          placeholderTextColor={cores.desativado}
          secureTextEntry={seguro && !visivel}
          autoCapitalize={seguro ? 'none' : propsInput.autoCapitalize}
          autoCorrect={seguro ? false : propsInput.autoCorrect}
          multiline={multilinha}
          textAlignVertical={multilinha ? 'top' : 'center'}
          {...propsInput}
          onFocus={(e) => {
            setFocado(true);
            propsInput.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocado(false);
            propsInput.onBlur?.(e);
          }}
          style={[estilos.input, multilinha && estilos.inputMultilinha]}
        />
        {limpar && propsInput.value ? (
          <Pressable
            onPress={() => propsInput.onChangeText?.('')}
            accessibilityRole="button"
            accessibilityLabel="Apagar texto"
            hitSlop={8}
            style={estilos.botaoIcone}
          >
            <Ionicons name="close-circle" size={20} color={cores.desativado} />
          </Pressable>
        ) : null}
        {seguro ? (
          <Pressable
            onPress={() => setVisivel((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={visivel ? 'Ocultar senha' : 'Mostrar senha'}
            hitSlop={8}
            style={estilos.botaoIcone}
          >
            <Ionicons name={visivel ? 'eye-off-outline' : 'eye-outline'} size={22} color={cores.textoSuave} />
          </Pressable>
        ) : null}
      </View>
      {erro ? <Text style={estilos.erro}>{erro}</Text> : ajuda ? <Text style={estilos.ajuda}>{ajuda}</Text> : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  bloco: { gap: 6 },
  rotulo: { fontSize: 14, fontWeight: peso.medio, color: cores.texto },
  caixa: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: ALVO_TOQUE,
    borderWidth: 1.5,
    borderColor: cores.borda,
    borderRadius: raio.md,
    backgroundColor: cores.superficie,
    paddingHorizontal: espaco.md,
  },
  caixaMultilinha: { alignItems: 'flex-start', paddingVertical: espaco.sm },
  caixaFocada: { borderColor: cores.primaria },
  caixaErro: { borderColor: cores.perigo },
  icone: { marginRight: espaco.sm },
  input: { flex: 1, fontSize: fonte.normal + 1, color: cores.texto, paddingVertical: 10 },
  inputMultilinha: { minHeight: 96 },
  botaoIcone: { padding: espaco.xs, marginLeft: espaco.xs },
  ajuda: { fontSize: 13, color: cores.textoSuave },
  erro: { fontSize: 13, color: cores.perigo, fontWeight: peso.medio },
});
