// Linha do tempo (histórico de uma ocorrência): quem fez o quê e quando.
// Props:
//   entradas               lista "historico" do detalhe da ocorrência (vem do servidor da mais antiga para a mais recente):
//                          [{ id, acao, mensagem, estado_anterior, estado_novo, unidade_de_sigla, unidade_para_sigla,
//                             funcionario_nome, criado_em }]
//   constantes             constantes da sessão (rótulos das ações e dos estados)
//   limite                 opcional: mostra só as N mais recentes
//   maisRecentesPrimeiro   true (padrão) = a mais recente em cima
import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';

import { cor, rotulo } from '../lib/constantes';
import { tempoRelativo } from '../lib/formatacao';
import { cores, espaco, fonte, peso, tingir } from '../tema';
import Chip from './Chip';

// Ícone de cada ação (os nomes vêm de constantes.acoes_historico[acao].icone, estilo "Feather";
// aqui convertemos para os nomes equivalentes do Ionicons)
const ICONES = {
  plus: 'add-circle-outline',
  send: 'send-outline',
  undo: 'arrow-undo-outline',
  users: 'people-outline',
  'user-minus': 'person-remove-outline',
  navigation: 'navigate-outline',
  'map-pin': 'location-outline',
  check: 'checkmark',
  clock: 'time-outline',
  message: 'chatbubble-outline',
  camera: 'camera-outline',
  'check-circle': 'checkmark-circle-outline',
  lock: 'lock-closed-outline',
  archive: 'archive-outline',
  rotate: 'refresh-outline',
  clipboard: 'clipboard-outline',
};

// Recurso por ação, caso as constantes não tragam o ícone
const ICONE_POR_ACAO = {
  criada: 'plus',
  encaminhada: 'send',
  devolvida: 'undo',
  equipa_enviada: 'users',
  membro_removido: 'user-minus',
  a_caminho: 'navigation',
  no_local: 'map-pin',
  trabalho_concluido: 'check',
  estado_atualizado: 'clock',
  nota: 'message',
  anexo: 'camera',
  resolvida: 'check-circle',
  encerrada: 'lock',
  arquivada: 'archive',
  reaberta: 'rotate',
  vistoria_resultado: 'clipboard',
};

const COR_POR_ACAO = {
  encerrada: cores.sucesso,
  resolvida: cores.sucesso,
  trabalho_concluido: cores.sucesso,
  arquivada: cores.textoSuave,
  devolvida: cores.aviso,
  estado_atualizado: cores.aviso,
};

export default function LinhaTempo({ entradas = [], constantes, limite, maisRecentesPrimeiro = true }) {
  let lista = maisRecentesPrimeiro ? [...entradas].reverse() : [...entradas];
  if (limite) lista = lista.slice(0, limite);

  if (lista.length === 0) return <Text style={estilos.vazio}>Ainda sem registos.</Text>;

  return (
    <View>
      {lista.map((e, indice) => {
        const nomeIcone = constantes?.acoes_historico?.[e.acao]?.icone ?? ICONE_POR_ACAO[e.acao];
        const corAcao = COR_POR_ACAO[e.acao] ?? cores.primaria;
        const ultima = indice === lista.length - 1;
        const unidades =
          e.unidade_de_sigla || e.unidade_para_sigla
            ? [e.unidade_de_sigla, e.unidade_para_sigla].filter(Boolean).join(' → ')
            : null;
        return (
          <View key={e.id ?? indice} style={estilos.linha}>
            <View style={estilos.coluna}>
              <View style={[estilos.circulo, { backgroundColor: tingir(corAcao, 0.12) }]}>
                <Ionicons name={ICONES[nomeIcone] ?? 'ellipse'} size={16} color={corAcao} />
              </View>
              {!ultima ? <View style={estilos.traco} /> : null}
            </View>
            <View style={[estilos.conteudo, !ultima && estilos.conteudoEspacado]}>
              <View style={estilos.topo}>
                <Text style={estilos.acao}>{rotulo(constantes, 'acoes_historico', e.acao)}</Text>
                <Text style={estilos.quando}>{tempoRelativo(e.criado_em)}</Text>
              </View>
              {e.funcionario_nome || unidades ? (
                <Text style={estilos.autor}>{[e.funcionario_nome, unidades].filter(Boolean).join(' · ')}</Text>
              ) : null}
              {e.estado_novo && e.estado_novo !== e.estado_anterior ? (
                <Chip
                  pequeno
                  ponto
                  texto={rotulo(constantes, 'estados_ocorrencia', e.estado_novo)}
                  cor={cor(constantes, 'estados_ocorrencia', e.estado_novo)}
                  style={estilos.chip}
                />
              ) : null}
              {e.mensagem ? <Text style={estilos.mensagem}>{e.mensagem}</Text> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const estilos = StyleSheet.create({
  vazio: { color: cores.textoSuave, fontSize: fonte.normal },
  linha: { flexDirection: 'row', gap: espaco.md },
  coluna: { alignItems: 'center', width: 30 },
  circulo: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  traco: { flex: 1, width: 2, backgroundColor: cores.borda, marginVertical: 2 },
  conteudo: { flex: 1, paddingTop: 4, gap: 3 },
  conteudoEspacado: { paddingBottom: espaco.lg },
  topo: { flexDirection: 'row', justifyContent: 'space-between', gap: espaco.sm },
  acao: { flex: 1, fontSize: fonte.normal, fontWeight: peso.medio, color: cores.texto },
  quando: { fontSize: fonte.pequena, color: cores.textoSuave },
  autor: { fontSize: 13, color: cores.textoSuave },
  chip: { marginTop: 2 },
  mensagem: { fontSize: fonte.normal, color: cores.texto, lineHeight: 21, marginTop: 2 },
});
