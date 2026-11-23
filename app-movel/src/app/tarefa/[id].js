// Detalhe de uma tarefa/ocorrência (/tarefa/42) — o ecrã principal de quem está no terreno.
//
// Mostra (GET /api/ocorrencias/:id — ao abrir, o servidor regista que vi a tarefa):
//   cabeçalho (número, estado, prioridade), assunto e descrição, INSTRUÇÕES DA CHEFIA em destaque,
//   «Percurso da ocorrência» (Registada → Encaminhada → Equipa enviada → Em curso → Resolvida →
//   Encerrada, com as datas do histórico — componente PercursoOcorrencia, regras em src/lib/percurso.js),
//   morada com "Abrir no mapa", «Como chegar» (direções no Google Maps ou, no iPhone, à escolha nos
//   Mapas da Apple — só quando a ocorrência tem coordenadas) e "Telefonar ao munícipe", equipa com o
//   estado de cada pessoa, fotografias (toque → ecrã inteiro) e as últimas entradas da linha do tempo.
//
// Zona de ações fixa em baixo, conforme o MEU estado na equipa e as acoes_permitidas do servidor
// (a app só mostra os botões que o servidor permite; o servidor volta a verificar tudo):
//   Por iniciar → "Estou a caminho" · A caminho → "Cheguei ao local" · No local → "Concluir trabalho"
//   e por baixo: "Informar estado", "Nota", "Fotografia".
//   "Cheguei ao local" junta à mensagem as coordenadas GPS do telemóvel, se a pessoa autorizar
//   (ex.: "Chegada ao local (GPS: 38.70681, -8.97394)") — ver src/lib/localizacao.js.
// Extensões desligadas no servidor (useSessao().modulos):
//   E2 Fotografias e GPS → sem «Fotografia»/«Adicionar» e o «Cheguei ao local» NÃO lê o GPS
//                          (o servidor ignoraria as coordenadas); o servidor já não manda 'anexo'
//   E3 Mapa do concelho  → sem «Como chegar» («Abrir no mapa» fica: é só a pesquisa da morada)
// Os telefones da simulação são fictícios: "Telefonar" mostra um aviso (src/lib/telefone.js).
// Chefias: cartão "Chefia" com Enviar equipa, Encaminhar, Marcar como resolvida, Encerrar (e Devolver,
// Arquivar, Reabrir quando possível).
//
// Cada ação devolve o detalhe atualizado (setDetalhe). Em tempo real, quando alguém altera ESTA
// ocorrência (ex.: o colega chegou ao local), o ecrã volta a pedir os dados sozinho.
import { useCallback, useEffect, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Botao from '../../componentes/Botao';
import BotaoComoChegar from '../../componentes/BotaoComoChegar';
import BotaoIcone, { BotaoCompacto } from '../../componentes/BotaoIcone';
import Cabecalho from '../../componentes/Cabecalho';
import Carregando from '../../componentes/Carregando';
import Cartao from '../../componentes/Cartao';
import Chip from '../../componentes/Chip';
import EstadoVazio from '../../componentes/EstadoVazio';
import LinhaPessoa from '../../componentes/LinhaPessoa';
import LinhaTempo from '../../componentes/LinhaTempo';
import { useModalAcao } from '../../componentes/ModalAcao';
import PercursoOcorrencia from '../../componentes/PercursoOcorrencia';
import VisualizadorImagem from '../../componentes/VisualizadorImagem';
import { ErroApi, urlAbsoluta } from '../../lib/api';
import { cor, listar, nomeCurtoFreguesia, rotulo } from '../../lib/constantes';
import { dataCurta, dataHora, opcoesPrevisao, tempoNaFrase, textoGps } from '../../lib/formatacao';
import { prepararFotografia } from '../../lib/fotografias';
import { obterPosicaoAtual } from '../../lib/localizacao';
import { temCoordenadas } from '../../lib/mapa';
import { vibrar } from '../../lib/notificacoes';
import { useSessao } from '../../lib/sessao';
import {
  adicionarNota,
  arquivar,
  devolver,
  encaminhar,
  encerrar,
  enviarFotografia,
  informarEstado,
  listarUnidades,
  marcarResolvida,
  obterOcorrencia,
  opcoesUnidades,
  proximoPasso,
  reabrir,
  registarProgresso,
  removerMembro,
  urlMapa,
} from '../../lib/tarefas';
import { telefonar, temTelefone } from '../../lib/telefone';
import { useEventoTempoReal } from '../../lib/tempo-real';
import { cores, espaco, fonte, peso, raio, texto, tingir } from '../../tema';

const LIMITE_HISTORICO = 5; // entradas da linha do tempo mostradas antes de "Ver tudo"
const ESTADOS_FINAIS = ['resolvida', 'encerrada', 'arquivada']; // o resultado da vistoria já é o final

export default function EcraTarefa() {
  const { id } = useLocalSearchParams();
  const margens = useSafeAreaInsets();
  const { utilizador, constantes, modulos } = useSessao();
  const [modal, perguntar] = useModalAcao();

  const [detalhe, setDetalhe] = useState(null);
  const [erro, setErro] = useState(null); // { mensagem, estado }
  const [aAtualizar, setAAtualizar] = useState(false);
  const [emCurso, setEmCurso] = useState(null); // ação a decorrer (mostra o indicador no botão certo)
  const [aEnviarFoto, setAEnviarFoto] = useState(false);
  const [fotoAberta, setFotoAberta] = useState(null); // índice da fotografia em ecrã inteiro
  const [historicoCompleto, setHistoricoCompleto] = useState(false);
  const [unidadesCache, setUnidadesCache] = useState(null); // GET /api/unidades (pedido no 1.º "Encaminhar")
  const temporizadorRef = useRef(null);

  const carregar = useCallback(async () => {
    try {
      setDetalhe(await obterOcorrencia(id));
      setErro(null);
    } catch (e) {
      setErro({ mensagem: e.message, estado: e instanceof ErroApi ? e.estado : 0 });
    }
  }, [id]);

  // Ao abrir o ecrã e ao voltar a ele (ex.: depois de "Enviar equipa")
  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  // Tempo real: só interessa ESTA ocorrência (ou a app ter voltado ao primeiro plano)
  useEventoTempoReal(['atualizacao', 'retomar'], (mensagem, tipo) => {
    if (tipo === 'atualizacao' && !(mensagem?.recurso === 'ocorrencia' && String(mensagem.id) === String(id))) return;
    clearTimeout(temporizadorRef.current);
    temporizadorRef.current = setTimeout(carregar, 400);
  });
  useEffect(() => {
    const temporizador = temporizadorRef;
    return () => clearTimeout(temporizador.current);
  }, []);

  const puxarParaAtualizar = async () => {
    setAAtualizar(true);
    await carregar();
    setAAtualizar(false);
  };

  // Executa uma ação sem janela (ex.: "Estou a caminho"): indicador no botão, vibração e erro num alerta
  const executar = async (nome, pedido) => {
    setEmCurso(nome);
    try {
      const novo = await pedido();
      setDetalhe(novo);
      vibrar('sucesso');
      return novo;
    } catch (e) {
      vibrar('erro');
      Alert.alert('Não foi possível concluir a ação', e.message);
      return null;
    } finally {
      setEmCurso(null);
    }
  };

  // Abre uma janela (ModalAcao); se o servidor recusar, o erro aparece dentro da janela
  const perguntarEExecutar = async (config, pedido) => {
    let novo = null;
    const valores = await perguntar({
      ...config,
      aoConfirmar: async (v) => {
        novo = await pedido(v);
        setDetalhe(novo);
      },
    });
    if (valores) vibrar('sucesso');
    return valores ? novo : null;
  };

  if (!detalhe) {
    return (
      <View style={estilos.ecra}>
        <Cabecalho titulo="Ocorrência" voltar />
        {erro ? (
          <ErroCarregamento erro={erro} aoTentar={puxarParaAtualizar} />
        ) : (
          <Carregando texto="A abrir a ocorrência…" />
        )}
      </View>
    );
  }

  const acoes = detalhe.acoes_permitidas ?? [];
  const pode = (acao) => acoes.includes(acao);
  // Extensão E2: sem ela o servidor já não manda 'anexo'; confirmamos também pelas constantes
  const podeFotografar = pode('anexo') && modulos.fotografias;
  const passo = proximoPasso(detalhe);
  const minha = detalhe.minha_participacao;
  const vistoria = detalhe.tipo === 'vistoria';
  const equipaAtiva = (detalhe.equipa ?? []).filter((e) => e.ativo);
  const linkMapa = urlMapa(detalhe);
  const municipeTemTelefone = temTelefone(detalhe.municipe_contacto);

  // ------------------------------------------------------------- ações no terreno
  // "Cheguei ao local": tenta juntar as coordenadas GPS (até ~10 s; sem autorização/GPS segue sem elas).
  // Com a extensão das fotografias e GPS (E2) desligada nem lê o GPS (nem pede autorização).
  const registarChegada = async () => {
    if (!modulos.fotografias) return registarProgresso(id, 'no_local');
    const posicao = await obterPosicaoAtual();
    if (!posicao) return registarProgresso(id, 'no_local');
    const precisao = posicao.precisao != null ? `, precisão ± ${posicao.precisao} m` : '';
    return registarProgresso(id, 'no_local', { mensagem: `Chegada ao local ${textoGps(posicao)}${precisao}.` });
  };

  const avancar = async () => {
    if (!passo) return;
    if (passo.estado === 'concluido') return concluirTrabalho();
    const pedido = passo.estado === 'no_local' ? registarChegada : () => registarProgresso(id, passo.estado);
    const novo = await executar(passo.estado, pedido);
    if (novo && passo.estado === 'a_caminho' && linkMapa) {
      Alert.alert('A caminho', 'A chefia foi avisada. Pretende abrir a morada no mapa?', [
        { text: 'Agora não', style: 'cancel' },
        { text: 'Abrir no mapa', onPress: () => abrirMapa(linkMapa) },
      ]);
    }
  };

  const concluirTrabalho = async () => {
    const novo = await perguntarEExecutar(
      {
        titulo: vistoria ? 'Concluir vistoria' : 'Concluir trabalho',
        mensagem: 'O relatório fica na linha do tempo e a chefia é avisada.',
        textoConfirmar: 'Concluir',
        varianteConfirmar: 'sucesso',
        campos: [
          ...(vistoria
            ? [
                {
                  tipo: 'escolha',
                  nome: 'resultado_vistoria',
                  rotulo: 'Resultado da vistoria',
                  obrigatorio: true,
                  opcoes: listar(constantes, 'resultados_vistoria').map((r) => ({
                    valor: r.chave,
                    rotulo: r.rotulo,
                    cor: r.cor,
                  })),
                },
              ]
            : []),
          {
            tipo: 'texto',
            nome: 'mensagem',
            rotulo: vistoria ? 'Relatório da vistoria' : 'Relatório do trabalho',
            multilinha: true,
            obrigatorio: vistoria,
            placeholder: vistoria
              ? 'Ex.: Fissuras estabilizadas; recomenda-se escoramento da fachada.'
              : 'Ex.: Coletor substituído (2 m) e passeio reposto.',
          },
        ],
      },
      (v) => registarProgresso(id, 'concluido', v),
    );
    if (!novo) return;
    if (novo.estado === 'resolvida') {
      Alert.alert('Trabalho concluído', 'Toda a equipa concluiu: a ocorrência ficou resolvida e a chefia vai encerrá-la.');
    } else {
      Alert.alert('A sua parte está concluída', 'A chefia foi avisada. Os restantes elementos ainda estão a trabalhar.');
    }
  };

  const pedirInformarEstado = () =>
    perguntarEExecutar(
      {
        titulo: 'Informar estado',
        mensagem: 'Use quando o trabalho vai demorar (ex.: falta material) ou para dar um ponto de situação.',
        textoConfirmar: 'Enviar',
        campos: [
          {
            tipo: 'escolha',
            nome: 'estado',
            rotulo: 'Situação',
            obrigatorio: true,
            valorInicial: detalhe.estado === 'em_espera' ? 'em_espera' : 'em_curso',
            opcoes: ['em_curso', 'em_espera'].map((e) => ({
              valor: e,
              rotulo: rotulo(constantes, 'estados_ocorrencia', e),
              cor: cor(constantes, 'estados_ocorrencia', e),
            })),
          },
          {
            tipo: 'escolha',
            nome: 'previsao_conclusao',
            rotulo: 'Previsão de conclusão',
            opcoes: opcoesPrevisao().map((o) => ({ valor: o.valor, rotulo: `${o.rotulo} (${dataCurta(o.valor)})` })),
          },
          {
            tipo: 'texto',
            nome: 'mensagem',
            rotulo: 'Mensagem',
            multilinha: true,
            obrigatorio: true,
            placeholder: 'Ex.: Aguarda peça do fornecedor; reparação prevista para amanhã.',
          },
        ],
      },
      (v) => informarEstado(id, v),
    );

  const pedirNota = () =>
    perguntarEExecutar(
      {
        titulo: 'Nova nota',
        mensagem: 'A nota fica na linha do tempo; a chefia e a equipa são avisadas.',
        textoConfirmar: 'Guardar nota',
        campos: [{ tipo: 'texto', nome: 'mensagem', rotulo: 'Nota', multilinha: true, obrigatorio: true }],
      },
      (v) => adicionarNota(id, v.mensagem),
    );

  // Fotografia: câmara (pede autorização) ou galeria. Sem câmara (ex.: emulador) usa a galeria.
  const pedirFotografia = () => {
    Alert.alert('Adicionar fotografia', 'A fotografia fica anexada à ocorrência e a chefia é avisada.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Galeria', onPress: () => escolherFotografia('galeria') },
      { text: 'Câmara', onPress: () => escolherFotografia('camara') },
    ]);
  };

  const escolherFotografia = async (origem) => {
    // quality 0.5 = ficheiro bem mais pequeno (envio rápido no Wi-Fi); base64 = texto para o JSON.
    // Antes de enviar, prepararFotografia() confirma que não passa dos 8 MB (e reduz se for preciso).
    const opcoes = { mediaTypes: ['images'], quality: 0.5, base64: true, exif: false };
    let resultado;
    try {
      if (origem === 'camara') {
        const permissao = await ImagePicker.requestCameraPermissionsAsync();
        if (!permissao.granted) {
          Alert.alert(
            'Sem acesso à câmara',
            permissao.canAskAgain
              ? 'Sem autorização não é possível tirar fotografias. Pode escolher uma da galeria.'
              : 'A câmara está bloqueada para esta app. Autorize-a nas definições do telemóvel ou escolha uma fotografia da galeria.',
            [
              { text: 'Cancelar', style: 'cancel' },
              ...(permissao.canAskAgain ? [] : [{ text: 'Definições', onPress: () => Linking.openSettings() }]),
              { text: 'Galeria', onPress: () => escolherFotografia('galeria') },
            ],
          );
          return;
        }
        try {
          resultado = await ImagePicker.launchCameraAsync(opcoes);
        } catch {
          // Telemóvel/emulador sem câmara disponível → escolhe da galeria
          resultado = await ImagePicker.launchImageLibraryAsync(opcoes);
        }
      } else {
        resultado = await ImagePicker.launchImageLibraryAsync(opcoes);
      }
    } catch (e) {
      Alert.alert('Não foi possível abrir as fotografias', e.message);
      return;
    }
    const foto = resultado?.canceled ? null : resultado?.assets?.[0];
    if (!foto) return; // cancelou
    if (!foto.base64) {
      Alert.alert('Fotografia inválida', 'Não foi possível ler a fotografia escolhida. Tente outra.');
      return;
    }
    setAEnviarFoto(true);
    try {
      // Máximo 8 MB (limite do servidor): se passar, a app reduz a fotografia antes de a enviar
      let pronta;
      try {
        pronta = await prepararFotografia(foto);
      } catch {
        pronta = null;
      }
      if (!pronta) {
        vibrar('erro');
        Alert.alert(
          'Fotografia demasiado grande',
          'A fotografia tem mais de 8 MB e não foi possível reduzi-la. Tire outra fotografia ou escolha uma imagem mais pequena.',
        );
        return;
      }
      setDetalhe(await enviarFotografia(id, { base64: pronta.base64, mimeType: pronta.mimeType }));
      vibrar('sucesso');
    } catch (e) {
      vibrar('erro');
      Alert.alert('A fotografia não foi enviada', e.message);
    } finally {
      setAEnviarFoto(false);
    }
  };

  // ------------------------------------------------------------- ações da chefia
  const pedirEncaminhar = async () => {
    let unidades = unidadesCache;
    if (!unidades) {
      setEmCurso('encaminhar');
      try {
        unidades = (await listarUnidades())?.unidades ?? [];
        setUnidadesCache(unidades);
      } catch (e) {
        Alert.alert('Não foi possível carregar as unidades', e.message);
        return;
      } finally {
        setEmCurso(null);
      }
    }
    await perguntarEExecutar(
      {
        titulo: 'Encaminhar ocorrência',
        mensagem: 'Escolha a unidade responsável. A chefia dessa unidade é notificada.',
        textoConfirmar: 'Encaminhar',
        campos: [
          {
            tipo: 'lista',
            nome: 'unidade_id',
            rotulo: 'Unidade de destino',
            obrigatorio: true,
            opcoes: opcoesUnidades(unidades, { excluir: [detalhe.unidade_atual_id] }),
          },
          {
            tipo: 'texto',
            nome: 'mensagem',
            rotulo: 'Mensagem para a chefia de destino',
            multilinha: true,
            placeholder: 'Ex.: Reparação do SMAS concluída; falta repor o pavimento.',
          },
        ],
      },
      (v) => encaminhar(id, v.unidade_id, v.mensagem),
    );
  };

  const pedirResolvida = () =>
    perguntarEExecutar(
      {
        titulo: 'Marcar como resolvida',
        mensagem: 'O trabalho fica dado como feito. Depois pode encerrar a ocorrência.',
        textoConfirmar: 'Confirmar',
        varianteConfirmar: 'sucesso',
        campos: [{ tipo: 'texto', nome: 'mensagem', rotulo: 'Observações', multilinha: true }],
      },
      (v) => marcarResolvida(id, v.mensagem),
    );

  const pedirEncerrar = () => {
    const queixa = detalhe.tipo === 'queixa';
    const aindaATrabalhar = equipaAtiva.some((e) => e.estado !== 'concluido');
    return perguntarEExecutar(
      {
        titulo: 'Encerrar ocorrência',
        mensagem: aindaATrabalhar
          ? 'Atenção: há elementos da equipa que ainda não concluíram o trabalho. A ocorrência fica encerrada e a unidade de origem e a equipa são avisadas.'
          : 'A ocorrência fica encerrada. A unidade de origem e a equipa são avisadas.',
        textoConfirmar: 'Encerrar',
        campos: [
          // A resposta ao munícipe só existe nas queixas de munícipes (e aí é obrigatória)
          ...(queixa
            ? [
                {
                  tipo: 'texto',
                  nome: 'resposta_municipe',
                  rotulo: 'Resposta ao munícipe',
                  multilinha: true,
                  obrigatorio: true,
                  placeholder: 'Ex.: A rotura foi reparada e o pavimento reposto. Agradecemos o seu contacto.',
                },
              ]
            : []),
          { tipo: 'texto', nome: 'mensagem', rotulo: 'Nota interna', multilinha: true },
        ],
      },
      (v) => encerrar(id, v),
    );
  };

  const pedirMotivo = (titulo, mensagem, textoConfirmar, pedido, varianteConfirmar) =>
    perguntarEExecutar(
      {
        titulo,
        mensagem,
        textoConfirmar,
        varianteConfirmar,
        campos: [{ tipo: 'texto', nome: 'motivo', rotulo: 'Motivo', multilinha: true, obrigatorio: true }],
      },
      (v) => pedido(id, v.motivo),
    );

  const confirmarRemover = (membro) => {
    Alert.alert('Retirar da equipa', `Retirar ${membro.nome} desta ocorrência? A pessoa deixa de ver a tarefa.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Retirar',
        style: 'destructive',
        onPress: () => executar(`remover_${membro.funcionario_id}`, () => removerMembro(id, membro.funcionario_id)),
      },
    ]);
  };

  // ------------------------------------------------------------- botão principal (zona fixa em baixo)
  let principal = null;
  if (passo) {
    principal = { ...passo, onPress: avancar, chave: passo.estado };
  } else if (pode('enviar_equipa') && equipaAtiva.length === 0) {
    principal = {
      titulo: 'Enviar equipa',
      icone: 'people',
      variante: 'primario',
      chave: 'enviar_equipa',
      onPress: () => router.push(`/ocorrencia/${id}/equipa`),
    };
  } else if (pode('encerrar') && detalhe.estado === 'resolvida') {
    principal = { titulo: 'Encerrar ocorrência', icone: 'lock-closed', variante: 'sucesso', chave: 'encerrar', onPress: pedirEncerrar };
  }

  // Ações da chefia que não estão já no botão principal
  const acoesChefia = [
    pode('enviar_equipa') &&
      principal?.chave !== 'enviar_equipa' && {
        chave: 'enviar_equipa',
        titulo: equipaAtiva.length ? 'Adicionar pessoas à equipa' : 'Enviar equipa',
        icone: 'people-outline',
        onPress: () => router.push(`/ocorrencia/${id}/equipa`),
      },
    pode('encaminhar') && { chave: 'encaminhar', titulo: 'Encaminhar', icone: 'send-outline', onPress: pedirEncaminhar },
    pode('marcar_resolvida') && {
      chave: 'marcar_resolvida',
      titulo: 'Marcar como resolvida',
      icone: 'checkmark-circle-outline',
      onPress: pedirResolvida,
    },
    pode('encerrar') &&
      principal?.chave !== 'encerrar' && { chave: 'encerrar', titulo: 'Encerrar', icone: 'lock-closed-outline', onPress: pedirEncerrar },
    pode('reabrir') && {
      chave: 'reabrir',
      titulo: 'Reabrir',
      icone: 'refresh-outline',
      onPress: () => pedirMotivo('Reabrir ocorrência', 'A ocorrência volta à unidade atual.', 'Reabrir', reabrir),
    },
    pode('devolver') && {
      chave: 'devolver',
      titulo: 'Devolver à triagem',
      icone: 'arrow-undo-outline',
      variante: 'fantasma',
      onPress: () =>
        pedirMotivo('Devolver à triagem', 'Não é da competência desta unidade? Explique porquê.', 'Devolver', devolver),
    },
    pode('arquivar') && {
      chave: 'arquivar',
      titulo: 'Arquivar',
      icone: 'archive-outline',
      variante: 'fantasma',
      onPress: () =>
        pedirMotivo(
          'Arquivar ocorrência',
          'A ocorrência fica fechada sem seguimento e sai das listas de trabalho (pode ser reaberta mais tarde). Use, por exemplo, quando é duplicada ou fora da competência municipal.',
          'Arquivar',
          arquivar,
          'perigo',
        ),
    },
  ].filter(Boolean);

  const barra = [
    pode('informar_estado') && { chave: 'estado', icone: 'time-outline', rotulo: 'Informar estado', onPress: pedirInformarEstado },
    pode('nota') && { chave: 'nota', icone: 'chatbubble-outline', rotulo: 'Nota', onPress: pedirNota },
    podeFotografar && {
      chave: 'foto',
      icone: 'camera-outline',
      rotulo: aEnviarFoto ? 'A enviar…' : 'Fotografia',
      onPress: pedirFotografia,
      carregando: aEnviarFoto,
    },
  ].filter(Boolean);

  // Instruções: as minhas (se estou na equipa) ou as da equipa ativa (ex.: chefe a consultar)
  const minhaLinha = (detalhe.equipa ?? []).find((e) => e.funcionario_id === utilizador?.id && e.ativo);
  const instrucoes = minhaLinha
    ? [minhaLinha.instrucoes].filter(Boolean)
    : [...new Set(equipaAtiva.map((e) => e.instrucoes).filter(Boolean))];

  const corPrioridade = cor(constantes, 'prioridades', detalhe.prioridade, cores.primaria);
  const historico = detalhe.historico ?? [];
  const anexos = detalhe.anexos ?? [];

  return (
    <View style={estilos.ecra}>
      <Cabecalho
        titulo={detalhe.numero}
        subtitulo={detalhe.categoria_nome ?? rotulo(constantes, 'tipos_ocorrencia', detalhe.tipo)}
        voltar
      />

      <ScrollView
        contentContainerStyle={estilos.conteudo}
        refreshControl={
          <RefreshControl refreshing={aAtualizar} onRefresh={puxarParaAtualizar} colors={[cores.primaria]} />
        }
      >
        {erro ? (
          <Text style={estilos.avisoErro}>
            <Ionicons name="cloud-offline-outline" size={14} /> {erro.mensagem}
          </Text>
        ) : null}

        {/* ---------------- resumo */}
        <Cartao faixaCor={corPrioridade}>
          <View style={estilos.chips}>
            <Chip
              ponto
              texto={rotulo(constantes, 'estados_ocorrencia', detalhe.estado)}
              cor={cor(constantes, 'estados_ocorrencia', detalhe.estado)}
            />
            <Chip icone="flag" texto={rotulo(constantes, 'prioridades', detalhe.prioridade)} cor={corPrioridade} />
            {detalhe.tipo && detalhe.tipo !== 'queixa' ? (
              <Chip texto={rotulo(constantes, 'tipos_ocorrencia', detalhe.tipo)} cor={detalhe.tipo === 'protecao_civil' ? cores.pc : cores.acento} />
            ) : null}
          </View>
          <Text style={estilos.assunto}>{detalhe.assunto}</Text>
          {detalhe.descricao ? <Text style={estilos.descricao}>{detalhe.descricao}</Text> : null}
          <View style={estilos.metas}>
            <Meta icone="business-outline" texto={`Na unidade ${detalhe.unidade_atual?.sigla ?? detalhe.unidade_atual_sigla ?? ''}`} />
            <Meta
              icone="create-outline"
              texto={`Registada ${tempoNaFrase(detalhe.criada_em)}${detalhe.criada_por_nome ? ` por ${detalhe.criada_por_nome}` : ''}${detalhe.unidade_origem_sigla ? ` (${detalhe.unidade_origem_sigla})` : ''}`}
            />
            {detalhe.data_agendada ? (
              <Meta icone="calendar-outline" destaque texto={`Agendada para ${dataHora(detalhe.data_agendada)}`} />
            ) : null}
            {detalhe.previsao_conclusao ? (
              <Meta icone="hourglass-outline" destaque texto={`Previsão de conclusão: ${dataCurta(detalhe.previsao_conclusao)}`} />
            ) : null}
            {detalhe.obra ? <Meta icone="construct-outline" texto={`Obra ${detalhe.obra.codigo} — ${detalhe.obra.designacao}`} /> : null}
          </View>
          {detalhe.resultado_vistoria ? (
            // Enquanto a equipa não concluiu toda, o servidor guarda o resultado mais grave JÁ indicado:
            // é provisório e não pode parecer o resultado final da vistoria
            ESTADOS_FINAIS.includes(detalhe.estado) ? (
              <Chip
                icone="clipboard-outline"
                texto={`Vistoria: ${rotulo(constantes, 'resultados_vistoria', detalhe.resultado_vistoria)}`}
                cor={cor(constantes, 'resultados_vistoria', detalhe.resultado_vistoria)}
                style={estilos.chipResultado}
              />
            ) : (
              <View style={estilos.chipResultado}>
                <Chip
                  icone="hourglass-outline"
                  texto={`Resultado provisório: ${rotulo(constantes, 'resultados_vistoria', detalhe.resultado_vistoria)}`}
                  cor={cores.textoSuave}
                />
                <Text style={estilos.notaResultado}>
                  {`Só fica final quando toda a equipa concluir a vistoria${equipaAtiva.length ? ` (${detalhe.equipa_concluidos ?? 0}/${equipaAtiva.length} concluídos)` : ''}.`}
                </Text>
              </View>
            )
          ) : null}
        </Cartao>

        {/* ---------------- instruções da chefia */}
        {instrucoes.length ? (
          <View style={estilos.instrucoes}>
            <View style={estilos.instrucoesTopo}>
              <Ionicons name="megaphone-outline" size={20} color={cores.aviso} />
              <Text style={estilos.instrucoesTitulo}>Instruções da chefia</Text>
            </View>
            {instrucoes.map((t) => (
              <Text key={t} style={estilos.instrucoesTexto}>
                {t}
              </Text>
            ))}
          </View>
        ) : null}

        {/* ---------------- percurso da ocorrência (etapas do núcleo) */}
        <PercursoOcorrencia ocorrencia={detalhe} constantes={constantes} />

        {/* ---------------- local */}
        <Cartao>
          <Text style={texto.seccao}>Local</Text>
          <View style={estilos.local}>
            <Ionicons name="location" size={22} color={cores.perigo} />
            <View style={estilos.flex}>
              <Text style={estilos.morada}>{detalhe.morada || 'Morada não indicada'}</Text>
              {detalhe.freguesia ? <Text style={estilos.suave}>{nomeCurtoFreguesia(detalhe.freguesia)} · Montijo</Text> : null}
            </View>
          </View>
          {detalhe.municipe_nome || detalhe.municipe_contacto ? (
            <View style={estilos.local}>
              <Ionicons name="person-outline" size={20} color={cores.textoSuave} />
              <Text style={[estilos.suave, estilos.flex]}>
                Munícipe: {[detalhe.municipe_nome, detalhe.municipe_contacto].filter(Boolean).join(' · ')}
              </Text>
            </View>
          ) : null}
          <View style={estilos.botoesLocal}>
            {linkMapa ? (
              <Botao
                titulo="Abrir no mapa"
                icone="map-outline"
                variante="secundario"
                onPress={() => abrirMapa(linkMapa)}
                style={estilos.botaoLocal}
              />
            ) : null}
            {/* Sem coordenadas, «Como chegar» abriria a mesma pesquisa da morada que «Abrir no mapa».
                É da extensão E3 (Mapa do concelho): com ela desligada não aparece. */}
            {modulos.mapa && temCoordenadas(detalhe) ? (
              <BotaoComoChegar
                ocorrencia={detalhe}
                variante="secundario"
                icone="navigate-outline"
                style={estilos.botaoLocal}
              />
            ) : null}
            {municipeTemTelefone ? (
              <Botao
                titulo="Telefonar ao munícipe"
                icone="call-outline"
                variante="secundario"
                onPress={() => telefonar(detalhe.municipe_contacto, detalhe.municipe_nome || 'munícipe')}
                style={estilos.botaoLocal}
              />
            ) : null}
          </View>
        </Cartao>

        {/* ---------------- equipa */}
        <Cartao>
          <Text style={texto.seccao}>
            Equipa{equipaAtiva.length ? ` (${detalhe.equipa_concluidos ?? 0}/${equipaAtiva.length} concluídos)` : ''}
          </Text>
          {(detalhe.equipa ?? []).length === 0 ? (
            <Text style={[estilos.suave, estilos.margemTopo]}>Ainda sem equipa atribuída.</Text>
          ) : (
            <View style={estilos.equipa}>
              {detalhe.equipa.map((e) => {
                const eu = e.funcionario_id === utilizador?.id;
                const corEstado = cor(constantes, 'estados_equipa', e.estado);
                let estadoVisto = 'Retirado(a) da equipa';
                if (e.ativo) estadoVisto = e.visto_em ? `Viu a tarefa ${tempoNaFrase(e.visto_em)}` : 'Ainda não abriu a tarefa';
                return (
                  <LinhaPessoa
                    key={e.funcionario_id}
                    nome={eu ? `${e.nome} (eu)` : e.nome}
                    subtitulo={[e.cargo, e.unidade_sigla].filter(Boolean).join(' · ')}
                    chips={e.ativo ? [{ texto: rotulo(constantes, 'estados_equipa', e.estado), cor: corEstado }] : []}
                    detalhe={`${estadoVisto}${e.ativo && e.atualizado_em ? ` · atualizado ${tempoNaFrase(e.atualizado_em)}` : ''}`}
                    corAvatar={corEstado}
                    esbatido={!e.ativo}
                    style={eu && estilos.linhaEu}
                    direita={
                      <View style={estilos.botoesPessoa}>
                        {temTelefone(e.telefone) && !eu ? (
                          <BotaoIcone
                            icone="call"
                            cor={cores.sucesso}
                            rotulo={`Telefonar a ${e.nome}`}
                            onPress={() => telefonar(e.telefone, e.nome)}
                          />
                        ) : null}
                        {pode('enviar_equipa') && e.ativo ? (
                          emCurso === `remover_${e.funcionario_id}` ? (
                            <ActivityIndicator color={cores.perigo} />
                          ) : (
                            <BotaoIcone
                              icone="person-remove-outline"
                              cor={cores.perigo}
                              rotulo={`Retirar ${e.nome} da equipa`}
                              onPress={() => confirmarRemover(e)}
                            />
                          )
                        ) : null}
                      </View>
                    }
                  />
                );
              })}
            </View>
          )}
        </Cartao>

        {/* ---------------- fotografias */}
        {anexos.length || podeFotografar ? (
          <Cartao>
            <Text style={texto.seccao}>Fotografias{anexos.length ? ` (${anexos.length})` : ''}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.fotos}>
              {anexos.map((a, indice) => (
                <Pressable
                  key={a.id}
                  onPress={() => setFotoAberta(indice)}
                  accessibilityRole="imagebutton"
                  accessibilityLabel={a.legenda ?? `Fotografia de ${a.funcionario_nome ?? 'um trabalhador'}`}
                  style={({ pressed }) => [estilos.miniatura, pressed && estilos.premido]}
                >
                  <Image source={{ uri: urlAbsoluta(a.url) }} style={estilos.imagemMiniatura} resizeMode="cover" />
                </Pressable>
              ))}
              {aEnviarFoto ? (
                <View style={[estilos.miniatura, estilos.miniaturaAcao]}>
                  <ActivityIndicator color={cores.primaria} />
                  <Text style={estilos.miniaturaTexto}>A enviar…</Text>
                </View>
              ) : podeFotografar ? (
                <Pressable
                  onPress={pedirFotografia}
                  accessibilityRole="button"
                  accessibilityLabel="Adicionar fotografia"
                  style={({ pressed }) => [estilos.miniatura, estilos.miniaturaAcao, pressed && estilos.premido]}
                >
                  <Ionicons name="camera-outline" size={26} color={cores.primaria} />
                  <Text style={estilos.miniaturaTexto}>Adicionar</Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </Cartao>
        ) : null}

        {/* ---------------- resposta ao munícipe (quando encerrada) */}
        {detalhe.resposta_municipe ? (
          <Cartao>
            <Text style={texto.seccao}>Resposta ao munícipe</Text>
            <Text style={[estilos.descricao, estilos.margemTopo]}>{detalhe.resposta_municipe}</Text>
          </Cartao>
        ) : null}

        {/* ---------------- chefia */}
        {acoesChefia.length ? (
          <Cartao>
            <Text style={texto.seccao}>Chefia</Text>
            <View style={estilos.acoesChefia}>
              {acoesChefia.map((a) => (
                <Botao
                  key={a.chave}
                  titulo={a.titulo}
                  icone={a.icone}
                  variante={a.variante ?? 'secundario'}
                  larguraTotal
                  carregando={emCurso === a.chave}
                  onPress={a.onPress}
                />
              ))}
            </View>
          </Cartao>
        ) : null}

        {/* ---------------- linha do tempo */}
        <Cartao>
          <Text style={[texto.seccao, estilos.tituloHistorico]}>Linha do tempo</Text>
          <LinhaTempo
            entradas={historico}
            constantes={constantes}
            limite={historicoCompleto ? undefined : LIMITE_HISTORICO}
          />
          {historico.length > LIMITE_HISTORICO ? (
            <Botao
              titulo={historicoCompleto ? 'Mostrar menos' : `Ver tudo (${historico.length})`}
              variante="fantasma"
              onPress={() => setHistoricoCompleto((v) => !v)}
            />
          ) : null}
        </Cartao>
      </ScrollView>

      {/* ---------------- zona de ações fixa */}
      {principal || barra.length || minha?.estado === 'concluido' ? (
        <View style={[estilos.rodape, { paddingBottom: margens.bottom + espaco.sm }]}>
          {minha?.estado === 'concluido' && minha.ativo ? (
            <View style={estilos.concluido}>
              <Ionicons name="checkmark-circle" size={20} color={cores.sucesso} />
              <Text style={estilos.concluidoTexto}>Concluiu a sua parte deste trabalho.</Text>
            </View>
          ) : null}
          {principal ? (
            <Botao
              titulo={principal.titulo}
              icone={principal.icone}
              variante={principal.variante}
              tamanho="grande"
              larguraTotal
              carregando={emCurso === principal.chave}
              onPress={principal.onPress}
            />
          ) : null}
          {barra.length ? (
            <View style={estilos.barra}>
              {barra.map((b) => (
                <BotaoCompacto key={b.chave} icone={b.icone} rotulo={b.rotulo} onPress={b.onPress} carregando={b.carregando} />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      <VisualizadorImagem imagens={anexos} indice={fotoAberta} aoFechar={() => setFotoAberta(null)} />
      {modal}
    </View>
  );
}

// Abre a morada no Google Maps (app ou browser). Em caso de erro explica em vez de falhar.
async function abrirMapa(url) {
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Não foi possível abrir o mapa', 'Não foi possível abrir o mapa neste aparelho.');
  }
}

// Linha pequena com ícone (dados da ocorrência)
function Meta({ icone, texto: textoMeta, destaque = false }) {
  return (
    <View style={estilos.meta}>
      <Ionicons name={icone} size={16} color={destaque ? cores.aviso : cores.textoSuave} />
      <Text style={[estilos.metaTexto, destaque && estilos.metaDestaque]}>{textoMeta}</Text>
    </View>
  );
}

// Ocorrência que não abriu: não existe, sem permissão ou sem ligação
function ErroCarregamento({ erro, aoTentar }) {
  if (erro.estado === 404) {
    return (
      <EstadoVazio
        icone="search-outline"
        titulo="Ocorrência não encontrada"
        mensagem="Pode ter sido apagada ou o endereço está errado."
        acao={{ titulo: 'Voltar', icone: 'chevron-back', onPress: () => router.back() }}
      />
    );
  }
  if (erro.estado === 403) {
    return (
      <EstadoVazio
        icone="lock-closed-outline"
        cor={cores.aviso}
        titulo="Sem acesso a esta ocorrência"
        mensagem={erro.mensagem}
        acao={{ titulo: 'Voltar', icone: 'chevron-back', onPress: () => router.back() }}
      />
    );
  }
  return (
    <EstadoVazio
      icone="cloud-offline-outline"
      cor={cores.perigo}
      titulo="Não foi possível abrir a ocorrência"
      mensagem={erro.mensagem}
      acao={{ titulo: 'Tentar novamente', icone: 'refresh-outline', onPress: aoTentar }}
    />
  );
}

const estilos = StyleSheet.create({
  ecra: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { padding: espaco.lg, gap: espaco.md, paddingBottom: espaco.xl },
  flex: { flex: 1 },
  suave: { fontSize: 14, color: cores.textoSuave },
  margemTopo: { marginTop: espaco.sm },
  avisoErro: { color: cores.perigo, fontSize: 13 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.xs },
  assunto: { fontSize: fonte.grande, fontWeight: peso.forte, color: cores.texto, marginTop: espaco.md },
  descricao: { fontSize: fonte.normal, color: cores.texto, lineHeight: 22, marginTop: espaco.sm },
  metas: { marginTop: espaco.md, gap: 6 },
  meta: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm },
  metaTexto: { flex: 1, fontSize: 14, color: cores.textoSuave },
  metaDestaque: { color: cores.texto, fontWeight: peso.medio },
  chipResultado: { marginTop: espaco.md },
  notaResultado: { fontSize: 13, color: cores.textoSuave, marginTop: 4 },
  instrucoes: {
    backgroundColor: tingir(cores.aviso, 0.1),
    borderLeftWidth: 5,
    borderLeftColor: cores.aviso,
    borderRadius: raio.md,
    padding: espaco.lg,
    gap: espaco.sm,
  },
  instrucoesTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  instrucoesTitulo: { fontSize: fonte.normal, fontWeight: peso.forte, color: '#7a5300', textTransform: 'uppercase' },
  instrucoesTexto: { fontSize: fonte.media - 1, color: cores.texto, lineHeight: 23 },
  local: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm, marginTop: espaco.md },
  morada: { fontSize: fonte.media - 1, fontWeight: peso.medio, color: cores.texto },
  botoesLocal: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm, marginTop: espaco.md },
  botaoLocal: { flexGrow: 1 },
  equipa: { gap: espaco.sm, marginTop: espaco.md },
  linhaEu: { borderColor: cores.primaria },
  botoesPessoa: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs },
  fotos: { gap: espaco.sm, paddingTop: espaco.md },
  miniatura: {
    width: 92,
    height: 92,
    borderRadius: raio.sm,
    overflow: 'hidden',
    backgroundColor: cores.fundo,
    borderWidth: 1,
    borderColor: cores.borda,
  },
  imagemMiniatura: { width: '100%', height: '100%' },
  miniaturaAcao: { alignItems: 'center', justifyContent: 'center', gap: 4, borderStyle: 'dashed', borderColor: cores.primaria },
  miniaturaTexto: { fontSize: 12, color: cores.primaria, fontWeight: peso.medio },
  premido: { opacity: 0.8 },
  acoesChefia: { gap: espaco.sm, marginTop: espaco.md },
  tituloHistorico: { marginBottom: espaco.md },
  rodape: {
    backgroundColor: cores.superficie,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: cores.borda,
    paddingHorizontal: espaco.lg,
    paddingTop: espaco.md,
    gap: espaco.sm,
    boxShadow: '0px -2px 10px rgba(16, 24, 40, 0.08)',
  },
  concluido: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, justifyContent: 'center' },
  concluidoTexto: { color: cores.sucesso, fontWeight: peso.medio, fontSize: fonte.normal },
  barra: { flexDirection: 'row', gap: espaco.xs },
});
