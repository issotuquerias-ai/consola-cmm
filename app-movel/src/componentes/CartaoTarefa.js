// Cartão de uma ocorrência/tarefa numa lista (Início, Tarefas, Caixa de entrada da Unidade).
// Faixa à esquerda com a cor da prioridade (urgente vermelho, alta laranja, normal azul, baixa cinzento).
// Props:
//   ocorrencia   objeto "resumo" de GET /api/ocorrencias (spec 02 §6.4)
//   constantes   constantes da sessão (rótulos/cores)
//   onPress      ao tocar (normalmente router.push(`/tarefa/${id}`))
//   mostrar      'participacao' (padrão: o MEU estado na equipa, para os trabalhadores)
//                | 'estado' (estado da ocorrência, para a caixa de entrada dos chefes)
import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';

import { cor, nomeCurtoFreguesia, rotulo } from '../lib/constantes';
import { tempoRelativo } from '../lib/formatacao';
import { cores, espaco, fonte, peso } from '../tema';
import Cartao from './Cartao';
import Chip from './Chip';

export default function CartaoTarefa({ ocorrencia: oc, constantes, onPress, mostrar = 'participacao' }) {
  if (!oc) return null;
  const corPrioridade = cor(constantes, 'prioridades', oc.prioridade, cores.primaria);
  const participacao = oc.minha_participacao;
  // "NOVA" quando ainda não abri a tarefa (visto_em === null). Se o campo não vier, não mostra.
  const nova = participacao && participacao.visto_em === null;
  const local = [oc.morada, nomeCurtoFreguesia(oc.freguesia)].filter(Boolean).join(' · ');

  let chip;
  if (mostrar === 'participacao' && participacao?.estado) {
    chip = {
      texto: rotulo(constantes, 'estados_equipa', participacao.estado),
      cor: cor(constantes, 'estados_equipa', participacao.estado),
    };
  } else {
    chip = {
      texto: rotulo(constantes, 'estados_ocorrencia', oc.estado),
      cor: cor(constantes, 'estados_ocorrencia', oc.estado),
    };
  }

  const textoEquipa = oc.equipa_total ? `Equipa: ${oc.equipa_concluidos ?? 0}/${oc.equipa_total} concluídos` : null;
  // Leitor de ecrã: tudo o que se vê no cartão, numa frase
  const acessibilidade = [
    nova ? 'Nova tarefa, por abrir' : null,
    `${oc.numero}: ${oc.assunto}`,
    `Prioridade ${rotulo(constantes, 'prioridades', oc.prioridade).toLowerCase()}`,
    chip.texto,
    local,
    textoEquipa,
  ]
    .filter(Boolean)
    .join('. ');

  return (
    <Cartao onPress={onPress} faixaCor={corPrioridade} acessibilidade={acessibilidade}>
      <View style={estilos.topo}>
        <Text style={estilos.numero}>{oc.numero}</Text>
        {oc.prioridade === 'urgente' || oc.prioridade === 'alta' ? (
          <Chip pequeno texto={rotulo(constantes, 'prioridades', oc.prioridade)} cor={corPrioridade} />
        ) : null}
        {nova ? <Chip pequeno solido texto="NOVA" cor={cores.perigo} /> : null}
        <View style={estilos.espaco} />
        <Text style={estilos.quando}>{tempoRelativo(oc.atualizada_em ?? oc.criada_em)}</Text>
      </View>
      <Text style={estilos.assunto} numberOfLines={2}>
        {oc.assunto}
      </Text>
      {local ? (
        <View style={estilos.linha}>
          <Ionicons name="location-outline" size={15} color={cores.textoSuave} />
          <Text style={estilos.local} numberOfLines={1}>
            {local}
          </Text>
        </View>
      ) : null}
      <View style={estilos.rodape}>
        <Chip ponto texto={chip.texto} cor={chip.cor} />
        {textoEquipa ? <Text style={estilos.equipa}>{textoEquipa}</Text> : null}
      </View>
    </Cartao>
  );
}

const estilos = StyleSheet.create({
  topo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, flexWrap: 'wrap' },
  numero: { fontSize: 13, fontWeight: peso.forte, color: cores.primaria, letterSpacing: 0.3 },
  espaco: { flex: 1 },
  quando: { fontSize: fonte.pequena, color: cores.textoSuave },
  assunto: { fontSize: fonte.media - 1, fontWeight: peso.forte, color: cores.texto, marginTop: 6 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  local: { flex: 1, fontSize: 14, color: cores.textoSuave },
  rodape: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: espaco.md },
  equipa: { fontSize: 13, color: cores.textoSuave },
});
