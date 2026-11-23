// "Emitir aviso (simulação)" (/alerta-novo) — só membros do SMPC. Tudo é EXERCÍCIO.
//   1. Tipo de risco → carrega o modelo de aviso (GET /api/pc/modelos): tipo de aviso, nível sugerido,
//      título, mensagem e medidas de autoproteção (o utilizador pode alterar tudo).
//   2. Tipo de aviso (preventivo / de ação), nível (azul/amarelo/laranja/vermelho), freguesias, validade.
//   3. Confirmação → POST /api/pc/alertas.
// Quem pode emitir (pc_validar: Coordenador(a) Municipal, Vereador(a), Presidente) só escolhe os níveis
// da sua competência (permissoes.pc_niveis) e pode "Emitir aviso" ou "Guardar como rascunho".
// Os técnicos do SMPC só preparam rascunhos: "Enviar para validação" (quem valida é notificado).
// Extensão E6: com a Proteção Civil desligada no servidor mostra «Esta extensão está desligada».
import { useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Botao from '../componentes/Botao';
import Cabecalho from '../componentes/Cabecalho';
import CampoTexto from '../componentes/CampoTexto';
import Cartao from '../componentes/Cartao';
import EstadoVazio from '../componentes/EstadoVazio';
import ExtensaoDesligada from '../componentes/ExtensaoDesligada';
import { useModalAcao } from '../componentes/ModalAcao';
import { api } from '../lib/api';
import { cor, entrada, listar, nomeCurtoFreguesia, rotulo, rotuloNivel } from '../lib/constantes';
import { daquiAHoras, dataHora } from '../lib/formatacao';
import { vibrar } from '../lib/notificacoes';
import { useSessao } from '../lib/sessao';
import { cores, corTextoSobre, espaco, fonte, peso, raio, texto, tingir } from '../tema';

const TODO_CONCELHO = 'Todo o concelho'; // o servidor aceita esta expressão em vez da lista de freguesias
const VALIDADES = [
  { valor: null, rotulo: 'Sem prazo' },
  { valor: 12, rotulo: '12 horas' },
  { valor: 24, rotulo: '24 horas' },
  { valor: 48, rotulo: '48 horas' },
];
const NIVEIS_RECURSO = ['azul', 'amarelo', 'laranja', 'vermelho'];
// Quem pode validar avisos (cargos por extenso)
const QUEM_VALIDA =
  'Coordenador(a) Municipal de Proteção Civil, Vereador(a) com o pelouro da Proteção Civil ou Presidente da Câmara';

export default function EcraAlertaNovo() {
  const margens = useSafeAreaInsets();
  const { utilizador, constantes, modulos } = useSessao();
  const pcLigada = modulos.protecao_civil;
  const permissoes = utilizador?.permissoes ?? {};
  const podeEmitir = Boolean(permissoes.pc_validar && permissoes.pc_niveis?.length);
  const [modal, perguntar] = useModalAcao();

  const [modelos, setModelos] = useState({});
  const [risco, setRisco] = useState(null);
  const [tipoAviso, setTipoAviso] = useState('preventivo');
  const [nivel, setNivel] = useState(null);
  const [freguesias, setFreguesias] = useState([]);
  const [validade, setValidade] = useState(24);
  const [titulo, setTitulo] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [medidas, setMedidas] = useState('');
  const [erro, setErro] = useState(null);
  const [aEnviar, setAEnviar] = useState(null); // 'emitir' | 'rascunho'

  // Modelos de aviso por risco (texto pré-preenchido). Sem modelos o formulário funciona na mesma.
  useEffect(() => {
    if (!pcLigada) return undefined;
    let ativo = true;
    api('/api/pc/modelos')
      .then((dados) => {
        if (ativo) setModelos(dados?.modelos ?? {});
      })
      .catch(() => {});
    return () => {
      ativo = false;
    };
  }, [pcLigada]);

  if (!pcLigada) return <ExtensaoDesligada extensao="protecao_civil" titulo="Emitir aviso" voltar />;

  if (!permissoes.protecao_civil) {
    return (
      <View style={estilos.ecra}>
        <Cabecalho titulo="Emitir aviso" subtitulo="Simulação — EXERCÍCIO" voltar />
        <EstadoVazio
          icone="lock-closed-outline"
          cor={cores.pc}
          titulo="Só para o Serviço Municipal de Proteção Civil"
          mensagem="Os avisos à população são preparados e emitidos pelo SMPC."
        />
      </View>
    );
  }

  const listaNiveis = listar(constantes, 'niveis_alerta');
  const niveis = listaNiveis.length ? listaNiveis : NIVEIS_RECURSO.map((chave) => ({ chave, ...entrada(null, 'niveis_alerta', chave) }));
  // Quem emite só pode escolher os níveis da sua competência; os rascunhos podem ter qualquer nível
  const nivelPermitido = (chave) => !podeEmitir || permissoes.pc_niveis.includes(chave);
  const listaFreguesias = listar(constantes, 'freguesias').map((f) => f.nome);

  // Aplica o modelo do risco escolhido (pergunta antes de apagar texto já escrito)
  const aplicarModelo = (chave) => {
    const m = modelos?.[chave];
    if (!m) return;
    const usar = () => {
      if (m.tipo_aviso) setTipoAviso(m.tipo_aviso);
      if (m.nivel_sugerido && nivelPermitido(m.nivel_sugerido)) setNivel(m.nivel_sugerido);
      setTitulo(m.titulo ?? '');
      setMensagem(m.mensagem ?? '');
      setMedidas(m.medidas ?? '');
    };
    if (titulo.trim() || mensagem.trim() || medidas.trim()) {
      Alert.alert('Usar o modelo deste risco?', 'O título, a mensagem e as medidas que já escreveu serão substituídos.', [
        { text: 'Manter o meu texto', style: 'cancel' },
        { text: 'Usar o modelo', onPress: usar },
      ]);
    } else {
      usar();
    }
  };

  const escolherRisco = async () => {
    const valores = await perguntar({
      titulo: 'Tipo de risco',
      mensagem: 'Os riscos com modelo preenchem o aviso automaticamente.',
      textoConfirmar: 'Escolher',
      campos: [
        {
          tipo: 'lista',
          nome: 'risco',
          rotulo: 'Risco',
          obrigatorio: true,
          valorInicial: risco,
          opcoes: listar(constantes, 'riscos').map((r) => ({
            valor: r.chave,
            rotulo: r.rotulo,
            descricao: modelos?.[r.chave] ? 'Com modelo de aviso' : undefined,
          })),
        },
      ],
    });
    if (!valores?.risco) return;
    setRisco(valores.risco);
    setErro(null);
    aplicarModelo(valores.risco);
  };

  const alternarFreguesia = (nome) => {
    setErro(null);
    if (nome === TODO_CONCELHO) {
      setFreguesias((lista) => (lista.includes(TODO_CONCELHO) ? [] : [TODO_CONCELHO]));
      return;
    }
    setFreguesias((lista) => {
      const semConcelho = lista.filter((f) => f !== TODO_CONCELHO);
      return semConcelho.includes(nome) ? semConcelho.filter((f) => f !== nome) : [...semConcelho, nome];
    });
  };

  // Validação simples antes de enviar (o servidor volta a validar tudo)
  const verificar = () => {
    if (!risco) return 'Escolha o tipo de risco.';
    if (!nivel) return 'Escolha o nível do aviso.';
    if (freguesias.length === 0) return 'Escolha as freguesias abrangidas (ou «Todo o concelho»).';
    if (!titulo.trim()) return 'Escreva o título do aviso.';
    if (!mensagem.trim()) return 'Escreva a mensagem à população.';
    return null;
  };

  const enviar = (comoRascunho) => {
    const problema = verificar();
    if (problema) {
      setErro(problema);
      vibrar('erro');
      return;
    }
    const nomeNivel = rotuloNivel(constantes, nivel);
    const titulos = comoRascunho
      ? podeEmitir
        ? ['Guardar como rascunho?', 'O aviso fica guardado por validar. Não é enviado a ninguém.']
        : ['Enviar para validação?', `O aviso fica em rascunho e quem o pode validar (${QUEM_VALIDA}) é notificado.`]
      : [
          `Emitir aviso ${nomeNivel.toLowerCase()}?`,
          `EXERCÍCIO — Todos os trabalhadores da Câmara recebem a notificação «${titulo.trim()}».`,
        ];
    Alert.alert(titulos[0], titulos[1], [
      { text: 'Cancelar', style: 'cancel' },
      { text: comoRascunho ? (podeEmitir ? 'Guardar' : 'Enviar') : 'Emitir', onPress: () => confirmar(comoRascunho) },
    ]);
  };

  const confirmar = async (comoRascunho) => {
    setAEnviar(comoRascunho ? 'rascunho' : 'emitir');
    setErro(null);
    try {
      const alerta = await api('/api/pc/alertas', {
        metodo: 'POST',
        corpo: {
          tipo_aviso: tipoAviso,
          nivel,
          tipo_risco: risco,
          titulo: titulo.trim(),
          mensagem: mensagem.trim(),
          medidas: medidas.trim() || undefined,
          freguesias,
          valido_ate: validade ? daquiAHoras(validade) : undefined,
          rascunho: comoRascunho,
        },
      });
      vibrar('sucesso');
      router.back();
      if (alerta?.estado === 'ativo') {
        Alert.alert(
          'Aviso emitido',
          `Aviso ${alerta.codigo ? `${alerta.codigo} ` : ''}emitido. Todos os trabalhadores foram notificados (EXERCÍCIO).`,
        );
      } else {
        Alert.alert(
          podeEmitir ? 'Rascunho guardado' : 'Enviado para validação',
          podeEmitir ? 'Pode validá-lo mais tarde no separador Alertas.' : 'Quem valida os avisos foi notificado.',
        );
      }
    } catch (e) {
      vibrar('erro');
      setErro(e.message);
    } finally {
      setAEnviar(null);
    }
  };

  return (
    <View style={estilos.ecra}>
      <Cabecalho titulo="Emitir aviso" subtitulo="Aviso à população — EXERCÍCIO" voltar />
      <KeyboardAvoidingView style={estilos.flex} behavior="padding">
        <ScrollView contentContainerStyle={estilos.conteudo} keyboardShouldPersistTaps="handled">
          <View style={estilos.simulacao}>
            <Ionicons name="school-outline" size={18} color={cores.pc} />
            <Text style={estilos.simulacaoTexto}>
              Simulação: o aviso é marcado EXERCÍCIO e só chega aos trabalhadores da Câmara (não à população).
              {podeEmitir ? '' : ' Como técnico(a), o aviso que preparar fica em rascunho até ser validado.'}
            </Text>
          </View>

          {/* ---------------- risco */}
          <Text style={texto.seccao}>1. Tipo de risco</Text>
          <Pressable
            onPress={escolherRisco}
            accessibilityRole="button"
            accessibilityLabel="Escolher o tipo de risco"
            style={({ pressed }) => [estilos.seletor, pressed && estilos.premido]}
          >
            <Ionicons name="pulse-outline" size={22} color={cores.pc} />
            <Text style={[estilos.seletorTexto, !risco && estilos.placeholder]} numberOfLines={2}>
              {risco ? rotulo(constantes, 'riscos', risco) : 'Escolher o risco…'}
            </Text>
            <Ionicons name="chevron-down" size={20} color={cores.textoSuave} />
          </Pressable>
          {risco && modelos?.[risco] ? (
            <Text style={estilos.ajuda}>Modelo aplicado — reveja e ajuste o texto antes de emitir.</Text>
          ) : null}

          {/* ---------------- tipo de aviso */}
          <Text style={texto.seccao}>2. Tipo de aviso</Text>
          <View style={estilos.linhaOpcoes}>
            {listar(constantes, 'tipos_aviso').map((t) => {
              const ativo = tipoAviso === t.chave;
              return (
                <Pressable
                  key={t.chave}
                  onPress={() => setTipoAviso(t.chave)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: ativo }}
                  style={[estilos.opcaoTipo, ativo && estilos.opcaoTipoAtiva]}
                >
                  <Text style={[estilos.opcaoTitulo, ativo && { color: cores.pc }]}>{t.rotulo}</Text>
                  {t.descricao ? (
                    <Text style={estilos.opcaoDescricao} numberOfLines={3}>
                      {t.descricao}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          {/* ---------------- nível */}
          <Text style={texto.seccao}>3. Nível</Text>
          <View style={estilos.niveis}>
            {niveis.map((n) => {
              const ativo = nivel === n.chave;
              const permitido = nivelPermitido(n.chave);
              const corNivel = n.cor ?? cor(constantes, 'niveis_alerta', n.chave);
              return (
                <Pressable
                  key={n.chave}
                  disabled={!permitido}
                  onPress={() => {
                    setNivel(n.chave);
                    setErro(null);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: ativo, disabled: !permitido }}
                  style={[
                    estilos.nivel,
                    { borderColor: corNivel },
                    ativo && { backgroundColor: corNivel },
                    !permitido && estilos.nivelBloqueado,
                  ]}
                >
                  <View style={estilos.nivelTopo}>
                    <View style={[estilos.bola, { backgroundColor: ativo ? corTextoSobre(corNivel) : corNivel }]} />
                    <Text style={[estilos.nivelNome, ativo && { color: corTextoSobre(corNivel) }]}>
                      {rotuloNivel(constantes, n.chave)}
                    </Text>
                  </View>
                  <Text style={[estilos.nivelDescricao, ativo && { color: corTextoSobre(corNivel) }]} numberOfLines={3}>
                    {permitido ? (n.descricao ?? '') : 'Requer validação superior'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* ---------------- freguesias */}
          <Text style={texto.seccao}>4. Freguesias abrangidas</Text>
          <View style={estilos.chips}>
            {[TODO_CONCELHO, ...listaFreguesias].map((nome) => {
              const ativo = freguesias.includes(nome);
              return (
                <Pressable
                  key={nome}
                  onPress={() => alternarFreguesia(nome)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: ativo }}
                  style={[estilos.chip, ativo && estilos.chipAtivo]}
                >
                  {ativo ? <Ionicons name="checkmark" size={16} color={cores.textoInverso} /> : null}
                  <Text style={[estilos.chipTexto, ativo && estilos.chipTextoAtivo]}>
                    {nome === TODO_CONCELHO ? nome : nomeCurtoFreguesia(nome)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* ---------------- texto do aviso */}
          <Text style={texto.seccao}>5. Texto do aviso</Text>
          <Cartao>
            <View style={estilos.campos}>
              <CampoTexto
                rotulo="Título *"
                value={titulo}
                onChangeText={(v) => {
                  setTitulo(v);
                  setErro(null);
                }}
                placeholder="Ex.: Risco de inundação na zona ribeirinha"
                maxLength={150}
              />
              <CampoTexto
                rotulo="Mensagem à população *"
                multilinha
                value={mensagem}
                onChangeText={(v) => {
                  setMensagem(v);
                  setErro(null);
                }}
                placeholder="O que se prevê, onde e quando."
                maxLength={2000}
              />
              <CampoTexto
                rotulo="Medidas de autoproteção"
                multilinha
                value={medidas}
                onChangeText={setMedidas}
                placeholder={'Não atravesse zonas inundadas.\nLigue 112 apenas em emergência.'}
                ajuda="Uma medida por linha."
                maxLength={2000}
              />
            </View>
          </Cartao>

          {/* ---------------- validade */}
          <Text style={texto.seccao}>6. Validade</Text>
          <View style={estilos.chips}>
            {VALIDADES.map((v) => {
              const ativo = validade === v.valor;
              return (
                <Pressable
                  key={v.rotulo}
                  onPress={() => setValidade(v.valor)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: ativo }}
                  style={[estilos.chip, ativo && estilos.chipAtivo]}
                >
                  <Text style={[estilos.chipTexto, ativo && estilos.chipTextoAtivo]}>{v.rotulo}</Text>
                </Pressable>
              );
            })}
          </View>
          {validade ? <Text style={estilos.ajuda}>Válido até {dataHora(daquiAHoras(validade))}.</Text> : null}
        </ScrollView>

        {/* ---------------- botões fixos em baixo */}
        <View style={[estilos.rodape, { paddingBottom: margens.bottom + espaco.sm }]}>
          {erro ? (
            <View style={estilos.erro}>
              <Ionicons name="alert-circle" size={18} color={cores.perigo} />
              <Text style={estilos.erroTexto}>{erro}</Text>
            </View>
          ) : null}
          {podeEmitir ? (
            <>
              <Botao
                titulo="Emitir aviso"
                icone="megaphone"
                variante="pc"
                tamanho="grande"
                larguraTotal
                carregando={aEnviar === 'emitir'}
                desativado={Boolean(aEnviar)}
                onPress={() => enviar(false)}
              />
              <Botao
                titulo="Guardar como rascunho"
                icone="save-outline"
                variante="fantasma"
                larguraTotal
                carregando={aEnviar === 'rascunho'}
                desativado={Boolean(aEnviar)}
                onPress={() => enviar(true)}
              />
            </>
          ) : (
            <Botao
              titulo="Enviar para validação"
              icone="paper-plane"
              variante="pc"
              tamanho="grande"
              larguraTotal
              carregando={aEnviar === 'rascunho'}
              onPress={() => enviar(true)}
            />
          )}
        </View>
      </KeyboardAvoidingView>
      {modal}
    </View>
  );
}

const estilos = StyleSheet.create({
  ecra: { flex: 1, backgroundColor: cores.fundo },
  flex: { flex: 1 },
  conteudo: { padding: espaco.lg, gap: espaco.md, paddingBottom: espaco.xl },
  simulacao: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    padding: espaco.md,
    borderRadius: 10,
    backgroundColor: tingir(cores.pc, 0.08),
    borderWidth: 1,
    borderColor: tingir(cores.pc, 0.3),
  },
  simulacaoTexto: { flex: 1, fontSize: 13, color: '#9a3a06', lineHeight: 18 },
  ajuda: { fontSize: 13, color: cores.textoSuave, marginTop: -4 },
  premido: { opacity: 0.85 },
  seletor: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    minHeight: 56,
    paddingHorizontal: espaco.lg,
    backgroundColor: cores.superficie,
    borderRadius: raio.md,
    borderWidth: 1.5,
    borderColor: cores.borda,
  },
  seletorTexto: { flex: 1, fontSize: fonte.normal + 1, color: cores.texto, fontWeight: peso.medio },
  placeholder: { color: cores.desativado, fontWeight: peso.normal },
  linhaOpcoes: { flexDirection: 'row', gap: espaco.sm },
  opcaoTipo: {
    flex: 1,
    padding: espaco.md,
    backgroundColor: cores.superficie,
    borderRadius: raio.md,
    borderWidth: 1.5,
    borderColor: cores.borda,
    gap: 4,
  },
  opcaoTipoAtiva: { borderColor: cores.pc, backgroundColor: tingir(cores.pc, 0.06) },
  opcaoTitulo: { fontSize: fonte.normal, fontWeight: peso.forte, color: cores.texto },
  opcaoDescricao: { fontSize: 12, color: cores.textoSuave, lineHeight: 16 },
  niveis: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  nivel: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 76,
    padding: espaco.md,
    borderRadius: raio.md,
    borderWidth: 2,
    backgroundColor: cores.superficie,
    gap: 4,
  },
  nivelBloqueado: { opacity: 0.4 },
  nivelTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  bola: { width: 12, height: 12, borderRadius: 6 },
  nivelNome: { fontSize: fonte.normal + 1, fontWeight: peso.forte, color: cores.texto },
  nivelDescricao: { fontSize: 12, color: cores.textoSuave, lineHeight: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: espaco.md,
    borderRadius: raio.pilula,
    borderWidth: 1.5,
    borderColor: cores.borda,
    backgroundColor: cores.superficie,
  },
  chipAtivo: { backgroundColor: cores.pc, borderColor: cores.pc },
  chipTexto: { fontSize: fonte.normal - 1, fontWeight: peso.medio, color: cores.texto },
  chipTextoAtivo: { color: cores.textoInverso },
  campos: { gap: espaco.lg },
  rodape: {
    backgroundColor: cores.superficie,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: cores.borda,
    paddingHorizontal: espaco.lg,
    paddingTop: espaco.md,
    gap: espaco.xs,
    boxShadow: '0px -2px 10px rgba(16, 24, 40, 0.08)',
  },
  erro: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    backgroundColor: tingir(cores.perigo, 0.08),
    borderRadius: raio.sm,
    padding: espaco.sm,
  },
  erroTexto: { flex: 1, color: cores.perigo, fontWeight: peso.medio },
});
