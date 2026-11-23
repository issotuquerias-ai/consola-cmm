// Cartão grande de um aviso de Proteção Civil à população (SIMULAÇÃO — "EXERCÍCIO").
// Topo com a cor do nível (azul/amarelo/laranja/vermelho), depois: título, risco, freguesias,
// mensagem, medidas de autoproteção (uma por linha → lista com marcas) e quem emitiu e quando.
// Props:
//   alerta      objeto alerta da API (GET /api/pc/estado → alertas_ativos[] ou GET /api/pc/alertas)
//   constantes  constantes da sessão (rótulos e cores dos níveis, riscos e tipos de aviso)
//   children    opcional: botões no fim do cartão (ex.: "Terminar aviso", "Validar e emitir")
import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';

import { cor, entrada, nomeCurtoFreguesia, rotulo, rotuloNivel } from '../lib/constantes';
import { dataHora } from '../lib/formatacao';
import { cores, corTextoSobre, espaco, fonte, peso, raio, sombra } from '../tema';

// "Linha 1\nLinha 2" → ['Linha 1', 'Linha 2'] (também aceita marcas "• " ou "- " no início)
export function listaMedidas(medidas) {
  return String(medidas ?? '')
    .split(/\r?\n/)
    .map((m) => m.replace(/^\s*[•\-*]\s*/, '').trim())
    .filter(Boolean);
}

export default function CartaoAlerta({ alerta, constantes, children }) {
  if (!alerta) return null;
  const corNivel = cor(constantes, 'niveis_alerta', alerta.nivel, cores.pc);
  const corTexto = entrada(constantes, 'niveis_alerta', alerta.nivel)?.cor_texto ?? corTextoSobre(corNivel);
  const nivel = rotuloNivel(constantes, alerta.nivel);
  const medidas = listaMedidas(alerta.medidas);
  const freguesias = (alerta.freguesias ?? []).map(nomeCurtoFreguesia).join(', ');
  const rascunho = alerta.estado === 'rascunho';

  let rodape;
  if (rascunho) rodape = `Rascunho preparado por: ${alerta.criado_por_nome ?? '—'} · ${dataHora(alerta.criado_em)}`;
  else {
    rodape = `Emitido por: ${alerta.emitido_por_nome ?? '—'}${alerta.emitido_por_cargo ? ` (${alerta.emitido_por_cargo})` : ''} · ${dataHora(alerta.emitido_em)}`;
  }

  return (
    <View style={[estilos.cartao, { borderColor: corNivel }]}>
      <View style={[estilos.topo, { backgroundColor: corNivel }]}>
        <Ionicons name="warning" size={26} color={corTexto} />
        <View style={estilos.flex}>
          <Text style={[estilos.nivel, { color: corTexto }]}>
            {rascunho ? 'RASCUNHO · ' : ''}AVISO {nivel.toUpperCase()}
          </Text>
          <Text style={[estilos.tipoAviso, { color: corTexto }]}>
            {rotulo(constantes, 'tipos_aviso', alerta.tipo_aviso, 'Aviso')}
            {alerta.codigo ? ` · ${alerta.codigo}` : ''}
          </Text>
        </View>
        <View style={estilos.exercicio}>
          <Text style={estilos.exercicioTexto}>EXERCÍCIO</Text>
        </View>
      </View>

      <View style={estilos.corpo}>
        <Text style={estilos.titulo}>{alerta.titulo}</Text>
        <View style={estilos.linha}>
          <Ionicons name="pulse-outline" size={16} color={cores.textoSuave} />
          <Text style={estilos.info}>{rotulo(constantes, 'riscos', alerta.tipo_risco)}</Text>
        </View>
        {freguesias ? (
          <View style={estilos.linha}>
            <Ionicons name="map-outline" size={16} color={cores.textoSuave} />
            <Text style={estilos.info}>{freguesias}</Text>
          </View>
        ) : null}
        {alerta.mensagem ? <Text style={estilos.mensagem}>{alerta.mensagem}</Text> : null}

        {medidas.length ? (
          <View style={estilos.medidas}>
            <Text style={estilos.medidasTitulo}>Medidas de autoproteção</Text>
            {medidas.map((m) => (
              <View key={m} style={estilos.medida}>
                <View style={[estilos.marca, { backgroundColor: corNivel }]} />
                <Text style={estilos.medidaTexto}>{m}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <Text style={estilos.rodape}>{rodape}</Text>
        {alerta.valido_ate && !rascunho ? (
          <Text style={[estilos.rodape, alerta.expirado && estilos.expirado]}>
            {alerta.expirado ? 'Expirou em ' : 'Válido até '}
            {dataHora(alerta.valido_ate)}
          </Text>
        ) : null}
        {children ? <View style={estilos.acoes}>{children}</View> : null}
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  cartao: {
    backgroundColor: cores.superficie,
    borderRadius: raio.md,
    borderWidth: 2,
    overflow: 'hidden',
    ...sombra(1),
  },
  flex: { flex: 1 },
  topo: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.lg },
  nivel: { fontSize: fonte.media, fontWeight: peso.forte, letterSpacing: 0.5 },
  tipoAviso: { fontSize: 13, fontWeight: peso.medio, opacity: 0.95 },
  exercicio: { backgroundColor: '#ffffff', borderRadius: raio.pilula, paddingHorizontal: espaco.sm, paddingVertical: 3 },
  exercicioTexto: { fontSize: 11, fontWeight: peso.forte, color: cores.perigo, letterSpacing: 0.6 },
  corpo: { padding: espaco.lg, gap: espaco.sm },
  titulo: { fontSize: fonte.grande, fontWeight: peso.forte, color: cores.texto },
  linha: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm },
  info: { flex: 1, fontSize: 14, color: cores.textoSuave },
  mensagem: { fontSize: fonte.normal, color: cores.texto, lineHeight: 22, marginTop: espaco.xs },
  medidas: { marginTop: espaco.xs, gap: 6, backgroundColor: cores.fundo, borderRadius: raio.sm, padding: espaco.md },
  medidasTitulo: { fontSize: 13, fontWeight: peso.forte, color: cores.texto, textTransform: 'uppercase' },
  medida: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm },
  marca: { width: 7, height: 7, borderRadius: 4, marginTop: 7 },
  medidaTexto: { flex: 1, fontSize: fonte.normal, color: cores.texto, lineHeight: 21 },
  rodape: { fontSize: 13, color: cores.textoSuave },
  expirado: { color: cores.perigo },
  acoes: { gap: espaco.sm, marginTop: espaco.sm },
});
