// Faixa colorida com um aviso de Proteção Civil ativo (simulação — "EXERCÍCIO").
// A cor vem do nível (azul/amarelo/laranja/vermelho) definido nas constantes do servidor.
// Props:
//   alerta      objeto alerta de GET /api/pc/estado (alertas_ativos[]) ou GET /api/pc/alertas
//   constantes  constantes da sessão (para o rótulo/cor do nível e do risco)
//   outros      número de outros avisos ativos (mostra "+2 outros avisos ativos")
//   onPress     opcional: ao tocar (ex.: abrir o separador Alertas)
//   style       estilos extra
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { cor, entrada, nomeCurtoFreguesia, rotulo, rotuloNivel } from '../lib/constantes';
import { cores, corTextoSobre, espaco, fonte, peso, raio, sombra } from '../tema';

export default function BannerAlerta({ alerta, constantes, outros = 0, onPress, style }) {
  if (!alerta) return null;
  const corFundo = cor(constantes, 'niveis_alerta', alerta.nivel, cores.pc);
  // O servidor indica a cor do texto (ex.: texto escuro no amarelo); se não vier, calculamos
  const corTexto = entrada(constantes, 'niveis_alerta', alerta.nivel)?.cor_texto ?? corTextoSobre(corFundo);
  const nivel = rotuloNivel(constantes, alerta.nivel);
  const risco = rotulo(constantes, 'riscos', alerta.tipo_risco, '');
  const freguesias = (alerta.freguesias ?? []).map(nomeCurtoFreguesia).join(', ');
  const textoOutros = outros > 0 ? `+${outros} ${outros === 1 ? 'outro aviso ativo' : 'outros avisos ativos'}` : '';

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={[`Exercício. Aviso ${nivel.toLowerCase()}`, alerta.titulo, risco, freguesias, textoOutros]
        .filter(Boolean)
        .join('. ')}
      style={({ pressed }) => [estilos.banner, { backgroundColor: corFundo }, pressed && estilos.premido, style]}
    >
      <Ionicons name="warning" size={26} color={corTexto} />
      <View style={estilos.textos}>
        <Text style={[estilos.exercicio, { color: corTexto }]}>EXERCÍCIO · AVISO {nivel.toUpperCase()}</Text>
        <Text style={[estilos.titulo, { color: corTexto }]} numberOfLines={2}>
          {alerta.titulo}
        </Text>
        {risco || freguesias ? (
          <Text style={[estilos.detalhe, { color: corTexto }]} numberOfLines={1}>
            {[risco, freguesias].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
        {textoOutros ? <Text style={[estilos.detalhe, { color: corTexto }]}>{textoOutros}</Text> : null}
      </View>
      {onPress ? <Ionicons name="chevron-forward" size={20} color={corTexto} /> : null}
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    padding: espaco.lg,
    borderRadius: raio.md,
    ...sombra(1),
  },
  premido: { opacity: 0.85 },
  textos: { flex: 1, gap: 2 },
  exercicio: { fontSize: fonte.pequena, fontWeight: peso.forte, letterSpacing: 0.5 },
  titulo: { fontSize: fonte.media, fontWeight: peso.forte },
  detalhe: { fontSize: 13, opacity: 0.95 },
});
