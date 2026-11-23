// Separador "Mapa" — o «Mapa do concelho». Só aparece a quem tem utilizador.permissoes.ver_mapa:
// as unidades que trabalham sobretudo na rua, as chefias que as gerem e a Proteção Civil.
// É a extensão E3: com o mapa desligado no servidor (modulos.mapa = false) o separador fica escondido
// e, se a rota for aberta diretamente, mostra «Esta extensão está desligada neste servidor».
//   GET /api/mapa (src/lib/mapa.js): as ocorrências abertas com localização, conforme o âmbito
//     "As suas tarefas e as ocorrências das suas unidades" ou "Todo o concelho — Proteção Civil".
//     Quem não chefia nenhuma unidade só tem as suas tarefas: por baixo aparece a nota da consola.
//   Filtros: Todas · As minhas tarefas · Urgentes (só a prioridade urgente — o contorno vermelho).
//   Marcadores com a cor do estado (legenda por cima do mapa): maiores nas prioridades urgente e alta,
//     contorno vermelho nas urgentes e anel azul-escuro nas MINHAS tarefas. As que, na vista atual,
//     ficariam umas por cima das outras juntam-se num grupo (círculo azul-escuro com o número):
//     tocar no grupo aproxima o mapa até se separarem.
//   Toque num marcador → cartão em baixo (número, estado, assunto, local, unidade, equipa) com
//     «Como chegar» (Mapas da Apple ou Google Maps) e «Abrir» (/tarefa/[id]) — este só quando
//     pode_abrir; senão "Tratada por <sigla>" (a Proteção Civil vê o concelho todo, mas só abre o
//     que já podia abrir). O cartão ocupa no máximo 55 % da área do mapa (o meio faz scroll) e o
//     mapa anda para o marcador ficar a meio do espaço livre entre a legenda e o cartão.
//     Tocar no mapa fecha o cartão.
//   Botões sobre o mapa: «A minha localização» (GPS — src/lib/localizacao.js) e «Ver tudo»; com um
//     cartão aberto ficam por cima dele, ou escondidos se não couberem (nunca sobre a legenda).
// Atualiza ao voltar ao separador, no botão do cabeçalho e em tempo real (ocorrências alteradas);
// o tempo real só recarrega com o separador à vista (ao voltar a ele, recarrega na mesma).
// Mapa: react-native-maps (incluído no Expo Go — Google Maps no Android, Mapas da Apple no iPhone).
// Sem internet o fundo do mapa não aparece, mas os marcadores, os filtros e o cartão continuam a funcionar.
import { useCallback, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import Botao from '../../componentes/Botao';
import BotaoComoChegar from '../../componentes/BotaoComoChegar';
import BotaoIcone from '../../componentes/BotaoIcone';
import Cabecalho, { BotaoCabecalho } from '../../componentes/Cabecalho';
import Carregando from '../../componentes/Carregando';
import Cartao from '../../componentes/Cartao';
import Chip from '../../componentes/Chip';
import EstadoVazio from '../../componentes/EstadoVazio';
import ExtensaoDesligada from '../../componentes/ExtensaoDesligada';
import Separadores from '../../componentes/Separadores';
import { eNaoEncontrado, ErroApi } from '../../lib/api';
import { cor, nomeCurtoFreguesia, rotulo } from '../../lib/constantes';
import { dataHora, tempoNaFrase } from '../../lib/formatacao';
import { obterPosicaoAtual } from '../../lib/localizacao';
import {
  agruparMarcadores,
  alturaMaximaCartao,
  aspetoGrupo,
  aspetoMarcador,
  centroAcimaDoCartao,
  contarPorEstado,
  eMinhaTarefa,
  eUrgente,
  eUrgenteOuAlta,
  filtrarMapa,
  FILTROS_MAPA,
  notaAmbito,
  obterMapa,
  posicaoBotoesMapa,
  regiaoDasOcorrencias,
  regiaoDoGrupo,
  regiaoEmTorno,
  resumoEquipa,
  soAsMinhasTarefas,
  textoAmbito,
  textosMapaVazio,
  textoSemLocalizacao,
} from '../../lib/mapa';
import { useSessao } from '../../lib/sessao';
import { useRecarregarComTempoReal } from '../../lib/tempo-real';
import { cores, espaco, fonte, peso, raio, sombra, tingir } from '../../tema';

const COR_TEXTO_CABECALHO = '#c9d8e8'; // a mesma do subtítulo do Cabecalho

// Chave de cada marcador: muda quando muda o aspeto (estado, prioridade, minha tarefa, selecionado).
// No Android cada marcador é desenhado como uma imagem; com uma chave nova o marcador é criado de
// novo e a imagem fica sempre certa. (Nos grupos: o número e as marcas de urgente e de minha tarefa.)
const chaveMarcador = (oc, selecionado) =>
  [oc.id, oc.estado, oc.prioridade, oc.minha_tarefa ? 'minha' : '', selecionado ? 'sel' : ''].join('-');
const chaveGrupo = (grupo, a) => [grupo.chave, a.contorno.cor, a.anel ? 'minha' : ''].join('-');

const medida = (e, campo) => Math.round(e.nativeEvent.layout[campo]);

export default function EcraMapa() {
  const { utilizador, constantes, modulos } = useSessao();
  const permissoes = utilizador?.permissoes ?? {};
  const mapaLigado = modulos.mapa;
  const verMapa = mapaLigado && Boolean(permissoes.ver_mapa);

  const [dados, setDados] = useState(null); // resposta de GET /api/mapa (null = ainda a carregar)
  const [erro, setErro] = useState(null); // { mensagem, semLigacao, semAcesso }
  const [regiaoInicial, setRegiaoInicial] = useState(null); // calculada só na 1.ª resposta
  const [regiaoVisivel, setRegiaoVisivel] = useState(null); // o que o mapa está a mostrar (para os grupos)
  const [filtro, setFiltro] = useState('todas');
  const [selecionadaId, setSelecionadaId] = useState(null);
  const [aAtualizar, setAAtualizar] = useState(false);
  const [aLocalizar, setALocalizar] = useState(false);
  const [mostrarPosicao, setMostrarPosicao] = useState(false); // ponto azul (depois de autorizar o GPS)
  // Medidas (onLayout), em pontos: a área do mapa, o que está por cima dele (aviso + legenda) e o cartão
  const [area, setArea] = useState({ largura: 0, altura: 0 });
  const [alturaTopo, setAlturaTopo] = useState(0);
  const [alturaCartao, setAlturaCartao] = useState(0);
  const mapaRef = useRef(null);
  const pendenteRef = useRef(null); // ocorrência escolhida à espera de o seu cartão ser medido
  const focadoRef = useRef(false); // true enquanto o separador está à vista

  const carregar = useCallback(async () => {
    if (!verMapa) return;
    try {
      const resposta = await obterMapa();
      setDados(resposta);
      // A vista só se ajusta às ocorrências na 1.ª vez; depois respeita onde a pessoa está a ver
      setRegiaoInicial((atual) => atual ?? regiaoDasOcorrencias(resposta?.ocorrencias ?? []));
      setErro(null);
    } catch (e) {
      // Mantém os marcadores anteriores (se havia) e mostra o erro por cima
      setErro({
        mensagem: eNaoEncontrado(e) ? 'O mapa ainda não está disponível neste servidor.' : e.message,
        semLigacao: e instanceof ErroApi && e.semLigacao,
        semAcesso: e instanceof ErroApi && e.estado === 403,
      });
    }
  }, [verMapa]);

  useFocusEffect(
    useCallback(() => {
      focadoRef.current = true;
      carregar();
      return () => {
        focadoRef.current = false;
      };
    }, [carregar]),
  );

  // Tempo real: uma ocorrência mudou (nova, equipa a caminho, encerrada…) → recarrega
  useRecarregarComTempoReal(
    () => {
      if (focadoRef.current) carregar();
    },
    { recursos: ['ocorrencia'] },
  );

  if (!utilizador) return null; // a sessão terminou: o layout raiz leva para o login
  if (!mapaLigado) return <ExtensaoDesligada extensao="mapa" titulo="Mapa do concelho" />;
  if (!verMapa) {
    // (o separador está escondido nestes casos; isto só aparece se alguém abrir a rota diretamente)
    return (
      <View style={estilos.ecra}>
        <Cabecalho titulo="Mapa do concelho" />
        <EstadoVazio
          icone="lock-closed-outline"
          titulo="Sem acesso ao mapa"
          mensagem="O mapa do concelho é para as unidades que trabalham na rua, as suas chefias e a Proteção Civil."
        />
      </View>
    );
  }

  // Antes da resposta, o âmbito vem das permissões (é a mesma regra do servidor)
  const ambito = dados?.ambito ?? (permissoes.mapa_concelho ? 'concelho' : 'unidade');
  const soTarefas = soAsMinhasTarefas(ambito, utilizador);
  const ocorrencias = dados?.ocorrencias ?? [];
  const visiveis = filtrarMapa(ocorrencias, filtro);
  const selecionada = visiveis.find((oc) => oc.id === selecionadaId) ?? null;
  const temCartao = Boolean(selecionada) || Boolean(dados && visiveis.length === 0);
  // Grupos com a vista atual (a escolhida fica sempre sozinha, desenhada por cima de todas)
  const grupos = agruparMarcadores(
    visiveis.filter((oc) => oc.id !== selecionadaId),
    regiaoVisivel ?? regiaoInicial,
    area.largura,
  );
  const fundoBotoes = posicaoBotoesMapa({
    alturaArea: area.altura,
    ocupadoEmCima: alturaTopo,
    ocupadoEmBaixo: temCartao ? alturaCartao + espaco.md : 0,
  });

  const atualizar = async () => {
    setAAtualizar(true);
    await carregar();
    setAAtualizar(false);
  };

  const fecharCartao = () => {
    pendenteRef.current = null;
    setSelecionadaId(null);
  };

  const mudarFiltro = (valor) => {
    setFiltro(valor);
    fecharCartao();
    // Enquadra as ocorrências do novo filtro (se houver alguma)
    const lista = filtrarMapa(ocorrencias, valor);
    if (lista.length) mapaRef.current?.animateToRegion(regiaoDasOcorrencias(lista), 500);
  };

  // Anda com o mapa (sem mudar o zoom) para o marcador ficar a meio do espaço livre entre a legenda
  // e o cartão, que tem "altura" pontos (+ a margem de baixo)
  const centrarAcimaDoCartao = (oc, altura) => {
    const vista = regiaoVisivel ?? regiaoInicial;
    if (!vista) return;
    const medidas = { alturaArea: area.altura, ocupadoEmCima: alturaTopo, ocupadoEmBaixo: altura + espaco.md };
    mapaRef.current?.animateCamera({ center: centroAcimaDoCartao(oc, vista, medidas) }, { duration: 350 });
  };

  // Toque num marcador: mostra o cartão; o mapa anda depois de o cartão ser medido (medirCartao),
  // porque a altura do cartão muda de ocorrência para ocorrência
  const selecionar = (oc) => {
    if (oc.id === selecionadaId) {
      centrarAcimaDoCartao(oc, alturaCartao); // o mesmo cartão já está aberto (e medido)
      return;
    }
    pendenteRef.current = oc;
    setSelecionadaId(oc.id);
  };

  // onLayout do cartão de baixo (oc = a ocorrência do cartão; null no cartão "sem ocorrências")
  const medirCartao = (e, oc = null) => {
    const altura = medida(e, 'height');
    setAlturaCartao(altura);
    const pendente = pendenteRef.current;
    if (pendente && (!oc || pendente.id === oc.id)) {
      pendenteRef.current = null;
      if (oc) centrarAcimaDoCartao(oc, altura);
    }
  };

  // Toque num grupo: aproxima o mapa até as ocorrências do grupo se separarem
  const aproximarGrupo = (grupo) => {
    fecharCartao();
    mapaRef.current?.animateToRegion(regiaoDoGrupo(grupo), 450);
  };

  const aoTocarNoMapa = (e) => {
    // No iPhone o toque num marcador também chega aqui (action 'marker-press'): não fecha o cartão
    if (e?.nativeEvent?.action === 'marker-press') return;
    fecharCartao();
  };

  const verTudo = () => {
    fecharCartao();
    mapaRef.current?.animateToRegion(regiaoDasOcorrencias(visiveis), 500);
  };

  // «A minha localização»: pede autorização (só enquanto a app está a ser usada) e centra o mapa
  const irParaMinhaPosicao = async () => {
    setALocalizar(true);
    const posicao = await obterPosicaoAtual();
    setALocalizar(false);
    if (!posicao) {
      Alert.alert(
        'Localização indisponível',
        'Não foi possível obter a sua localização. Confirme que a localização (GPS) está ligada e autorizada para esta app nas definições do telemóvel.',
      );
      return;
    }
    setMostrarPosicao(true);
    mapaRef.current?.animateToRegion(regiaoEmTorno(posicao), 600);
  };

  const nota = notaAmbito(ambito, utilizador);
  const cabecalho = (
    <Cabecalho
      titulo="Mapa do concelho"
      direita={
        aAtualizar ? (
          <ActivityIndicator color={cores.textoInverso} style={estilos.aAtualizar} />
        ) : (
          <BotaoCabecalho icone="refresh-outline" rotulo="Atualizar o mapa" onPress={atualizar} />
        )
      }
    >
      <View style={estilos.ambito}>
        <Ionicons
          name={ambito === 'concelho' ? 'shield-outline' : soTarefas ? 'person-outline' : 'people-outline'}
          size={15}
          color={COR_TEXTO_CABECALHO}
        />
        <View style={estilos.flex}>
          <Text style={estilos.ambitoTexto}>{textoAmbito(ambito, permissoes)}</Text>
          {nota ? <Text style={estilos.ambitoNota}>{nota}</Text> : null}
        </View>
      </View>
      {dados ? (
        <Separadores
          rolavel
          escuro
          valor={filtro}
          aoMudar={mudarFiltro}
          opcoes={FILTROS_MAPA.map((f) => ({
            valor: f.valor,
            rotulo: f.rotulo,
            contagem: filtrarMapa(ocorrencias, f.valor).length,
            cor: cores.superficie, // pílula escolhida: branca, como os separadores do cabeçalho
          }))}
        />
      ) : null}
    </Cabecalho>
  );

  if (!dados) {
    return (
      <View style={estilos.ecra}>
        {cabecalho}
        {erro ? <ErroMapa erro={erro} aoTentar={atualizar} /> : <Carregando texto="A carregar o mapa…" />}
      </View>
    );
  }

  const vazio = textosMapaVazio(filtro, { ambito, soTarefas });

  return (
    <View style={estilos.ecra}>
      {cabecalho}
      <View
        style={estilos.areaMapa}
        onLayout={(e) => setArea({ largura: medida(e, 'width'), altura: medida(e, 'height') })}
      >
        <MapView
          ref={mapaRef}
          style={StyleSheet.absoluteFill}
          initialRegion={regiaoInicial ?? regiaoDasOcorrencias(ocorrencias)}
          onRegionChangeComplete={(regiao) => setRegiaoVisivel(regiao)}
          onPress={aoTocarNoMapa}
          showsUserLocation={mostrarPosicao}
          showsMyLocationButton={false}
          toolbarEnabled={false}
          moveOnMarkerPress={false}
          rotateEnabled={false}
          pitchEnabled={false}
        >
          {grupos.map((g) =>
            g.ocorrencias.length === 1 ? (
              <MarcadorOcorrencia
                key={chaveMarcador(g.ocorrencias[0], false)}
                oc={g.ocorrencias[0]}
                constantes={constantes}
                aoPremir={selecionar}
              />
            ) : (
              <MarcadorGrupo key={chaveGrupo(g, aspetoGrupo(g))} grupo={g} aoPremir={aproximarGrupo} />
            ),
          )}
          {selecionada ? (
            <MarcadorOcorrencia
              key={chaveMarcador(selecionada, true)}
              oc={selecionada}
              constantes={constantes}
              selecionado
              aoPremir={selecionar}
            />
          ) : null}
        </MapView>

        {/* ---------------- por cima do mapa: aviso de erro e legenda */}
        <View style={estilos.topoMapa} onLayout={(e) => setAlturaTopo(medida(e, 'height'))}>
          {erro ? (
            <View style={estilos.aviso}>
              <Ionicons name="cloud-offline-outline" size={16} color={cores.perigo} />
              <Text style={estilos.avisoTexto} numberOfLines={2}>
                {`Mapa desatualizado: ${erro.mensagem}`}
              </Text>
            </View>
          ) : null}
          <Legenda
            estados={contarPorEstado(visiveis, constantes)}
            urgentes={visiveis.some(eUrgente)}
            minhas={visiveis.some(eMinhaTarefa)}
            comGrupos={grupos.some((g) => g.ocorrencias.length > 1)}
            // (o servidor conta as sem localização de todas as abertas: só faz sentido no filtro "Todas")
            semLocalizacao={filtro === 'todas' ? (dados.sem_localizacao ?? 0) : 0}
            ambito={ambito}
          />
        </View>

        {/* ---------------- botões do mapa (sobem quando há um cartão em baixo; sem espaço, escondem-se) */}
        {fundoBotoes != null ? (
          <View style={[estilos.controlos, { bottom: fundoBotoes }]}>
            <BotaoMapa icone="locate" rotulo="A minha localização" onPress={irParaMinhaPosicao} carregando={aLocalizar} />
            <BotaoMapa icone="expand-outline" rotulo="Ver todas as ocorrências" onPress={verTudo} />
          </View>
        ) : null}

        {/* ---------------- cartão em baixo: ocorrência escolhida ou "sem ocorrências"
            (a chave nova em cada ocorrência faz o cartão ser medido de novo — medirCartao) */}
        {selecionada ? (
          <View
            key={`oc-${selecionada.id}`}
            style={[estilos.cartaoInferior, { maxHeight: alturaMaximaCartao(area.altura) }]}
            onLayout={(e) => medirCartao(e, selecionada)}
          >
            <CartaoOcorrencia oc={selecionada} constantes={constantes} aoFechar={fecharCartao} />
          </View>
        ) : visiveis.length === 0 ? (
          <View key="vazio" style={estilos.cartaoInferior} onLayout={(e) => medirCartao(e)}>
            <Cartao style={estilos.cartaoFlutuante}>
              <EstadoVazio compacto icone={vazio.icone} cor={vazio.cor} titulo={vazio.titulo} mensagem={vazio.mensagem} />
            </Cartao>
          </View>
        ) : null}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- marcador de uma ocorrência
// Círculo da cor do estado (ver aspetoMarcador em src/lib/mapa.js), centrado na coordenada.
function MarcadorOcorrencia({ oc, constantes, selecionado = false, aoPremir }) {
  const a = aspetoMarcador(oc, { constantes, selecionado });
  return (
    <Marker
      coordinate={{ latitude: Number(oc.latitude), longitude: Number(oc.longitude) }}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={a.zIndex}
      stopPropagation
      onPress={() => aoPremir(oc)}
    >
      <View
        collapsable={false}
        style={[
          estilos.marcador,
          { width: a.tamanho, height: a.tamanho, borderRadius: a.tamanho / 2 },
          a.aureola ? { backgroundColor: tingir(a.cor, 0.3) } : null,
        ]}
      >
        <View
          style={
            a.anel
              ? [estilos.marcadorAnel, { borderColor: a.anel.cor, borderWidth: a.anel.largura, padding: a.anel.folga }]
              : null
          }
        >
          <View
            style={{
              width: a.diametro,
              height: a.diametro,
              borderRadius: a.diametro / 2,
              backgroundColor: a.cor,
              borderColor: a.contorno.cor,
              borderWidth: a.contorno.largura,
            }}
          />
        </View>
      </View>
    </Marker>
  );
}

// ---------------------------------------------------------------- grupo de ocorrências
// Círculo azul-escuro com o número de ocorrências juntas (ver aspetoGrupo em src/lib/mapa.js),
// no lugar da mais importante; tocar nele aproxima o mapa.
function MarcadorGrupo({ grupo, aoPremir }) {
  const a = aspetoGrupo(grupo);
  return (
    <Marker
      coordinate={{ latitude: grupo.latitude, longitude: grupo.longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={a.zIndex}
      stopPropagation
      onPress={() => aoPremir(grupo)}
    >
      <View collapsable={false} style={[estilos.marcador, { width: a.tamanho, height: a.tamanho }]}>
        <View
          style={
            a.anel
              ? [estilos.marcadorAnel, { borderColor: a.anel.cor, borderWidth: a.anel.largura, padding: a.anel.folga }]
              : null
          }
        >
          <View
            style={[
              estilos.grupo,
              {
                width: a.diametro,
                height: a.diametro,
                borderRadius: a.diametro / 2,
                backgroundColor: a.cor,
                borderColor: a.contorno.cor,
                borderWidth: a.contorno.largura,
              },
            ]}
          >
            <Text style={[estilos.grupoTexto, { color: a.corTexto }]}>{a.texto}</Text>
          </View>
        </View>
      </View>
    </Marker>
  );
}

// ---------------------------------------------------------------- legenda (por cima do mapa)
function Legenda({ estados, urgentes, minhas, comGrupos, semLocalizacao, ambito }) {
  if (estados.length === 0 && !semLocalizacao) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={estilos.legendaRolo}
      contentContainerStyle={estilos.legenda}
    >
      {estados.map((e) => (
        <View key={e.chave} style={estilos.legendaItem}>
          <View style={[estilos.legendaPonto, { backgroundColor: e.cor }]} />
          <Text style={estilos.legendaTexto}>{`${e.rotulo} (${e.n})`}</Text>
        </View>
      ))}
      {urgentes ? (
        <View style={estilos.legendaItem}>
          <View style={estilos.legendaUrgente} />
          <Text style={estilos.legendaTexto}>Urgente</Text>
        </View>
      ) : null}
      {minhas ? (
        <View style={estilos.legendaItem}>
          <View style={estilos.legendaAnel} />
          <Text style={estilos.legendaTexto}>A minha tarefa</Text>
        </View>
      ) : null}
      {comGrupos ? (
        <View style={estilos.legendaItem}>
          <View style={estilos.legendaGrupo}>
            <Text style={estilos.legendaGrupoTexto}>3</Text>
          </View>
          <Text style={estilos.legendaTexto}>Grupo (toque para aproximar)</Text>
        </View>
      ) : null}
      {semLocalizacao ? (
        <Pressable
          onPress={() => Alert.alert('Sem localização', textoSemLocalizacao(semLocalizacao, ambito))}
          accessibilityRole="button"
          accessibilityLabel={`${semLocalizacao} sem localização. Saber mais`}
          style={({ pressed }) => [estilos.legendaItem, pressed && estilos.premido]}
        >
          <Ionicons name="help-circle-outline" size={15} color={cores.textoSuave} />
          <Text style={[estilos.legendaTexto, estilos.legendaSuave]}>{`${semLocalizacao} sem localização`}</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

// ---------------------------------------------------------------- botão redondo sobre o mapa
function BotaoMapa({ icone, rotulo: rotuloBotao, onPress, carregando = false }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={carregando}
      accessibilityRole="button"
      accessibilityLabel={rotuloBotao}
      accessibilityState={{ busy: carregando }}
      hitSlop={4}
      style={({ pressed }) => [estilos.botaoMapa, pressed && estilos.botaoMapaPremido]}
    >
      {carregando ? <ActivityIndicator color={cores.primaria} /> : <Ionicons name={icone} size={22} color={cores.primaria} />}
    </Pressable>
  );
}

// ---------------------------------------------------------------- cartão da ocorrência escolhida
// 1.ª linha (número, estado, prioridade e Fechar) e botões sempre à vista; o meio faz scroll quando o
// cartão chega à altura máxima (telemóveis pequenos ou letra grande).
function CartaoOcorrencia({ oc, constantes, aoFechar }) {
  const rolarRef = useRef(null);
  const corPrioridade = cor(constantes, 'prioridades', oc.prioridade, cores.primaria);
  const local = [oc.morada || 'Morada não indicada', nomeCurtoFreguesia(oc.freguesia)].filter(Boolean).join(' · ');
  const minha = oc.minha_tarefa;
  return (
    <Cartao faixaCor={corPrioridade} style={estilos.cartaoFlutuante}>
      <View style={estilos.cartaoTopo}>
        {/* o número e os chips podem passar a 2 linhas; o Fechar fica sempre no canto de cima */}
        <View style={estilos.cartaoIdentificacao}>
          <Text style={estilos.numero}>{oc.numero}</Text>
          <Chip
            pequeno
            ponto
            texto={rotulo(constantes, 'estados_ocorrencia', oc.estado)}
            cor={cor(constantes, 'estados_ocorrencia', oc.estado)}
            style={estilos.chipNaLinha}
          />
          {eUrgenteOuAlta(oc) ? (
            <Chip
              pequeno
              texto={rotulo(constantes, 'prioridades', oc.prioridade)}
              cor={corPrioridade}
              style={estilos.chipNaLinha}
            />
          ) : null}
        </View>
        <BotaoIcone icone="close" rotulo="Fechar" cor={cores.textoSuave} onPress={aoFechar} />
      </View>
      <ScrollView
        ref={rolarRef}
        style={estilos.cartaoMeio}
        persistentScrollbar
        // Quando o meio não cabe, as barras de scroll aparecem um instante (sinal de que há mais)
        onLayout={() => rolarRef.current?.flashScrollIndicators()}
      >
        {minha ? (
          <Chip
            pequeno
            icone="person"
            texto={`A minha tarefa · ${rotulo(constantes, 'estados_equipa', minha.estado)}`}
            cor={cores.primariaEscura}
          />
        ) : null}
        <Text style={estilos.assunto} numberOfLines={2}>
          {oc.assunto}
        </Text>
        <View style={estilos.metas}>
          <Meta icone="location-outline" texto={local} />
          <Meta icone="business-outline" texto={`${oc.unidade_atual_sigla} — ${oc.unidade_atual_nome}`} />
          <Meta icone="people-outline" texto={resumoEquipa(oc.equipa)} />
          {oc.data_agendada ? <Meta icone="calendar-outline" texto={`Agendada para ${dataHora(oc.data_agendada)}`} /> : null}
          <Meta icone="time-outline" texto={`Atualizada ${tempoNaFrase(oc.atualizada_em ?? oc.criada_em)}`} />
        </View>
      </ScrollView>
      <View style={estilos.cartaoAcoes}>
        <BotaoComoChegar ocorrencia={oc} style={estilos.botaoAcao} />
        {oc.pode_abrir ? (
          <Botao
            titulo="Abrir"
            icone="open-outline"
            variante="secundario"
            onPress={() => router.push(`/tarefa/${oc.id}`)}
            style={estilos.botaoAcao}
          />
        ) : (
          <View style={[estilos.botaoAcao, estilos.tratada]}>
            <Ionicons name="lock-closed-outline" size={16} color={cores.textoSuave} />
            <Text style={estilos.tratadaTexto}>Tratada por {oc.unidade_atual_sigla}</Text>
          </View>
        )}
      </View>
    </Cartao>
  );
}

// Linha pequena com ícone (dados da ocorrência no cartão)
function Meta({ icone, texto }) {
  return (
    <View style={estilos.meta}>
      <Ionicons name={icone} size={15} color={cores.textoSuave} />
      <Text style={estilos.metaTexto} numberOfLines={2}>
        {texto}
      </Text>
    </View>
  );
}

// Primeiro carregamento falhou (sem dados para mostrar)
function ErroMapa({ erro, aoTentar }) {
  if (erro.semAcesso) {
    return <EstadoVazio icone="lock-closed-outline" cor={cores.aviso} titulo="Sem acesso ao mapa" mensagem={erro.mensagem} />;
  }
  return (
    <EstadoVazio
      icone={erro.semLigacao ? 'cloud-offline-outline' : 'alert-circle-outline'}
      cor={cores.perigo}
      titulo={erro.semLigacao ? 'Sem ligação ao servidor' : 'Não foi possível carregar o mapa'}
      mensagem={erro.mensagem}
      acao={{ titulo: 'Tentar novamente', icone: 'refresh-outline', onPress: aoTentar }}
    />
  );
}

const estilos = StyleSheet.create({
  ecra: { flex: 1, backgroundColor: cores.fundo },
  flex: { flex: 1 },
  premido: { opacity: 0.8 },
  // cabeçalho
  ambito: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginBottom: espaco.md },
  ambitoTexto: { color: COR_TEXTO_CABECALHO, fontSize: 13, lineHeight: 18 },
  ambitoNota: { color: COR_TEXTO_CABECALHO, fontSize: 12.5, lineHeight: 17, opacity: 0.85 },
  aAtualizar: { width: 44, height: 44 },
  // mapa e elementos por cima
  areaMapa: { flex: 1 },
  topoMapa: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: espaco.sm,
    gap: espaco.sm,
    pointerEvents: 'box-none',
  },
  aviso: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    marginHorizontal: espaco.md,
    padding: espaco.sm + 2,
    borderRadius: raio.sm,
    backgroundColor: cores.superficie,
    borderLeftWidth: 4,
    borderLeftColor: cores.perigo,
    ...sombra(1),
  },
  avisoTexto: { flex: 1, fontSize: 13, color: cores.perigo, fontWeight: peso.medio },
  legendaRolo: { flexGrow: 0 },
  legenda: { gap: 6, paddingHorizontal: espaco.md, paddingBottom: 4 },
  legendaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 30,
    paddingHorizontal: 10,
    borderRadius: raio.pilula,
    backgroundColor: cores.superficie,
    ...sombra(1),
  },
  legendaPonto: { width: 10, height: 10, borderRadius: 5 },
  legendaUrgente: { width: 12, height: 12, borderRadius: 6, borderWidth: 2.5, borderColor: cores.perigo },
  legendaAnel: { width: 12, height: 12, borderRadius: 6, borderWidth: 3, borderColor: cores.primariaEscura },
  legendaGrupo: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: cores.primariaEscura,
  },
  legendaGrupoTexto: { fontSize: 10, fontWeight: peso.forte, color: cores.textoInverso },
  legendaTexto: { fontSize: 12.5, fontWeight: peso.medio, color: cores.texto },
  legendaSuave: { color: cores.textoSuave },
  controlos: { position: 'absolute', right: espaco.md, gap: espaco.sm },
  botaoMapa: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: cores.superficie,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: cores.borda,
    ...sombra(2),
  },
  botaoMapaPremido: { backgroundColor: cores.primariaClara },
  marcador: { alignItems: 'center', justifyContent: 'center' },
  marcadorAnel: { borderRadius: raio.pilula, backgroundColor: cores.superficie },
  grupo: { alignItems: 'center', justifyContent: 'center' },
  grupoTexto: { fontSize: 13, fontWeight: peso.forte },
  // cartão em baixo (o invólucro recebe o maxHeight; o cartão encolhe com ele e o meio faz scroll)
  cartaoInferior: { position: 'absolute', left: espaco.md, right: espaco.md, bottom: espaco.md },
  cartaoFlutuante: { ...sombra(2), flexShrink: 1 },
  cartaoTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  cartaoIdentificacao: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: espaco.sm },
  chipNaLinha: { alignSelf: 'center' }, // o Chip traz alignSelf 'flex-start' (ficava encostado ao topo da linha)
  cartaoMeio: { flexGrow: 0 },
  numero: { fontSize: 13, fontWeight: peso.forte, color: cores.primaria, letterSpacing: 0.3 },
  assunto: { fontSize: fonte.media - 1, fontWeight: peso.forte, color: cores.texto, marginTop: espaco.xs },
  metas: { marginTop: espaco.sm, gap: 4 },
  meta: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm },
  metaTexto: { flex: 1, fontSize: 13.5, color: cores.textoSuave },
  cartaoAcoes: { flexDirection: 'row', gap: espaco.sm, marginTop: espaco.md },
  botaoAcao: { flex: 1 },
  tratada: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: espaco.sm,
    borderRadius: raio.md,
    backgroundColor: tingir(cores.textoSuave, 0.08),
  },
  tratadaTexto: { fontSize: 14, fontWeight: peso.medio, color: cores.textoSuave, flexShrink: 1 },
});
