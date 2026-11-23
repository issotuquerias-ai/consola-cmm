// Lista com caixa de pesquisa para escolher um item (pessoas, unidades...).
// É uma FlatList: deve ser o elemento que faz scroll no ecrã (não a coloque dentro de um ScrollView).
// Props:
//   itens            lista de objetos
//   aoEscolher(item) chamado ao tocar num item
//   selecionado      opcional: chave do item escolhido (fica destacado)
//   obterChave       (item) => chave única       (padrão: item.id)
//   obterTitulo      (item) => texto principal   (padrão: item.nome)
//   obterSubtitulo   opcional: (item) => texto secundário
//   obterDetalhe     opcional: (item) => texto pequeno à direita (ex.: nº mecanográfico)
//   textosPesquisa   opcional: (item) => [textos onde pesquisar] (padrão: título + subtítulo + detalhe)
//   placeholder      texto da caixa de pesquisa (padrão 'Pesquisar…')
//   vazio            texto quando não há resultados
//   cabecalho        opcional: elemento mostrado antes da pesquisa (ListHeaderComponent)
//   comPesquisa      false = esconde a caixa de pesquisa
//   style            estilos extra para a FlatList
import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { correspondePesquisa } from '../lib/formatacao';
import { cores, espaco, fonte, peso, raio, tingir } from '../tema';
import CampoTexto from './CampoTexto';

export default function SeletorLista({
  itens = [],
  aoEscolher,
  selecionado,
  obterChave = (item) => item.id,
  obterTitulo = (item) => item.nome,
  obterSubtitulo,
  obterDetalhe,
  textosPesquisa,
  placeholder = 'Pesquisar…',
  vazio = 'Sem resultados.',
  cabecalho,
  comPesquisa = true,
  style,
  contentContainerStyle,
}) {
  const [pesquisa, setPesquisa] = useState('');

  const filtrados = useMemo(() => {
    if (!pesquisa.trim()) return itens;
    return itens.filter((item) => {
      const textos = textosPesquisa
        ? textosPesquisa(item)
        : [obterTitulo(item), obterSubtitulo?.(item), obterDetalhe?.(item)];
      return correspondePesquisa(pesquisa, ...textos);
    });
  }, [itens, pesquisa, textosPesquisa, obterTitulo, obterSubtitulo, obterDetalhe]);

  return (
    <FlatList
      data={filtrados}
      keyExtractor={(item) => String(obterChave(item))}
      keyboardShouldPersistTaps="handled"
      style={style}
      contentContainerStyle={[estilos.conteudo, contentContainerStyle]}
      ListHeaderComponent={
        <View style={estilos.cabecalho}>
          {cabecalho}
          {comPesquisa ? (
            <CampoTexto
              icone="search"
              placeholder={placeholder}
              value={pesquisa}
              onChangeText={setPesquisa}
              limpar
              autoCorrect={false}
              returnKeyType="search"
            />
          ) : null}
        </View>
      }
      ListEmptyComponent={<Text style={estilos.vazio}>{vazio}</Text>}
      renderItem={({ item }) => {
        const ativo = selecionado != null && obterChave(item) === selecionado;
        const subtitulo = obterSubtitulo?.(item);
        const detalhe = obterDetalhe?.(item);
        return (
          <Pressable
            onPress={() => aoEscolher?.(item)}
            accessibilityRole="button"
            accessibilityState={{ selected: ativo }}
            android_ripple={{ color: cores.primariaClara }}
            style={({ pressed }) => [estilos.item, ativo && estilos.itemAtivo, pressed && estilos.premido]}
          >
            <View style={estilos.textos}>
              <Text style={[estilos.titulo, ativo && estilos.tituloAtivo]} numberOfLines={1}>
                {obterTitulo(item)}
              </Text>
              {subtitulo ? (
                <Text style={estilos.subtitulo} numberOfLines={2}>
                  {subtitulo}
                </Text>
              ) : null}
            </View>
            {detalhe ? <Text style={estilos.detalhe}>{detalhe}</Text> : null}
            <Ionicons
              name={ativo ? 'checkmark-circle' : 'chevron-forward'}
              size={ativo ? 22 : 18}
              color={ativo ? cores.primaria : cores.desativado}
            />
          </Pressable>
        );
      }}
    />
  );
}

const estilos = StyleSheet.create({
  conteudo: { padding: espaco.lg, gap: espaco.sm },
  cabecalho: { gap: espaco.md, marginBottom: espaco.xs },
  vazio: { textAlign: 'center', color: cores.textoSuave, padding: espaco.xl },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    minHeight: 56,
    paddingHorizontal: espaco.lg,
    paddingVertical: espaco.md,
    backgroundColor: cores.superficie,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.borda,
  },
  itemAtivo: { borderColor: cores.primaria, backgroundColor: tingir(cores.primaria, 0.06) },
  premido: { opacity: 0.85 },
  textos: { flex: 1, gap: 2 },
  titulo: { fontSize: fonte.normal + 1, fontWeight: peso.medio, color: cores.texto },
  tituloAtivo: { color: cores.primaria },
  subtitulo: { fontSize: 13, color: cores.textoSuave },
  detalhe: { fontSize: fonte.pequena, color: cores.textoSuave, fontVariant: ['tabular-nums'] },
});
