// Separador "Tarefas": as ocorrências em que sou elemento ativo da equipa.
//   GET /api/ocorrencias?vista=tarefas (o servidor já ordena: urgentes/altas primeiro, depois as mais recentes)
//   Separadores "Ativas | Concluídas":
//     Ativas     = ainda tenho trabalho a fazer (Por iniciar, A caminho, No local)
//     Concluídas = já concluí a minha parte, ou a ocorrência foi resolvida (ficam visíveis 24 h)
//   Cada cartão mostra a faixa da prioridade, o meu estado e "NOVA" se ainda não a abri.
//   Atualiza ao puxar para baixo, ao voltar ao separador e em tempo real (WebSocket ou, sem ele, o
//   plano B que pergunta ao servidor de 15 em 15 s): quando a chefia envia uma equipa, a tarefa
//   aparece aqui sem tocar em nada.
import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Cabecalho from '../../componentes/Cabecalho';
import Carregando from '../../componentes/Carregando';
import CartaoTarefa from '../../componentes/CartaoTarefa';
import EstadoVazio from '../../componentes/EstadoVazio';
import Separadores from '../../componentes/Separadores';
import { ErroApi } from '../../lib/api';
import { useSessao } from '../../lib/sessao';
import { listarTarefas, separarTarefas } from '../../lib/tarefas';
import { useRecarregarComTempoReal } from '../../lib/tempo-real';
import { cores, espaco } from '../../tema';

export default function EcraTarefas() {
  const margens = useSafeAreaInsets();
  const { constantes } = useSessao();
  const [lista, setLista] = useState(null); // null = ainda a carregar
  const [erro, setErro] = useState(null);
  const [separador, setSeparador] = useState('ativas');
  const [aAtualizar, setAAtualizar] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const dados = await listarTarefas();
      setLista(dados?.ocorrencias ?? []);
      setErro(null);
    } catch (e) {
      // Mantém a lista anterior (se havia) e mostra o erro por cima
      setErro({ mensagem: e.message, semLigacao: e instanceof ErroApi && e.semLigacao });
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  // Nova tarefa, alterações feitas pela chefia ou pelos colegas → recarrega
  useRecarregarComTempoReal(carregar, { recursos: ['ocorrencia'], tipos: ['notificacao'] });

  const puxarParaAtualizar = async () => {
    setAAtualizar(true);
    await carregar();
    setAAtualizar(false);
  };

  const { ativas, concluidas } = separarTarefas(lista ?? []);
  const mostradas = separador === 'ativas' ? ativas : concluidas;
  const novas = ativas.filter((oc) => oc.minha_participacao?.visto_em === null).length;

  let subtitulo = 'As tarefas atribuídas a si';
  if (lista) subtitulo = novas > 0 ? `${novas} ${novas === 1 ? 'tarefa nova' : 'tarefas novas'} por abrir` : subtitulo;

  return (
    <View style={estilos.ecra}>
      <Cabecalho titulo="Tarefas" subtitulo={subtitulo}>
        <Separadores
          escuro
          valor={separador}
          aoMudar={setSeparador}
          opcoes={[
            { valor: 'ativas', rotulo: 'Ativas', contagem: lista ? ativas.length : null },
            { valor: 'concluidas', rotulo: 'Concluídas', contagem: lista ? concluidas.length : null },
          ]}
        />
      </Cabecalho>

      {lista === null && !erro ? (
        <Carregando texto="A carregar as suas tarefas…" />
      ) : lista === null && erro ? (
        <EstadoVazio
          icone={erro.semLigacao ? 'cloud-offline-outline' : 'alert-circle-outline'}
          cor={cores.perigo}
          titulo={erro.semLigacao ? 'Sem ligação ao servidor' : 'Não foi possível carregar as tarefas'}
          mensagem={erro.mensagem}
          acao={{ titulo: 'Tentar novamente', icone: 'refresh-outline', onPress: puxarParaAtualizar }}
        />
      ) : (
        <FlatList
          data={mostradas}
          keyExtractor={(oc) => String(oc.id)}
          contentContainerStyle={[estilos.lista, { paddingBottom: margens.bottom + espaco.xl }]}
          refreshControl={
            <RefreshControl refreshing={aAtualizar} onRefresh={puxarParaAtualizar} colors={[cores.primaria]} />
          }
          ListHeaderComponent={
            erro ? (
              <EstadoVazio
                compacto
                icone="cloud-offline-outline"
                cor={cores.perigo}
                titulo="Lista desatualizada"
                mensagem={erro.mensagem}
              />
            ) : null
          }
          ListEmptyComponent={
            separador === 'ativas' ? (
              <EstadoVazio
                icone="checkmark-done-outline"
                cor={cores.sucesso}
                titulo="Sem tarefas ativas"
                mensagem="Quando a sua chefia lhe atribuir uma tarefa, recebe uma notificação (com a app aberta) e a tarefa aparece aqui."
              />
            ) : (
              <EstadoVazio
                icone="archive-outline"
                titulo="Sem tarefas concluídas"
                mensagem="As tarefas que concluir ficam aqui (as resolvidas ficam visíveis durante 24 horas)."
              />
            )
          }
          renderItem={({ item }) => (
            <CartaoTarefa ocorrencia={item} constantes={constantes} onPress={() => router.push(`/tarefa/${item.id}`)} />
          )}
        />
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  ecra: { flex: 1, backgroundColor: cores.fundo },
  lista: { padding: espaco.lg, gap: espaco.md, flexGrow: 1 },
});
