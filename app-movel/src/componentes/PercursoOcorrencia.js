// «Percurso da ocorrência» (ecrã da tarefa): as seis etapas do núcleo, na vertical e compactas —
//   Registada → Encaminhada → Equipa enviada → Em curso → Resolvida → Encerrada
// As regras (que etapa está feita, a data de cada uma, reabertas, em espera…) estão em
// src/lib/percurso.js (calcularPercurso), onde são testadas.
//
// Aspeto (o mesmo espírito da "Direção B" da consola — operacional, acento forte, cores do estado):
//   feita       marca azul com ✓ e traço grosso verde-água até à etapa seguinte; data à direita
//   atual       marca maior na COR DO ESTADO (com halo) e rótulo na mesma cor; "desde 09/10 14:05"
//   em espera   na etapa «Em curso»: marca com pausa, pastilha âmbar «Em espera» e «previsão 12/10»
//   por fazer   marca cinzenta com o número
//   saltada     não aconteceu (ex.: «Encaminhada» numa vistoria): cinzento, contorno tracejado
//   fim         «Encerrada» a verde; «Arquivada» (fim alternativo) em cinzento-ardósia, com traço tracejado
// No topo: «Reaberta a …» (se foi reaberta) ou «Devolvida à triagem a …» (enquanto está na triagem).
// Props:
//   ocorrencia   detalhe da ocorrência (GET /api/ocorrencias/:id)
//   constantes   constantes da sessão (cor do estado atual)
import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';

import { cor } from '../lib/constantes';
import { dataCurta, dataHora } from '../lib/formatacao';
import { calcularPercurso, SITUACAO_ETAPA } from '../lib/percurso';
import { cores, escurecer, espaco, fonte, peso, raio, sombra, texto, tingir } from '../tema';
import Chip from './Chip';

const MARCA = 28; // diâmetro da marca de cada etapa
const HALO = 36; // a marca da etapa atual (e do fim) tem um halo à volta

export default function PercursoOcorrencia({ ocorrencia, constantes }) {
  const { etapas, arquivada, reaberta, devolvida } = calcularPercurso(ocorrencia);
  const corEstado = cor(constantes, 'estados_ocorrencia', ocorrencia?.estado, cores.primaria);
  const corAtual = escurecer(corEstado, 0.2); // a cor do estado, um pouco mais escura (lê-se melhor)

  return (
    <View style={estilos.cartao}>
      <View style={estilos.topo}>
        <Text style={texto.seccao}>Percurso da ocorrência</Text>
        {reaberta ? (
          <Chip pequeno icone="refresh" texto={`Reaberta a ${dataHora(reaberta.criado_em)}`} cor={cores.primaria} />
        ) : devolvida ? (
          <Chip
            pequeno
            icone="arrow-undo"
            texto={`Devolvida à triagem a ${dataHora(devolvida.criado_em)}`}
            cor={cores.espera}
          />
        ) : null}
      </View>

      <View style={estilos.lista}>
        {etapas.map((e, i) => {
          const seguinte = etapas[i + 1];
          return (
            <View
              key={e.chave}
              style={estilos.etapa}
              accessible
              accessibilityLabel={descricaoAcessivel(e, i)}
            >
              <View style={estilos.coluna}>
                <Marca etapa={e} corAtual={corAtual} />
                {seguinte ? <Traco seguinte={seguinte} arquivada={arquivada} corAtual={corAtual} /> : null}
              </View>
              <View style={[estilos.textoEtapa, !seguinte && estilos.textoUltima]}>
                <View style={estilos.linha}>
                  <Text
                    style={[
                      estilos.rotulo,
                      (e.situacao === 'por_fazer' || e.situacao === 'saltada') && estilos.rotuloApagado,
                      e.situacao === 'atual' && { color: escurecer(corEstado, 0.22) },
                      e.fim && !e.arquivada && estilos.rotuloFimEncerrada,
                      e.arquivada && estilos.rotuloFimArquivada,
                    ]}
                    numberOfLines={1}
                  >
                    {e.rotulo}
                  </Text>
                  {e.quando ? (
                    <Text style={[estilos.data, e.situacao === 'atual' && estilos.dataAtual]}>
                      {e.desde ? 'desde ' : ''}
                      {dataHora(e.quando)}
                    </Text>
                  ) : null}
                </View>
                {e.emEspera ? (
                  <View style={estilos.pausa}>
                    <View style={estilos.pastilhaEspera}>
                      <Ionicons name="pause" size={12} color={cores.textoInverso} />
                      <Text style={estilos.pastilhaTexto}>Em espera</Text>
                    </View>
                    {e.previsao ? <Text style={estilos.previsao}>previsão {dataCurta(e.previsao)}</Text> : null}
                  </View>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

// Marca redonda de uma etapa (número, ✓, pausa ou arquivo)
function Marca({ etapa: e, corAtual }) {
  let fundo = cores.etapaVazia;
  let halo = null;
  let conteudo = <Text style={estilos.numero}>{e.numero}</Text>;
  let extra = null;

  if (e.arquivada) {
    fundo = cores.arquivada;
    halo = cores.tracoVazio;
    conteudo = <Ionicons name="archive" size={14} color={cores.textoInverso} />;
  } else if (e.fim) {
    fundo = cores.sucesso;
    halo = tingir(cores.sucesso, 0.2);
    conteudo = <Ionicons name="checkmark" size={16} color={cores.textoInverso} />;
  } else if (e.situacao === 'feita') {
    fundo = cores.primaria;
    conteudo = <Ionicons name="checkmark" size={16} color={cores.textoInverso} />;
  } else if (e.situacao === 'atual') {
    fundo = corAtual;
    halo = tingir(corAtual, 0.22);
    conteudo = e.emEspera ? (
      <Ionicons name="pause" size={14} color={cores.textoInverso} />
    ) : (
      <Text style={[estilos.numero, estilos.numeroInverso]}>{e.numero}</Text>
    );
  } else if (e.situacao === 'saltada') {
    fundo = cores.superficie;
    extra = estilos.marcaSaltada;
    conteudo = <Text style={[estilos.numero, estilos.numeroSaltada]}>{e.numero}</Text>;
  }

  return (
    <View style={[estilos.halo, halo && { backgroundColor: halo }]}>
      <View style={[estilos.marca, { backgroundColor: fundo }, extra]}>{conteudo}</View>
    </View>
  );
}

// Traço vertical até à etapa seguinte (a cor depende da etapa seguinte, como na consola)
function Traco({ seguinte, arquivada, corAtual }) {
  // Até ao fim «Arquivada», ou até etapas que não aconteceram por ter sido arquivada: cinzento tracejado
  if (seguinte.arquivada || (arquivada && seguinte.situacao === 'saltada')) {
    return (
      <View style={estilos.tracejado}>
        {[0, 1, 2].map((n) => (
          <View key={n} style={estilos.pontoTracejado} />
        ))}
      </View>
    );
  }
  let corTraco = cores.tracoVazio;
  if (seguinte.situacao === 'feita' || seguinte.situacao === 'saltada') corTraco = cores.acento;
  else if (seguinte.situacao === 'atual') corTraco = corAtual;
  return <View style={[estilos.traco, { backgroundColor: corTraco }]} />;
}

// Texto lido pelo leitor de ecrã (a cor e o ícone não chegam)
function descricaoAcessivel(e, i) {
  const partes = [`Etapa ${i + 1}: ${e.rotulo}`, SITUACAO_ETAPA[e.situacao]];
  if (e.quando) partes.push(`${e.desde ? 'desde ' : ''}${dataHora(e.quando)}`);
  if (e.emEspera) partes.push(`em espera${e.previsao ? `, previsão ${dataCurta(e.previsao)}` : ''}`);
  return partes.join(', ');
}

const estilos = StyleSheet.create({
  cartao: {
    backgroundColor: cores.superficie,
    borderRadius: raio.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: cores.borda,
    paddingHorizontal: espaco.lg,
    paddingTop: espaco.lg,
    paddingBottom: espaco.sm,
    ...sombra(1),
  },
  topo: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: espaco.sm },
  lista: { marginTop: espaco.md },
  etapa: { flexDirection: 'row', gap: espaco.md },
  coluna: { width: HALO, alignItems: 'center' },
  halo: {
    width: HALO,
    height: HALO,
    borderRadius: HALO / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  marca: {
    width: MARCA,
    height: MARCA,
    borderRadius: MARCA / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  marcaSaltada: { borderWidth: 2, borderStyle: 'dashed', borderColor: cores.tracejado },
  numero: { fontSize: 13, fontWeight: peso.forte, color: cores.textoSuave, fontVariant: ['tabular-nums'] },
  numeroInverso: { color: cores.textoInverso },
  numeroSaltada: { color: cores.desativado },
  traco: { flex: 1, width: 4, borderRadius: 2, marginVertical: 2, minHeight: 10 },
  tracejado: { flex: 1, minHeight: 10, alignItems: 'center', justifyContent: 'space-evenly', marginVertical: 2 },
  pontoTracejado: { width: 4, height: 4, borderRadius: 1, backgroundColor: cores.tracejado },
  textoEtapa: { flex: 1, paddingTop: 7, paddingBottom: espaco.md, gap: 4 },
  textoUltima: { paddingBottom: espaco.sm },
  linha: { flexDirection: 'row', alignItems: 'baseline', gap: espaco.sm },
  rotulo: { flex: 1, fontSize: fonte.normal, fontWeight: peso.forte, color: cores.texto },
  rotuloApagado: { fontWeight: peso.medio, color: cores.textoSuave },
  rotuloFimEncerrada: { color: escurecer(cores.sucesso, 0.3) },
  rotuloFimArquivada: { color: cores.arquivada },
  data: { fontSize: 13, color: cores.textoSuave, fontVariant: ['tabular-nums'] },
  dataAtual: { color: cores.texto, fontWeight: peso.medio },
  pausa: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: espaco.sm },
  pastilhaEspera: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: cores.espera,
  },
  pastilhaTexto: { fontSize: fonte.pequena, fontWeight: peso.forte, color: cores.textoInverso },
  previsao: { fontSize: fonte.pequena, fontWeight: peso.forte, color: cores.esperaTexto },
});
