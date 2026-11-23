// Separador "Início": resumo do dia para quem está no terreno.
//   - cumprimento ("Bom dia, Ana") + perfil/unidade; sino com o número de notificações por ler
//   - aviso de Proteção Civil ativo (GET /api/pc/estado), toque → separador Alertas  [extensão E6]
//   - cartão grande "NOVA TAREFA" quando há tarefas que ainda não abri (toque → abre a tarefa)
//   - cartão "Hoje": assiduidade (GET /api/assiduidade/eu) com "Registar entrada" / "Registar saída"  [E5]
//   - chefes: mini-resumo (GET /api/painel): caixa de entrada, presentes, no terreno (sem a assiduidade
//     o painel traz "equipa" a null: caixa de entrada, urgentes e em espera)
//   - até 3 tarefas ativas (GET /api/ocorrencias?vista=tarefas) + "Ver todas"
// Extensões desligadas no servidor (useSessao().modulos): os blocos delas nem são pedidos nem aparecem.
// Cada bloco é independente: se uma rota ainda não existir no servidor (404) mostra uma mensagem
// simpática e o resto do ecrã continua a funcionar. Atualiza ao puxar para baixo, ao voltar ao
// separador e quando o servidor avisa que algo mudou (WebSocket ou, no plano B, a sondagem).
import { useCallback, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import BannerAlerta from '../../componentes/BannerAlerta';
import Botao from '../../componentes/Botao';
import Cabecalho, { BotaoCabecalho } from '../../componentes/Cabecalho';
import Carregando from '../../componentes/Carregando';
import Cartao from '../../componentes/Cartao';
import CartaoTarefa from '../../componentes/CartaoTarefa';
import Chip from '../../componentes/Chip';
import EstadoVazio from '../../componentes/EstadoVazio';
import { api, eModuloDesligado, eNaoEncontrado, ErroApi } from '../../lib/api';
import { cor, entrada, nomeCurtoFreguesia, pesoNivelAlerta, rotulo } from '../../lib/constantes';
import { dataPorExtenso, hora, primeiroNome, saudacao } from '../../lib/formatacao';
import { useNaoLidas, vibrar } from '../../lib/notificacoes';
import { useSessao } from '../../lib/sessao';
import { separarTarefas } from '../../lib/tarefas';
import { useRecarregarComTempoReal } from '../../lib/tempo-real';
import { cores, corTextoSobre, espaco, fonte, peso, raio, sombra, texto, tingir } from '../../tema';

// Texto igual em todos os ecrãs vazios de tarefas (no Expo Go só há notificação com a app aberta)
const MENSAGEM_SEM_TAREFAS =
  'Quando a sua chefia lhe atribuir uma tarefa, recebe uma notificação (com a app aberta) e a tarefa aparece aqui.';

// Bloco de uma extensão desligada no servidor: não é pedido nem mostrado
const DESLIGADO = { dados: null, erro: null, desligado: true };

// Converte o resultado de um pedido (Promise.allSettled) em { dados, erro }
function resultado(r) {
  if (r.status === 'fulfilled') return r.value === DESLIGADO ? DESLIGADO : { dados: r.value, erro: null };
  const e = r.reason;
  // O servidor foi reiniciado com a extensão desligada (as constantes novas chegam a seguir)
  if (eModuloDesligado(e)) return DESLIGADO;
  if (eNaoEncontrado(e)) return { dados: null, erro: 'Ainda não disponível no servidor.', semRota: true };
  return { dados: null, erro: e?.message ?? 'Erro ao carregar.', semLigacao: e instanceof ErroApi && e.semLigacao };
}

export default function EcraInicio() {
  const margens = useSafeAreaInsets();
  const { utilizador, constantes, modulos } = useSessao();
  const { naoLidas } = useNaoLidas();
  const chefe = Boolean(utilizador?.permissoes?.chefiar);
  const comPC = modulos.protecao_civil;
  const comAssiduidade = modulos.assiduidade;

  const [blocos, setBlocos] = useState(null); // { pc, assiduidade, tarefas, painel }
  const [aAtualizar, setAAtualizar] = useState(false);
  const [aRegistar, setARegistar] = useState(false);

  const carregar = useCallback(async () => {
    const pedidos = [
      comPC ? api('/api/pc/estado') : Promise.resolve(DESLIGADO),
      comAssiduidade ? api('/api/assiduidade/eu') : Promise.resolve(DESLIGADO),
      api('/api/ocorrencias?vista=tarefas'),
      chefe ? api('/api/painel') : Promise.resolve(null),
    ];
    const [pc, assiduidade, tarefas, painel] = (await Promise.allSettled(pedidos)).map(resultado);
    setBlocos({ pc, assiduidade, tarefas, painel });
  }, [chefe, comPC, comAssiduidade]);

  // Carrega ao entrar no separador (e sempre que se volta a ele)
  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  // Tempo real: tarefas, assiduidade e alertas mudaram no servidor → recarrega
  useRecarregarComTempoReal(carregar, {
    recursos: ['ocorrencia', 'assiduidade', 'alerta', 'pc'],
    tipos: ['alerta', 'notificacao'],
  });

  const puxarParaAtualizar = async () => {
    setAAtualizar(true);
    await carregar();
    setAAtualizar(false);
  };

  // Registar entrada/saída (POST /api/assiduidade/entrada|saida)
  const registar = async (tipo) => {
    setARegistar(true);
    try {
      const resposta = await api(`/api/assiduidade/${tipo}`, { metodo: 'POST' });
      vibrar('sucesso');
      setBlocos((b) => ({
        ...b,
        assiduidade: { dados: { ...(b?.assiduidade?.dados ?? {}), hoje: resposta?.registo ?? null }, erro: null },
      }));
      carregar();
    } catch (e) {
      vibrar('erro');
      Alert.alert(
        tipo === 'entrada' ? 'Não foi possível registar a entrada' : 'Não foi possível registar a saída',
        e.message,
      );
    } finally {
      setARegistar(false);
    }
  };

  const confirmarSaida = () => {
    const agora = new Date();
    const horaAgora = `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`;
    Alert.alert('Registar saída', `Confirma a saída às ${horaAgora}?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Registar saída', onPress: () => registar('saida') },
    ]);
  };

  if (!utilizador) return null; // a sessão terminou: o layout raiz leva para o login

  // "Sem ligação" quando todos os pedidos feitos falharam por falta de resposta
  const semLigacao =
    blocos && [blocos.pc, blocos.assiduidade, blocos.tarefas].filter((b) => !b.desligado).every((b) => b.semLigacao);

  return (
    <View style={estilos.ecra}>
      <Cabecalho
        titulo={`${saudacao()}, ${primeiroNome(utilizador.nome)}`}
        subtitulo={[utilizador.perfil_rotulo ?? utilizador.cargo, utilizador.unidade?.sigla].filter(Boolean).join(' · ')}
        direita={
          <BotaoCabecalho
            icone="notifications-outline"
            rotulo={`Notificações${naoLidas ? ` (${naoLidas} por ler)` : ''}`}
            badge={naoLidas}
            onPress={() => router.push('/notificacoes')}
          />
        }
      />
      {!blocos ? (
        <Carregando texto="A carregar o seu dia…" />
      ) : (
        <ScrollView
          contentContainerStyle={[estilos.conteudo, { paddingBottom: margens.bottom + espaco.xl }]}
          refreshControl={
            <RefreshControl refreshing={aAtualizar} onRefresh={puxarParaAtualizar} colors={[cores.primaria]} />
          }
        >
          {semLigacao ? (
            <Cartao style={estilos.cartaoErro}>
              <EstadoVazio
                compacto
                icone="cloud-offline-outline"
                cor={cores.perigo}
                titulo="Sem ligação ao servidor"
                mensagem={blocos.tarefas.erro}
                acao={{ titulo: 'Tentar novamente', icone: 'refresh-outline', onPress: puxarParaAtualizar }}
              />
            </Cartao>
          ) : null}

          {!blocos.pc.desligado ? <BlocoAlerta bloco={blocos.pc} constantes={constantes} /> : null}

          <BlocoNovaTarefa bloco={blocos.tarefas} constantes={constantes} />

          {!blocos.assiduidade.desligado ? (
            <BlocoHoje
              bloco={blocos.assiduidade}
              constantes={constantes}
              aRegistar={aRegistar}
              aoEntrar={() => registar('entrada')}
              aoSair={confirmarSaida}
            />
          ) : null}

          {chefe ? <BlocoChefe bloco={blocos.painel} /> : null}

          <BlocoTarefas bloco={blocos.tarefas} constantes={constantes} />
        </ScrollView>
      )}
    </View>
  );
}

// ---------------------------------------------------------------- aviso de Proteção Civil
function BlocoAlerta({ bloco, constantes }) {
  const alertas = bloco?.dados?.alertas_ativos ?? [];
  if (alertas.length === 0) return null;
  // Mostra o mais grave (vermelho > laranja > amarelo > azul)
  const ordenados = [...alertas].sort(
    (a, b) => pesoNivelAlerta(constantes, b.nivel) - pesoNivelAlerta(constantes, a.nivel),
  );
  return (
    <BannerAlerta
      alerta={ordenados[0]}
      constantes={constantes}
      outros={ordenados.length - 1}
      onPress={() => router.push('/alertas')}
    />
  );
}

// ---------------------------------------------------------------- "NOVA TAREFA" (ainda não aberta)
// Cartão grande e colorido para quem está no terreno não deixar passar uma tarefa nova.
// Desaparece sozinho quando a tarefa é aberta (o servidor regista "visto_em").
function BlocoNovaTarefa({ bloco, constantes }) {
  const { ativas } = separarTarefas(bloco?.dados?.ocorrencias ?? []);
  const novas = ativas.filter((oc) => oc.minha_participacao && oc.minha_participacao.visto_em === null);
  if (novas.length === 0) return null;
  const oc = novas[0]; // o servidor já ordena: urgentes/altas primeiro, depois as mais recentes
  const urgente = oc.prioridade === 'urgente' || oc.prioridade === 'alta';
  const fundo = urgente ? cor(constantes, 'prioridades', oc.prioridade, cores.perigo) : cores.primaria;
  const corTexto = corTextoSobre(fundo);
  const local = [oc.morada, nomeCurtoFreguesia(oc.freguesia)].filter(Boolean).join(' · ');
  const outras = novas.length - 1;
  const titulo = oc.tipo === 'vistoria' ? 'NOVA VISTORIA' : 'NOVA TAREFA';
  return (
    <Pressable
      onPress={() => router.push(`/tarefa/${oc.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${titulo}: ${oc.numero}, ${oc.assunto}. ${local}. Toque para abrir.`}
      style={({ pressed }) => [estilos.novaTarefa, { backgroundColor: fundo }, pressed && estilos.premido]}
    >
      <View style={estilos.novaTopo}>
        <Ionicons name="notifications" size={22} color={corTexto} />
        <Text style={[estilos.novaTitulo, { color: corTexto }]}>{titulo}</Text>
        <View style={estilos.flex} />
        <Text style={[estilos.novaNumero, { color: corTexto }]}>{oc.numero}</Text>
      </View>
      {urgente ? (
        <Text style={[estilos.novaPrioridade, { color: corTexto }]}>
          Prioridade {rotulo(constantes, 'prioridades', oc.prioridade).toLowerCase()}
        </Text>
      ) : null}
      <Text style={[estilos.novaAssunto, { color: corTexto }]} numberOfLines={2}>
        {oc.assunto}
      </Text>
      {local ? (
        <Text style={[estilos.novaLocal, { color: corTexto }]} numberOfLines={1}>
          {local}
        </Text>
      ) : null}
      <View style={estilos.novaRodape}>
        <Text style={[estilos.novaAbrir, { color: corTexto }]}>Abrir a tarefa</Text>
        <Ionicons name="arrow-forward" size={18} color={corTexto} />
      </View>
      {outras > 0 ? (
        <Text style={[estilos.novaOutras, { color: corTexto }]}>
          {outras === 1 ? 'Há mais 1 tarefa nova' : `Há mais ${outras} tarefas novas`} no separador Tarefas.
        </Text>
      ) : null}
    </Pressable>
  );
}

// ---------------------------------------------------------------- cartão "Hoje" (assiduidade)
function BlocoHoje({ bloco, constantes, aRegistar, aoEntrar, aoSair }) {
  const hoje = bloco?.dados?.hoje ?? null;
  const infoEstado = hoje ? entrada(constantes, 'estados_assiduidade', hoje.estado) : null;
  // conta_como: 'presenca' | 'ausencia_justificada' | 'ausencia_injustificada' | 'folga'
  const contaComo = infoEstado?.conta_como ?? (hoje?.estado === 'presente' ? 'presenca' : null);
  const podeEntrar = !hoje || (!hoje.hora_entrada && (contaComo === 'presenca' || contaComo === 'folga'));
  const podeSair = Boolean(hoje?.hora_entrada && !hoje?.hora_saida);

  let resumo;
  if (!hoje) resumo = 'Ainda não registou a entrada hoje.';
  else if (hoje.hora_entrada && hoje.hora_saida)
    resumo = `Entrada às ${hora(hoje.hora_entrada)} · saída às ${hora(hoje.hora_saida)}.`;
  else if (hoje.hora_entrada) resumo = `Ao serviço desde as ${hora(hoje.hora_entrada)}.`;
  else resumo = infoEstado?.descricao ?? 'Registo do dia sem hora de entrada.';

  return (
    <Cartao>
      <View style={estilos.linhaTitulo}>
        <Text style={texto.seccao}>Hoje</Text>
        <Text style={estilos.data}>{dataPorExtenso(new Date())}</Text>
      </View>
      {bloco?.erro ? (
        <Text style={estilos.erroBloco}>{bloco.erro}</Text>
      ) : (
        <>
          <View style={estilos.estadoHoje}>
            {hoje ? (
              <Chip
                ponto
                texto={rotulo(constantes, 'estados_assiduidade', hoje.estado)}
                cor={cor(constantes, 'estados_assiduidade', hoje.estado, cores.sucesso)}
              />
            ) : (
              <Chip ponto texto="Sem registo" cor={cores.textoSuave} />
            )}
          </View>
          <Text style={estilos.resumoHoje}>{resumo}</Text>
          {hoje?.estado === 'falta_injustificada' ? (
            <Text style={estilos.notaFalta}>
              Tem uma falta injustificada registada hoje. Fale com a sua chefia ou apresente a justificação na
              consola.
            </Text>
          ) : null}
          {podeEntrar ? (
            <Botao
              titulo="Registar entrada"
              icone="enter-outline"
              tamanho="grande"
              variante="sucesso"
              larguraTotal
              carregando={aRegistar}
              onPress={aoEntrar}
              style={estilos.botaoHoje}
            />
          ) : null}
          {podeSair ? (
            <Botao
              titulo="Registar saída"
              icone="exit-outline"
              tamanho="grande"
              variante="secundario"
              larguraTotal
              carregando={aRegistar}
              onPress={aoSair}
              style={estilos.botaoHoje}
            />
          ) : null}
        </>
      )}
    </Cartao>
  );
}

// ---------------------------------------------------------------- resumo para chefes
// Com a assiduidade (E5): caixa, presentes e no terreno. Sem ela (painel.equipa = null), números
// só do núcleo: caixa de entrada, urgentes abertas e em espera.
function BlocoChefe({ bloco }) {
  if (bloco?.erro) {
    return (
      <Cartao>
        <Text style={texto.seccao}>A minha unidade</Text>
        <Text style={estilos.erroBloco}>{bloco.erro}</Text>
      </Cartao>
    );
  }
  const painel = bloco?.dados;
  const caixa = { rotulo: 'Na caixa', valor: painel?.ocorrencias?.caixa, icone: 'file-tray-outline', cor: cores.primaria };
  const numeros = painel?.equipa
    ? [
        caixa,
        {
          rotulo: 'Presentes',
          valor: painel.equipa.presentes,
          total: painel.equipa.total,
          icone: 'people-outline',
          cor: cores.sucesso,
        },
        { rotulo: 'No terreno', valor: painel.equipa.no_terreno, icone: 'navigate-outline', cor: '#0e7490' },
      ]
    : [
        caixa,
        {
          rotulo: 'Urgentes',
          valor: painel?.ocorrencias?.urgentes_abertas,
          icone: 'alert-circle-outline',
          cor: cores.perigo,
        },
        {
          rotulo: 'Em espera',
          valor: painel?.ocorrencias?.por_estado?.em_espera,
          icone: 'pause-circle-outline',
          cor: cores.espera,
        },
      ];
  return (
    <Pressable
      onPress={() => router.navigate('/unidade')}
      accessibilityRole="button"
      accessibilityLabel={`A minha unidade: ${numeros
        .map((n) => `${n.rotulo} ${n.valor ?? 'sem dados'}${n.total != null ? ` de ${n.total}` : ''}`)
        .join(', ')}. Abrir o separador Unidade.`}
      style={({ pressed }) => [estilos.cartaoChefe, pressed && estilos.premido]}
    >
      <View style={estilos.linhaTitulo}>
        <Text style={texto.seccao}>A minha unidade</Text>
        <Ionicons name="chevron-forward" size={18} color={cores.desativado} />
      </View>
      <View style={estilos.resumoChefe}>
        {numeros.map((n) => (
          <View key={n.rotulo} style={estilos.numeroChefe}>
            <View style={[estilos.iconeNumero, { backgroundColor: tingir(n.cor, 0.12) }]}>
              <Ionicons name={n.icone} size={18} color={n.cor} />
            </View>
            <Text style={estilos.valorChefe}>
              {n.valor ?? '—'}
              {n.total != null ? <Text style={estilos.totalChefe}>/{n.total}</Text> : null}
            </Text>
            <Text style={estilos.rotuloChefe}>{n.rotulo}</Text>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

// ---------------------------------------------------------------- tarefas ativas
function BlocoTarefas({ bloco, constantes }) {
  const todas = bloco?.dados?.ocorrencias ?? [];
  // "Ativas" = ainda não concluí a minha parte (mesma regra do separador Tarefas)
  const { ativas } = separarTarefas(todas);
  return (
    <View style={estilos.seccaoTarefas}>
      <View style={estilos.linhaTitulo}>
        <Text style={texto.seccao}>Tarefas ativas{ativas.length ? ` (${ativas.length})` : ''}</Text>
        <Pressable onPress={() => router.navigate('/tarefas')} hitSlop={10} accessibilityRole="link">
          <Text style={estilos.verTodas}>Ver todas</Text>
        </Pressable>
      </View>
      {bloco?.erro ? (
        <Cartao>
          <Text style={estilos.erroBloco}>{bloco.erro}</Text>
        </Cartao>
      ) : ativas.length === 0 ? (
        <Cartao>
          <EstadoVazio
            compacto
            icone="checkmark-done-outline"
            cor={cores.sucesso}
            titulo="Sem tarefas ativas"
            mensagem={MENSAGEM_SEM_TAREFAS}
          />
        </Cartao>
      ) : (
        ativas
          .slice(0, 3)
          .map((oc) => (
            <CartaoTarefa
              key={oc.id}
              ocorrencia={oc}
              constantes={constantes}
              onPress={() => router.push(`/tarefa/${oc.id}`)}
            />
          ))
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  ecra: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { padding: espaco.lg, gap: espaco.lg },
  cartaoErro: { borderColor: tingir(cores.perigo, 0.4) },
  linhaTitulo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: espaco.sm },
  data: { fontSize: 13, color: cores.textoSuave },
  estadoHoje: { flexDirection: 'row', marginTop: espaco.md },
  resumoHoje: { fontSize: fonte.normal + 1, color: cores.texto, marginTop: espaco.sm },
  notaFalta: { fontSize: 14, color: cores.perigo, marginTop: espaco.sm },
  botaoHoje: { marginTop: espaco.lg },
  erroBloco: { fontSize: 14, color: cores.textoSuave, marginTop: espaco.sm },
  flex: { flex: 1 },
  premido: { opacity: 0.85 },
  // cartão "NOVA TAREFA"
  novaTarefa: { borderRadius: raio.md, padding: espaco.lg, gap: 4, ...sombra(2) },
  novaTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  novaTitulo: { fontSize: fonte.media, fontWeight: peso.forte, letterSpacing: 0.8 },
  novaNumero: { fontSize: 13, fontWeight: peso.forte, opacity: 0.95 },
  novaPrioridade: { fontSize: 13, fontWeight: peso.forte, textTransform: 'uppercase', marginTop: 2 },
  novaAssunto: { fontSize: fonte.grande, fontWeight: peso.forte, marginTop: espaco.xs },
  novaLocal: { fontSize: 14, opacity: 0.95 },
  novaRodape: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs, marginTop: espaco.sm },
  novaAbrir: { fontSize: fonte.normal, fontWeight: peso.forte },
  novaOutras: { fontSize: 13, opacity: 0.95, marginTop: 2 },
  // resumo para chefes
  cartaoChefe: {
    backgroundColor: cores.superficie,
    borderRadius: raio.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: cores.borda,
    padding: espaco.lg,
    paddingBottom: espaco.md,
    gap: espaco.md,
  },
  resumoChefe: { flexDirection: 'row' },
  numeroChefe: { flex: 1, alignItems: 'center', gap: 4 },
  iconeNumero: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  valorChefe: { fontSize: fonte.grande + 2, fontWeight: peso.forte, color: cores.texto },
  totalChefe: { fontSize: fonte.normal, fontWeight: peso.normal, color: cores.textoSuave },
  rotuloChefe: { fontSize: 13, color: cores.textoSuave },
  seccaoTarefas: { gap: espaco.md },
  verTodas: { color: cores.primaria, fontWeight: peso.forte, fontSize: 14 },
});
