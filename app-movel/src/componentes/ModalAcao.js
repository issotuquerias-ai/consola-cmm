// Janela de ação em estilo "bottom sheet" (sobe do fundo do ecrã).
// Serve para as ações que pedem dados: "Concluir trabalho" (relatório + resultado), "Informar estado",
// "Nota", "Encaminhar" (lista de unidades), "Encerrar" (resposta ao munícipe), confirmações...
//
// Props:
//   visivel            true/false
//   titulo             título da janela
//   mensagem           opcional: texto explicativo
//   campos             lista de campos, mostrados por esta ordem:
//     { tipo: 'texto',   nome, rotulo, placeholder, multilinha, seguro, teclado, obrigatorio, valorInicial, ajuda }
//     { tipo: 'escolha', nome, rotulo, opcoes: [{ valor, rotulo, cor? }], obrigatorio, valorInicial, multipla }
//     { tipo: 'lista',   nome, rotulo, opcoes: [{ valor, rotulo, descricao?, grupo? }], obrigatorio, valorInicial }
//       (grupo: as opções seguidas com o mesmo grupo ficam debaixo de um título, ex.: unidades por divisão)
//     (todos aceitam mostrarSe: (valores) => boolean, para campos condicionais)
//   textoConfirmar     padrão 'Confirmar'
//   varianteConfirmar  variante do <Botao> (ex.: 'perigo' para encerrar)
//   textoCancelar      padrão 'Cancelar'
//   aoConfirmar(valores)  pode ser async; enquanto corre mostra "a carregar". Se lançar um erro, a
//                         mensagem aparece na janela e esta fica aberta (o utilizador pode corrigir).
//   aoCancelar()
//
// Forma mais prática (promessa) — hook useModalAcao():
//   const [modal, perguntar] = useModalAcao();
//   ...
//   const valores = await perguntar({ titulo: 'Nota', campos: [{ tipo: 'texto', nome: 'mensagem', rotulo: 'Nota', multilinha: true, obrigatorio: true }],
//                                     aoConfirmar: (v) => api(`/api/ocorrencias/${id}/notas`, { metodo: 'POST', corpo: v }) });
//   if (!valores) return; // cancelou
//   ...
//   return (<View>... {modal}</View>);   // não esquecer de colocar {modal} no ecrã
import { useCallback, useMemo, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { correspondePesquisa } from '../lib/formatacao';
import { cores, corTextoSobre, espaco, fonte, peso, raio, sombra, tingir } from '../tema';
import Botao from './Botao';
import CampoTexto from './CampoTexto';

function valoresIniciais(campos) {
  const valores = {};
  for (const campo of campos ?? []) {
    if (campo.valorInicial !== undefined) valores[campo.nome] = campo.valorInicial;
    else if (campo.tipo === 'escolha' && campo.multipla) valores[campo.nome] = [];
    else if (campo.tipo === 'texto' || !campo.tipo) valores[campo.nome] = '';
    else valores[campo.nome] = null;
  }
  return valores;
}

function vazio(valor) {
  if (Array.isArray(valor)) return valor.length === 0;
  if (typeof valor === 'string') return valor.trim() === '';
  return valor == null;
}

export default function ModalAcao({
  visivel,
  titulo,
  mensagem,
  campos = [],
  textoConfirmar = 'Confirmar',
  varianteConfirmar = 'primario',
  textoCancelar = 'Cancelar',
  aoConfirmar,
  aoCancelar,
}) {
  const margens = useSafeAreaInsets();
  const [valores, setValores] = useState(() => valoresIniciais(campos));
  const [erro, setErro] = useState(null);
  const [enviando, setEnviando] = useState(false);

  // Sempre que a janela abre, recomeça com os valores iniciais.
  // (Padrão do React para "ajustar o estado quando uma prop muda", sem useEffect.)
  const [visivelAntes, setVisivelAntes] = useState(visivel);
  if (visivel !== visivelAntes) {
    setVisivelAntes(visivel);
    if (visivel) {
      setValores(valoresIniciais(campos));
      setErro(null);
      setEnviando(false);
    }
  }

  const mudar = (nome, valor) => {
    setValores((anteriores) => ({ ...anteriores, [nome]: valor }));
    setErro(null);
  };

  const camposVisiveis = campos.filter((c) => !c.mostrarSe || c.mostrarSe(valores));

  const confirmar = async () => {
    // Validação dos campos obrigatórios (só os que estão visíveis)
    for (const campo of camposVisiveis) {
      if (campo.obrigatorio && vazio(valores[campo.nome])) {
        const verbo = campo.tipo === 'texto' || !campo.tipo ? 'Preencha' : 'Escolha';
        setErro(`${verbo} «${campo.rotulo ?? campo.nome}».`);
        return;
      }
    }
    // Só se enviam os campos visíveis; os textos vão sem espaços nas pontas
    const resultado = {};
    for (const campo of camposVisiveis) {
      const v = valores[campo.nome];
      resultado[campo.nome] = typeof v === 'string' ? v.trim() : v;
    }
    setEnviando(true);
    try {
      await aoConfirmar?.(resultado);
    } catch (e) {
      setErro(e?.message ?? 'Não foi possível concluir a operação.');
    } finally {
      setEnviando(false);
    }
  };

  const cancelar = () => {
    if (!enviando) aoCancelar?.();
  };

  return (
    <Modal
      visible={visivel}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={cancelar}
    >
      <KeyboardAvoidingView style={estilos.fundo} behavior="padding">
        <Pressable style={StyleSheet.absoluteFill} onPress={cancelar} accessibilityLabel="Fechar" />
        <View style={[estilos.folha, { paddingBottom: margens.bottom + espaco.lg }]}>
          <View style={estilos.pega} />
          <Text style={estilos.titulo}>{titulo}</Text>
          {mensagem ? <Text style={estilos.mensagem}>{mensagem}</Text> : null}

          <ScrollView
            style={estilos.conteudo}
            contentContainerStyle={estilos.conteudoInterior}
            keyboardShouldPersistTaps="handled"
          >
            {camposVisiveis.map((campo) => (
              <Campo key={campo.nome} campo={campo} valor={valores[campo.nome]} aoMudar={(v) => mudar(campo.nome, v)} />
            ))}
            {/* Convenção única: os obrigatórios têm "*"; os outros são opcionais (sem "(opcional)" no rótulo) */}
            {camposVisiveis.some((c) => c.obrigatorio) && camposVisiveis.some((c) => !c.obrigatorio) ? (
              <Text style={estilos.ajuda}>* Campo obrigatório. Os restantes são opcionais.</Text>
            ) : null}
          </ScrollView>

          {erro ? (
            <View style={estilos.erro}>
              <Ionicons name="alert-circle" size={18} color={cores.perigo} />
              <Text style={estilos.erroTexto}>{erro}</Text>
            </View>
          ) : null}

          <View style={estilos.botoes}>
            <Botao
              titulo={textoCancelar}
              variante="secundario"
              onPress={cancelar}
              desativado={enviando}
              style={estilos.botao}
            />
            <Botao
              titulo={textoConfirmar}
              variante={varianteConfirmar}
              onPress={confirmar}
              carregando={enviando}
              style={estilos.botao}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// Um campo da janela, conforme o tipo
function Campo({ campo, valor, aoMudar }) {
  if (campo.tipo === 'escolha') return <CampoEscolha campo={campo} valor={valor} aoMudar={aoMudar} />;
  if (campo.tipo === 'lista') return <CampoLista campo={campo} valor={valor} aoMudar={aoMudar} />;
  return (
    <CampoTexto
      rotulo={campo.rotulo + (campo.obrigatorio ? ' *' : '')}
      placeholder={campo.placeholder}
      multilinha={campo.multilinha}
      seguro={campo.seguro}
      keyboardType={campo.teclado}
      ajuda={campo.ajuda}
      value={valor ?? ''}
      onChangeText={aoMudar}
      maxLength={campo.maximo ?? 2000}
    />
  );
}

// Escolha por "chips" (ex.: Aprovada / Aprovada com reservas / Reprovada). Com multipla: true devolve uma lista.
function CampoEscolha({ campo, valor, aoMudar }) {
  const escolhido = (v) => (campo.multipla ? (valor ?? []).includes(v) : valor === v);
  const alternar = (v) => {
    if (!campo.multipla) return aoMudar(valor === v && !campo.obrigatorio ? null : v);
    const lista = valor ?? [];
    aoMudar(lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);
  };
  return (
    <View style={estilos.campo}>
      {campo.rotulo ? <Text style={estilos.rotulo}>{campo.rotulo + (campo.obrigatorio ? ' *' : '')}</Text> : null}
      {campo.ajuda ? <Text style={estilos.ajuda}>{campo.ajuda}</Text> : null}
      <View style={estilos.opcoes}>
        {(campo.opcoes ?? []).map((opcao) => {
          const ativo = escolhido(opcao.valor);
          const corOpcao = opcao.cor ?? cores.primaria;
          return (
            <Pressable
              key={String(opcao.valor)}
              onPress={() => alternar(opcao.valor)}
              accessibilityRole={campo.multipla ? 'checkbox' : 'radio'}
              accessibilityState={{ checked: ativo }}
              style={[
                estilos.opcao,
                { borderColor: ativo ? corOpcao : cores.borda },
                ativo && { backgroundColor: corOpcao },
              ]}
            >
              {ativo ? <Ionicons name="checkmark" size={16} color={corTextoSobre(corOpcao)} /> : null}
              <Text style={[estilos.opcaoTexto, { color: ativo ? corTextoSobre(corOpcao) : cores.texto }]}>
                {opcao.rotulo}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// Lista com pesquisa (ex.: escolher a unidade para onde encaminhar)
function CampoLista({ campo, valor, aoMudar }) {
  const [pesquisa, setPesquisa] = useState('');
  const filtradas = useMemo(
    () =>
      (campo.opcoes ?? []).filter((o) => correspondePesquisa(pesquisa, o.rotulo, o.descricao, o.grupo)).slice(0, 100),
    [campo.opcoes, pesquisa],
  );
  return (
    <View style={estilos.campo}>
      {campo.rotulo ? <Text style={estilos.rotulo}>{campo.rotulo + (campo.obrigatorio ? ' *' : '')}</Text> : null}
      <View style={estilos.pesquisa}>
        <Ionicons name="search" size={18} color={cores.textoSuave} />
        <TextInput
          value={pesquisa}
          onChangeText={setPesquisa}
          placeholder="Pesquisar…"
          placeholderTextColor={cores.desativado}
          style={estilos.pesquisaInput}
        />
      </View>
      <ScrollView style={estilos.lista} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        {filtradas.length === 0 ? <Text style={estilos.ajuda}>Sem resultados.</Text> : null}
        {filtradas.map((opcao, indice) => {
          const ativo = valor === opcao.valor;
          // Opções com "grupo": mostra um título sempre que o grupo muda (ex.: unidades por divisão)
          const novoGrupo = opcao.grupo && opcao.grupo !== filtradas[indice - 1]?.grupo;
          return (
            <View key={String(opcao.valor)}>
              {novoGrupo ? (
                <Text style={estilos.grupoLista} numberOfLines={1}>
                  {opcao.grupo}
                </Text>
              ) : null}
              <Pressable
                onPress={() => aoMudar(opcao.valor)}
                accessibilityRole="radio"
                accessibilityState={{ checked: ativo }}
                style={[estilos.itemLista, ativo && estilos.itemListaAtivo]}
              >
                <View style={estilos.itemTextos}>
                  <Text style={[estilos.itemTitulo, ativo && { color: cores.primaria }]}>{opcao.rotulo}</Text>
                  {opcao.descricao ? (
                    <Text style={estilos.ajuda} numberOfLines={2}>
                      {opcao.descricao}
                    </Text>
                  ) : null}
                </View>
                {ativo ? <Ionicons name="checkmark-circle" size={22} color={cores.primaria} /> : null}
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

/**
 * Hook com promessa: devolve [elementoModal, abrir].
 * abrir(config) recebe as mesmas props do ModalAcao (sem visivel/aoCancelar) e devolve uma
 * promessa com os valores (ou null se cancelar). Se config.aoConfirmar existir, só fecha depois
 * de ela terminar sem erro.
 */
export function useModalAcao() {
  const [config, setConfig] = useState(null);
  const [visivel, setVisivel] = useState(false);
  const resolverRef = useRef(null);

  const fechar = useCallback((resultado) => {
    resolverRef.current?.(resultado);
    resolverRef.current = null;
    setVisivel(false);
  }, []);

  const abrir = useCallback(
    (novaConfig) =>
      new Promise((resolve) => {
        resolverRef.current?.(null); // se havia outra aberta, fica cancelada
        resolverRef.current = resolve;
        setConfig(novaConfig);
        setVisivel(true);
      }),
    [],
  );

  const elemento = config ? (
    <ModalAcao
      {...config}
      visivel={visivel}
      aoConfirmar={async (valores) => {
        if (config.aoConfirmar) await config.aoConfirmar(valores);
        fechar(valores);
      }}
      aoCancelar={() => fechar(null)}
    />
  ) : null;

  return [elemento, abrir];
}

const estilos = StyleSheet.create({
  fundo: { flex: 1, justifyContent: 'flex-end', backgroundColor: cores.sobreposicao },
  folha: {
    backgroundColor: cores.superficie,
    borderTopLeftRadius: raio.lg + 4,
    borderTopRightRadius: raio.lg + 4,
    paddingHorizontal: espaco.lg,
    paddingTop: espaco.sm,
    maxHeight: '92%',
    ...sombra(3),
  },
  pega: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: cores.borda,
    marginBottom: espaco.md,
  },
  titulo: { fontSize: fonte.grande, fontWeight: peso.forte, color: cores.texto },
  mensagem: { fontSize: fonte.normal, color: cores.textoSuave, marginTop: espaco.xs, lineHeight: 21 },
  conteudo: { flexGrow: 0, marginTop: espaco.md },
  conteudoInterior: { gap: espaco.lg, paddingBottom: espaco.sm },
  campo: { gap: espaco.sm },
  rotulo: { fontSize: 14, fontWeight: peso.medio, color: cores.texto },
  ajuda: { fontSize: 13, color: cores.textoSuave },
  opcoes: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  opcao: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.xs,
    minHeight: 42,
    paddingHorizontal: espaco.md,
    borderRadius: raio.pilula,
    borderWidth: 1.5,
    backgroundColor: cores.superficie,
  },
  opcaoTexto: { fontSize: fonte.normal, fontWeight: peso.medio },
  pesquisa: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    borderWidth: 1.5,
    borderColor: cores.borda,
    borderRadius: raio.md,
    paddingHorizontal: espaco.md,
    minHeight: 44,
  },
  pesquisaInput: { flex: 1, fontSize: fonte.normal, color: cores.texto, paddingVertical: 8 },
  lista: { maxHeight: 260, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md },
  itemLista: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    minHeight: 48,
    paddingHorizontal: espaco.md,
    paddingVertical: espaco.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: cores.borda,
  },
  itemListaAtivo: { backgroundColor: tingir(cores.primaria, 0.08) },
  grupoLista: {
    fontSize: fonte.pequena,
    fontWeight: peso.forte,
    color: cores.textoSuave,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    backgroundColor: cores.fundo,
    paddingHorizontal: espaco.md,
    paddingVertical: 6,
  },
  itemTextos: { flex: 1 },
  itemTitulo: { fontSize: fonte.normal, color: cores.texto, fontWeight: peso.medio },
  erro: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    backgroundColor: tingir(cores.perigo, 0.08),
    borderRadius: raio.sm,
    padding: espaco.md,
    marginTop: espaco.md,
  },
  erroTexto: { flex: 1, color: cores.perigo, fontWeight: peso.medio },
  botoes: { flexDirection: 'row', gap: espaco.md, marginTop: espaco.lg },
  botao: { flex: 1 },
});
