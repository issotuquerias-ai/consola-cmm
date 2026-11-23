// Linha com uma pessoa: avatar (iniciais) ou caixa de seleção, nome, cargo, "chips" e um botão à direita.
// Usada na equipa de uma tarefa, na "Equipa hoje" da Unidade e no ecrã "Enviar equipa".
// Props:
//   nome          nome da pessoa
//   subtitulo     opcional: cargo · unidade
//   detalhe       opcional: linha pequena por baixo (ex.: "Entrada às 08:02")
//   chips         opcional: [{ texto, cor, icone? }] (ex.: situação do dia, estado na equipa)
//   direita       opcional: elemento à direita (ex.: botão de telefonar)
//   onPress       opcional: torna a linha tocável
//   selecionavel  true = mostra uma caixa de seleção em vez do avatar
//   selecionado   estado da caixa de seleção
//   desativado    true = não se pode tocar (ex.: já está na equipa)
//   esbatido      true = aparece mais clara (ex.: retirado da equipa)
//   corAvatar     cor do círculo com as iniciais
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { iniciais } from '../lib/formatacao';
import { cores, espaco, fonte, peso, raio, tingir } from '../tema';
import Chip from './Chip';

export default function LinhaPessoa({
  nome,
  subtitulo,
  detalhe,
  chips = [],
  direita,
  onPress,
  selecionavel = false,
  selecionado = false,
  desativado = false,
  esbatido = false,
  corAvatar = cores.primaria,
  style,
}) {
  const conteudo = (
    <>
      {selecionavel ? (
        <Ionicons
          name={selecionado ? 'checkbox' : 'square-outline'}
          size={28}
          color={desativado ? cores.desativado : selecionado ? cores.primaria : cores.textoSuave}
        />
      ) : (
        <View style={[estilos.avatar, { backgroundColor: tingir(corAvatar, 0.14) }]}>
          <Text style={[estilos.avatarTexto, { color: corAvatar }]}>{iniciais(nome)}</Text>
        </View>
      )}
      <View style={estilos.textos}>
        <Text style={estilos.nome} numberOfLines={1}>
          {nome}
        </Text>
        {subtitulo ? (
          <Text style={estilos.subtitulo} numberOfLines={1}>
            {subtitulo}
          </Text>
        ) : null}
        {chips.length ? (
          <View style={estilos.chips}>
            {chips.map((c) => (
              <Chip key={c.texto} pequeno ponto={!c.icone} icone={c.icone} texto={c.texto} cor={c.cor} />
            ))}
          </View>
        ) : null}
        {detalhe ? (
          <Text style={estilos.detalhe} numberOfLines={2}>
            {detalhe}
          </Text>
        ) : null}
      </View>
      {direita}
    </>
  );

  const estiloBase = [
    estilos.linha,
    selecionado && estilos.selecionada,
    (esbatido || desativado) && estilos.esbatida,
    style,
  ];

  if (!onPress) return <View style={estiloBase}>{conteudo}</View>;
  return (
    <Pressable
      onPress={onPress}
      disabled={desativado}
      accessibilityRole={selecionavel ? 'checkbox' : 'button'}
      accessibilityState={{ checked: selecionavel ? selecionado : undefined, disabled: desativado }}
      accessibilityLabel={[nome, subtitulo, ...chips.map((c) => c.texto), detalhe].filter(Boolean).join('. ')}
      android_ripple={{ color: cores.primariaClara }}
      style={({ pressed }) => [...estiloBase, pressed && estilos.premida]}
    >
      {conteudo}
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  linha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    minHeight: 64,
    paddingVertical: espaco.md,
    paddingHorizontal: espaco.md,
    backgroundColor: cores.superficie,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.borda,
  },
  selecionada: { borderColor: cores.primaria, backgroundColor: tingir(cores.primaria, 0.06) },
  esbatida: { opacity: 0.55 },
  premida: { opacity: 0.85 },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  avatarTexto: { fontSize: fonte.normal, fontWeight: peso.forte },
  textos: { flex: 1, gap: 3 },
  nome: { fontSize: fonte.normal + 1, fontWeight: peso.medio, color: cores.texto },
  subtitulo: { fontSize: 13, color: cores.textoSuave },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.xs, marginTop: 2 },
  detalhe: { fontSize: 13, color: cores.textoSuave },
});
