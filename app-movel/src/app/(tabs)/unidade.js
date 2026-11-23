// Separador "Unidade" (só chefias — permissoes.chefiar).
//   "Caixa de entrada": GET /api/ocorrencias?vista=caixa — ocorrências nas unidades que chefio
//                       (filtros rápidos: Por atribuir, Com equipa, Em espera, Por encerrar); toque → /tarefa/[id]
//   "Equipa hoje":      GET /api/assiduidade/equipa — resumo (presentes, no terreno, ausentes…) e a lista
//                       de pessoas com a situação do dia, hora de entrada e botão "Telefonar" (números
//                       fictícios: mostra um aviso em vez de abrir o marcador — ver src/lib/telefone.js).
//   Sem a extensão Assiduidade (E5) o separador chama-se "Equipa": GET /api/unidades/:id/membros (núcleo)
//                       — as pessoas da unidade e as tarefas ativas de cada uma, sem estados de presença.
// As contagens dos dois separadores têm o mesmo significado: número de linhas de cada lista.
// Atualiza ao puxar, ao voltar ao separador e em tempo real (ocorrências e assiduidade).
import { useCallback, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import BotaoIcone from '../../componentes/BotaoIcone';
import Cabecalho from '../../componentes/Cabecalho';
import CampoTexto from '../../componentes/CampoTexto';
import Carregando from '../../componentes/Carregando';
import CartaoTarefa from '../../componentes/CartaoTarefa';
import EstadoVazio from '../../componentes/EstadoVazio';
import LinhaPessoa from '../../componentes/LinhaPessoa';
import Separadores from '../../componentes/Separadores';
import { api, eModuloDesligado, eNaoEncontrado } from '../../lib/api';
import { correspondePesquisa, dataPorExtenso, hora, plural } from '../../lib/formatacao';
import { infoExtensao, MENSAGEM_EXTENSAO_DESLIGADA } from '../../lib/modulos';
import { useSessao } from '../../lib/sessao';
import { FILTROS_CAIXA, filtrarCaixa, listarCaixa, membrosDaUnidade } from '../../lib/tarefas';
import { telefonar, temTelefone } from '../../lib/telefone';
import { useRecarregarComTempoReal } from '../../lib/tempo-real';
import { cores, espaco, fonte, peso, raio, tingir } from '../../tema';

// Converte o resultado de um pedido (Promise.allSettled) em { dados, erro }
function resultado(r) {
  if (r.status === 'fulfilled') return { dados: r.value, erro: null };
  if (eModuloDesligado(r.reason)) return { dados: null, erro: MENSAGEM_EXTENSAO_DESLIGADA };
  return { dados: null, erro: eNaoEncontrado(r.reason) ? 'Ainda não disponível no servidor.' : r.reason?.message };
}

// Unidade cujas pessoas aparecem em "Equipa" sem a assiduidade: a minha (a rota inclui as
// subunidades), se a chefio; senão a primeira das unidades que chefio
function unidadeDaEquipa(utilizador) {
  const geridas = utilizador?.unidades_geridas ?? [];
  const minha = utilizador?.unidade?.id;
  return geridas.includes(minha) ? minha : (geridas[0] ?? minha ?? null);
}

export default function EcraUnidade() {
  const margens = useSafeAreaInsets();
  const { utilizador, constantes, modulos } = useSessao();
  const chefe = Boolean(utilizador?.permissoes?.chefiar);
  const comAssiduidade = modulos.assiduidade;
  const unidadeEquipa = unidadeDaEquipa(utilizador);

  const [separador, setSeparador] = useState('caixa');
  const [caixa, setCaixa] = useState(null); // { dados, erro }
  const [equipa, setEquipa] = useState(null); // { dados, erro }
  const [filtro, setFiltro] = useState('todas');
  const [pesquisa, setPesquisa] = useState('');
  const [aAtualizar, setAAtualizar] = useState(false);

  const carregar = useCallback(async () => {
    if (!chefe) return;
    const pedidoEquipa = comAssiduidade ? api('/api/assiduidade/equipa') : membrosDaUnidade(unidadeEquipa);
    const [c, e] = await Promise.allSettled([listarCaixa(), pedidoEquipa]);
    // Se um pedido falhar, mantém os dados anteriores e mostra só o erro
    setCaixa((anterior) => {
      const novo = resultado(c);
      return novo.dados ? novo : { dados: anterior?.dados ?? null, erro: novo.erro };
    });
    setEquipa((anterior) => {
      const novo = resultado(e);
      return novo.dados ? novo : { dados: anterior?.dados ?? null, erro: novo.erro };
    });
  }, [chefe, comAssiduidade, unidadeEquipa]);

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  useRecarregarComTempoReal(carregar, { recursos: ['ocorrencia', 'assiduidade'], tipos: ['notificacao'] });

  const puxarParaAtualizar = async () => {
    setAAtualizar(true);
    await carregar();
    setAAtualizar(false);
  };

  if (!utilizador) return null;
  if (!chefe) {
    return (
      <View style={estilos.ecra}>
        <Cabecalho titulo="Unidade" />
        <EstadoVazio icone="lock-closed-outline" titulo="Só para chefias" mensagem="Este separador é para quem chefia uma unidade." />
      </View>
    );
  }

  const ocorrencias = caixa?.dados?.ocorrencias ?? [];
  const membros = equipa?.dados?.membros ?? [];
  const resumo = equipa?.dados?.resumo;

  const naCaixa = separador === 'caixa';
  const dados = naCaixa
    ? filtrarCaixa(ocorrencias, filtro)
    : membros.filter((m) => correspondePesquisa(pesquisa, m.nome, m.cargo, m.unidade_sigla, m.situacao?.rotulo));
  const blocoAtual = naCaixa ? caixa : equipa;

  return (
    <View style={estilos.ecra}>
      <Cabecalho titulo="Unidade" subtitulo={`${utilizador.unidade?.sigla ?? ''} — ${utilizador.unidade?.nome ?? ''}`}>
        <Separadores
          escuro
          valor={separador}
          aoMudar={setSeparador}
          opcoes={[
            { valor: 'caixa', rotulo: 'Caixa', contagem: caixa?.dados ? ocorrencias.length : null },
            {
              valor: 'equipa',
              rotulo: comAssiduidade ? 'Equipa hoje' : 'Equipa',
              contagem: equipa?.dados ? membros.length : null,
            },
          ]}
        />
      </Cabecalho>

      {!blocoAtual ? (
        <Carregando texto="A carregar…" />
      ) : (
        <FlatList
          data={dados}
          keyExtractor={(item) => `${separador}-${item.id}`}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[estilos.lista, { paddingBottom: margens.bottom + espaco.xl }]}
          refreshControl={
            <RefreshControl refreshing={aAtualizar} onRefresh={puxarParaAtualizar} colors={[cores.primaria]} />
          }
          ListHeaderComponent={
            <View style={estilos.cabecalhoLista}>
              {blocoAtual.erro ? (
                <View style={estilos.erro}>
                  <Ionicons name="alert-circle" size={18} color={cores.perigo} />
                  <Text style={estilos.erroTexto}>{blocoAtual.erro}</Text>
                </View>
              ) : null}
              {naCaixa ? (
                <Separadores
                  rolavel
                  valor={filtro}
                  aoMudar={setFiltro}
                  opcoes={FILTROS_CAIXA.map((f) => ({
                    valor: f.valor,
                    rotulo: f.rotulo,
                    contagem: filtrarCaixa(ocorrencias, f.valor).length,
                  }))}
                />
              ) : (
                <>
                  {comAssiduidade ? (
                    <>
                      <Text style={estilos.data}>{dataPorExtenso(new Date())}</Text>
                      {resumo ? <ResumoEquipa resumo={resumo} /> : null}
                    </>
                  ) : (
                    <View style={estilos.notaSemAssiduidade}>
                      <Ionicons name="information-circle-outline" size={18} color={cores.textoSuave} />
                      <Text style={estilos.notaSemAssiduidadeTexto}>
                        {`A extensão «${infoExtensao(constantes, 'assiduidade').rotulo}» está desligada neste servidor: aqui ficam as pessoas da unidade e as tarefas ativas de cada uma, sem presenças.`}
                      </Text>
                    </View>
                  )}
                  <CampoTexto
                    icone="search"
                    placeholder={comAssiduidade ? 'Pesquisar pessoa, cargo ou situação…' : 'Pesquisar pessoa ou cargo…'}
                    value={pesquisa}
                    onChangeText={setPesquisa}
                    limpar
                    autoCorrect={false}
                  />
                </>
              )}
            </View>
          }
          ListEmptyComponent={
            blocoAtual.dados ? (
              naCaixa ? (
                <EstadoVazio
                  icone="file-tray-outline"
                  cor={cores.sucesso}
                  titulo={filtro === 'todas' ? 'Caixa de entrada vazia' : 'Sem ocorrências neste filtro'}
                  mensagem="As ocorrências encaminhadas para a sua unidade aparecem aqui."
                />
              ) : (
                <EstadoVazio icone="people-outline" titulo="Ninguém encontrado" />
              )
            ) : null
          }
          renderItem={({ item }) =>
            naCaixa ? (
              <CartaoTarefa
                ocorrencia={item}
                constantes={constantes}
                mostrar="estado"
                onPress={() => router.push(`/tarefa/${item.id}`)}
              />
            ) : (
              <Membro membro={item} eu={item.id === utilizador.id} comAssiduidade={comAssiduidade} />
            )
          }
        />
      )}
    </View>
  );
}

// Números do topo da "Equipa hoje"
function ResumoEquipa({ resumo }) {
  const numeros = [
    { rotulo: 'Presentes', valor: resumo.presentes, total: resumo.total, cor: cores.sucesso, icone: 'people-outline' },
    { rotulo: 'No terreno', valor: resumo.no_terreno, cor: '#0d9488', icone: 'navigate-outline' },
    { rotulo: 'Ausentes', valor: resumo.ausentes, cor: '#0ea5e9', icone: 'airplane-outline' },
    { rotulo: 'Faltas injust.', valor: resumo.faltas_injustificadas, cor: cores.perigo, icone: 'close-circle-outline' },
    { rotulo: 'Sem registo', valor: resumo.sem_registo, cor: '#ea580c', icone: 'help-circle-outline' },
    { rotulo: 'Justif. pendentes', valor: resumo.justificacoes_pendentes, cor: '#f97316', icone: 'document-text-outline' },
  ];
  return (
    <View style={estilos.resumo}>
      {numeros.map((n) => (
        <View key={n.rotulo} style={[estilos.numero, { backgroundColor: tingir(n.cor, 0.09), borderColor: tingir(n.cor, 0.3) }]}>
          <View style={estilos.numeroTopo}>
            <Ionicons name={n.icone} size={16} color={n.cor} />
            <Text style={[estilos.numeroValor, { color: n.cor }]}>
              {n.valor ?? 0}
              {n.total != null ? <Text style={estilos.numeroTotal}>/{n.total}</Text> : null}
            </Text>
          </View>
          <Text style={estilos.numeroRotulo} numberOfLines={1}>
            {n.rotulo}
          </Text>
        </View>
      ))}
    </View>
  );
}

// Uma pessoa da "Equipa hoje": situação do dia (chip), entrada e telefone.
// Sem a assiduidade (situacao e registo vêm a null): só as tarefas ativas e o telefone.
function Membro({ membro: m, eu, comAssiduidade }) {
  const situacao = m.situacao ?? {};
  const entrada = m.registo?.hora_entrada ? `Entrada às ${hora(m.registo.hora_entrada)}` : null;
  // O detalhe do servidor já diz "Entrada às 08:02"; no terreno diz a ocorrência — juntamos a entrada
  const detalhe =
    situacao.codigo === 'no_terreno' ? [situacao.detalhe, entrada].filter(Boolean).join(' · ') : situacao.detalhe ?? entrada;
  let chips = situacao.rotulo ? [{ texto: situacao.rotulo, cor: situacao.cor ?? cores.textoSuave }] : [];
  if (!comAssiduidade) {
    chips =
      m.tarefas_ativas > 0
        ? [{ texto: plural(m.tarefas_ativas, 'tarefa ativa', 'tarefas ativas'), cor: cores.aviso, icone: 'clipboard-outline' }]
        : [{ texto: 'Sem tarefas ativas', cor: cores.textoSuave }];
  }
  return (
    <LinhaPessoa
      nome={eu ? `${m.nome} (eu)` : m.nome}
      subtitulo={[m.cargo, m.unidade_sigla].filter(Boolean).join(' · ')}
      chips={chips}
      detalhe={comAssiduidade ? detalhe : null}
      corAvatar={situacao.cor ?? cores.primaria}
      direita={
        temTelefone(m.telefone) && !eu ? (
          <BotaoIcone
            icone="call"
            cor={cores.sucesso}
            rotulo={`Telefonar a ${m.nome}`}
            onPress={() => telefonar(m.telefone, m.nome)}
          />
        ) : null
      }
    />
  );
}

const estilos = StyleSheet.create({
  ecra: { flex: 1, backgroundColor: cores.fundo },
  lista: { padding: espaco.lg, gap: espaco.sm, flexGrow: 1 },
  cabecalhoLista: { gap: espaco.md, marginBottom: espaco.xs },
  data: { fontSize: 14, color: cores.textoSuave, fontWeight: peso.medio },
  erro: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    padding: espaco.md,
    borderRadius: raio.sm,
    backgroundColor: tingir(cores.perigo, 0.08),
  },
  erroTexto: { flex: 1, color: cores.perigo, fontWeight: peso.medio },
  notaSemAssiduidade: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: espaco.sm,
    padding: espaco.md,
    borderRadius: raio.sm,
    backgroundColor: tingir(cores.primaria, 0.05),
  },
  notaSemAssiduidadeTexto: { flex: 1, fontSize: 13, color: cores.textoSuave, lineHeight: 19 },
  resumo: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  numero: {
    flexGrow: 1,
    flexBasis: '30%',
    borderRadius: raio.md,
    borderWidth: 1,
    paddingVertical: espaco.sm,
    paddingHorizontal: espaco.md,
  },
  numeroTopo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  numeroValor: { fontSize: fonte.grande, fontWeight: peso.forte },
  numeroTotal: { fontSize: fonte.normal, fontWeight: peso.normal, color: cores.textoSuave },
  numeroRotulo: { fontSize: 12, color: cores.textoSuave, marginTop: 2 },
});
