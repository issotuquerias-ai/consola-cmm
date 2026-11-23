// "Enviar equipa" (/ocorrencia/42/equipa) — só chefias.
//   1. GET /api/ocorrencias/:id               → número, assunto, unidade atual e quem já está na equipa
//   2. GET /api/unidades/:unidade_atual_id/membros → pessoas da unidade (e subunidades) com a situação de hoje
//   A chefia escolhe as pessoas (por omissão só as disponíveis: ao serviço e sem saída registada),
//   escreve as instruções e toca em "Enviar equipa (N)" → POST /api/ocorrencias/:id/equipa.
//   Sem a extensão Assiduidade (E5) o servidor não diz quem está ao serviço (situacao = null):
//   o filtro "Só disponíveis" desaparece e a lista mostra toda a unidade com as tarefas ativas de cada um.
//   O servidor notifica cada pessoa: o telemóvel delas toca com «Nova tarefa: OC-…»
//   (ou «Vistoria agendada: VT-…» nas vistorias).
import { useCallback, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, FlatList, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Botao from '../../../componentes/Botao';
import Cabecalho from '../../../componentes/Cabecalho';
import CampoTexto from '../../../componentes/CampoTexto';
import Carregando from '../../../componentes/Carregando';
import Cartao from '../../../componentes/Cartao';
import EstadoVazio from '../../../componentes/EstadoVazio';
import LinhaPessoa from '../../../componentes/LinhaPessoa';
import { useModalAcao } from '../../../componentes/ModalAcao';
import { nomeCurtoFreguesia, rotulo } from '../../../lib/constantes';
import { correspondePesquisa, plural, primeiroNome } from '../../../lib/formatacao';
import { infoExtensao } from '../../../lib/modulos';
import { vibrar } from '../../../lib/notificacoes';
import { useSessao } from '../../../lib/sessao';
import { enviarEquipa, membrosDaUnidade, obterOcorrencia } from '../../../lib/tarefas';
import { cores, espaco, fonte, peso, texto } from '../../../tema';

export default function EcraEnviarEquipa() {
  const { id } = useLocalSearchParams();
  const margens = useSafeAreaInsets();
  const { constantes, modulos } = useSessao();
  const comAssiduidade = modulos.assiduidade;
  const [modal, perguntar] = useModalAcao();

  const [ocorrencia, setOcorrencia] = useState(null);
  const [membros, setMembros] = useState(null);
  const [erro, setErro] = useState(null);
  const [soDisponiveis, setSoDisponiveis] = useState(true);
  const [pesquisa, setPesquisa] = useState('');
  const [selecionados, setSelecionados] = useState([]); // ids escolhidos

  const carregar = useCallback(async () => {
    try {
      const oc = await obterOcorrencia(id);
      setOcorrencia(oc);
      const dados = await membrosDaUnidade(oc.unidade_atual_id);
      setMembros(dados?.membros ?? []);
      setErro(null);
    } catch (e) {
      setErro(e.message);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  if (!ocorrencia || !membros) {
    return (
      <View style={estilos.ecra}>
        <Cabecalho titulo="Enviar equipa" voltar />
        {erro ? (
          <EstadoVazio
            icone="alert-circle-outline"
            cor={cores.perigo}
            titulo="Não foi possível carregar as pessoas da unidade"
            mensagem={erro}
            acao={{ titulo: 'Tentar novamente', icone: 'refresh-outline', onPress: carregar }}
          />
        ) : (
          <Carregando texto="A carregar as pessoas da unidade…" />
        )}
      </View>
    );
  }

  const podeEnviar = (ocorrencia.acoes_permitidas ?? []).includes('enviar_equipa');
  const jaNaEquipa = new Set((ocorrencia.equipa ?? []).filter((e) => e.ativo).map((e) => e.funcionario_id));
  const disponiveis = membros.filter((m) => m.situacao?.disponivel);
  // Sem a assiduidade não se sabe quem está ao serviço: mostra sempre toda a unidade
  const filtrarDisponiveis = comAssiduidade && soDisponiveis;

  // Lista mostrada: filtro "Só disponíveis" + pesquisa (quem já foi escolhido nunca desaparece)
  const mostrados = membros.filter((m) => {
    if (selecionados.includes(m.id)) return true;
    if (filtrarDisponiveis && !m.situacao?.disponivel && !jaNaEquipa.has(m.id)) return false;
    return correspondePesquisa(pesquisa, m.nome, m.cargo, m.unidade_sigla);
  });

  const alternar = (membroId) =>
    setSelecionados((lista) => (lista.includes(membroId) ? lista.filter((x) => x !== membroId) : [...lista, membroId]));

  const confirmarEnvio = async () => {
    const nomes = membros.filter((m) => selecionados.includes(m.id)).map((m) => primeiroNome(m.nome) + ' ' + m.nome.split(' ').pop());
    // O mesmo título que o servidor usa na notificação (vistorias: «Vistoria agendada: VT-…»)
    const tituloNotificacao =
      ocorrencia.tipo === 'vistoria' ? `Vistoria agendada: ${ocorrencia.numero}` : `Nova tarefa: ${ocorrencia.numero}`;
    let resposta = null;
    const valores = await perguntar({
      titulo: `Enviar equipa (${selecionados.length})`,
      mensagem: `${nomes.join(', ')} ${selecionados.length === 1 ? 'vai' : 'vão'} receber a notificação «${tituloNotificacao}».`,
      textoConfirmar: 'Enviar equipa',
      campos: [
        {
          tipo: 'texto',
          nome: 'instrucoes',
          rotulo: 'Instruções para a equipa',
          multilinha: true,
          placeholder: 'Ex.: Isolar a zona e avaliar o risco; levar escoramento.',
          ajuda: 'Aparecem em destaque no telemóvel de cada pessoa.',
        },
      ],
      aoConfirmar: async (v) => {
        resposta = await enviarEquipa(id, selecionados, v.instrucoes);
      },
    });
    if (!valores || !resposta) return;
    vibrar('sucesso');
    router.back();
    Alert.alert('Equipa enviada', `${plural(selecionados.length, 'pessoa notificada', 'pessoas notificadas')}.`);
  };

  return (
    <View style={estilos.ecra}>
      <Cabecalho titulo="Enviar equipa" subtitulo={`${ocorrencia.numero} — ${ocorrencia.assunto}`} voltar />

      {!podeEnviar ? (
        <EstadoVazio
          icone="lock-closed-outline"
          cor={cores.aviso}
          titulo="Não é possível enviar equipa"
          mensagem={`A ocorrência está «${rotulo(constantes, 'estados_ocorrencia', ocorrencia.estado)}» ou não está numa unidade que chefia.`}
          acao={{ titulo: 'Voltar', icone: 'chevron-back', onPress: () => router.back() }}
        />
      ) : (
        <>
          <FlatList
            data={mostrados}
            keyExtractor={(m) => String(m.id)}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={estilos.lista}
            ListHeaderComponent={
              <View style={estilos.cabecalhoLista}>
                <Cartao>
                  <Text style={estilos.assunto} numberOfLines={2}>
                    {ocorrencia.assunto}
                  </Text>
                  <Text style={estilos.suave} numberOfLines={1}>
                    {[ocorrencia.morada, nomeCurtoFreguesia(ocorrencia.freguesia)].filter(Boolean).join(' · ')}
                  </Text>
                  <Text style={estilos.suave}>
                    Unidade: {ocorrencia.unidade_atual?.sigla ?? ocorrencia.unidade_atual_sigla}
                    {jaNaEquipa.size ? ` · ${plural(jaNaEquipa.size, 'pessoa já na equipa', 'pessoas já na equipa')}` : ''}
                  </Text>
                </Cartao>
                {comAssiduidade ? (
                  <View style={estilos.filtro}>
                    <View style={estilos.flex}>
                      <Text style={estilos.filtroTitulo}>Só disponíveis</Text>
                      <Text style={estilos.suave}>
                        {disponiveis.length} de {membros.length} ao serviço agora
                      </Text>
                    </View>
                    <Switch
                      value={soDisponiveis}
                      onValueChange={setSoDisponiveis}
                      trackColor={{ true: cores.primaria, false: cores.borda }}
                      thumbColor={cores.superficie}
                      accessibilityLabel="Mostrar só as pessoas disponíveis"
                    />
                  </View>
                ) : (
                  <Text style={estilos.notaSemAssiduidade}>
                    {`${plural(membros.length, 'pessoa', 'pessoas')} na unidade. Sem a extensão «${infoExtensao(constantes, 'assiduidade').rotulo}» não há informação de presenças: veja as tarefas ativas de cada um.`}
                  </Text>
                )}
                <CampoTexto
                  icone="search"
                  placeholder="Pesquisar por nome ou cargo…"
                  value={pesquisa}
                  onChangeText={setPesquisa}
                  limpar
                  autoCorrect={false}
                />
                <Text style={texto.seccao}>Escolha as pessoas</Text>
              </View>
            }
            ListEmptyComponent={
              <EstadoVazio
                compacto
                icone="people-outline"
                titulo="Ninguém nesta lista"
                mensagem={
                  filtrarDisponiveis ? 'Desligue «Só disponíveis» para ver toda a unidade.' : 'Sem resultados para a pesquisa.'
                }
              />
            }
            renderItem={({ item: m }) => {
              const naEquipa = jaNaEquipa.has(m.id);
              const chips = [];
              if (m.situacao) chips.push({ texto: m.situacao.rotulo, cor: m.situacao.cor });
              if (m.tarefas_ativas > 0) {
                chips.push({
                  texto: plural(m.tarefas_ativas, 'tarefa ativa', 'tarefas ativas'),
                  cor: cores.aviso,
                  icone: 'clipboard-outline',
                });
              }
              if (naEquipa) chips.push({ texto: 'Já na equipa', cor: cores.primaria, icone: 'checkmark' });
              return (
                <LinhaPessoa
                  selecionavel
                  selecionado={naEquipa || selecionados.includes(m.id)}
                  desativado={naEquipa}
                  onPress={() => alternar(m.id)}
                  nome={m.nome}
                  subtitulo={[m.cargo, m.unidade_sigla].filter(Boolean).join(' · ')}
                  chips={chips}
                  detalhe={m.situacao?.detalhe}
                />
              );
            }}
          />
          <View style={[estilos.rodape, { paddingBottom: margens.bottom + espaco.sm }]}>
            <Botao
              titulo={selecionados.length ? `Enviar equipa (${selecionados.length})` : 'Escolha pelo menos uma pessoa'}
              icone="send"
              tamanho="grande"
              larguraTotal
              desativado={selecionados.length === 0}
              onPress={confirmarEnvio}
            />
          </View>
        </>
      )}
      {modal}
    </View>
  );
}

const estilos = StyleSheet.create({
  ecra: { flex: 1, backgroundColor: cores.fundo },
  flex: { flex: 1 },
  lista: { padding: espaco.lg, gap: espaco.sm, paddingBottom: espaco.xl },
  cabecalhoLista: { gap: espaco.md, marginBottom: espaco.xs },
  assunto: { fontSize: fonte.media - 1, fontWeight: peso.forte, color: cores.texto },
  suave: { fontSize: 13, color: cores.textoSuave, marginTop: 2 },
  filtro: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, minHeight: 48 },
  filtroTitulo: { fontSize: fonte.normal + 1, fontWeight: peso.medio, color: cores.texto },
  notaSemAssiduidade: { fontSize: 13, color: cores.textoSuave, lineHeight: 19 },
  rodape: {
    backgroundColor: cores.superficie,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: cores.borda,
    paddingHorizontal: espaco.lg,
    paddingTop: espaco.md,
    boxShadow: '0px -2px 10px rgba(16, 24, 40, 0.08)',
  },
});
