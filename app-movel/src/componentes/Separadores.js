// Separadores (controlo segmentado): escolher uma vista, ex.: "Ativas | Concluídas".
// Props:
//   opcoes     [{ valor, rotulo, contagem?, cor?, icone? }]
//   valor      valor escolhido
//   aoMudar    (valor) => void
//   rolavel    true = "pílulas" numa linha que faz scroll na horizontal (muitas opções, ex.: abas do login)
//              false (padrão) = segmentos com a mesma largura
//   escuro     true quando está sobre o cabeçalho azul (cores invertidas)
//   style      estilos extra
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { cores, corTextoSobre, espaco, fonte, peso, raio, sombra } from '../tema';

export default function Separadores({ opcoes = [], valor, aoMudar, rolavel = false, escuro = false, style }) {
  if (rolavel) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={estilos.rolavel}
        style={style}
        keyboardShouldPersistTaps="handled"
      >
        {opcoes.map((opcao) => {
          const ativo = opcao.valor === valor;
          const corOpcao = opcao.cor ?? cores.primaria;
          return (
            <Pressable
              key={String(opcao.valor)}
              onPress={() => aoMudar?.(opcao.valor)}
              accessibilityRole="tab"
              accessibilityState={{ selected: ativo }}
              style={[
                estilos.pilula,
                { borderColor: ativo ? corOpcao : escuro ? 'rgba(255,255,255,0.35)' : cores.borda },
                ativo ? { backgroundColor: corOpcao } : escuro ? estilos.pilulaEscura : null,
              ]}
            >
              {opcao.icone ? (
                <Ionicons
                  name={opcao.icone}
                  size={16}
                  color={ativo ? corTextoSobre(corOpcao) : escuro ? cores.textoInverso : corOpcao}
                />
              ) : null}
              <Text
                style={[
                  estilos.pilulaTexto,
                  { color: ativo ? corTextoSobre(corOpcao) : escuro ? cores.textoInverso : (opcao.cor ?? cores.texto) },
                ]}
              >
                {opcao.rotulo}
                {opcao.contagem != null ? ` (${opcao.contagem})` : ''}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    );
  }

  return (
    <View style={[estilos.segmentos, escuro && estilos.segmentosEscuros, style]} accessibilityRole="tablist">
      {opcoes.map((opcao) => {
        const ativo = opcao.valor === valor;
        return (
          <Pressable
            key={String(opcao.valor)}
            onPress={() => aoMudar?.(opcao.valor)}
            accessibilityRole="tab"
            accessibilityState={{ selected: ativo }}
            style={[estilos.segmento, ativo && estilos.segmentoAtivo]}
          >
            <Text
              numberOfLines={1}
              style={[
                estilos.segmentoTexto,
                escuro && !ativo && { color: '#d6e2ee' },
                ativo && { color: opcao.cor ?? cores.primaria },
              ]}
            >
              {opcao.rotulo}
            </Text>
            {opcao.contagem != null ? (
              <View style={[estilos.contagem, ativo && { backgroundColor: opcao.cor ?? cores.primaria }]}>
                <Text style={[estilos.contagemTexto, ativo && { color: cores.textoInverso }]}>{opcao.contagem}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const estilos = StyleSheet.create({
  rolavel: { gap: espaco.sm, paddingVertical: 2 },
  pilula: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.xs,
    minHeight: 42,
    paddingHorizontal: espaco.lg,
    borderRadius: raio.pilula,
    borderWidth: 1.5,
    backgroundColor: cores.superficie,
  },
  pilulaEscura: { backgroundColor: 'rgba(255,255,255,0.08)' },
  pilulaTexto: { fontSize: fonte.normal - 1, fontWeight: peso.medio },
  segmentos: {
    flexDirection: 'row',
    backgroundColor: '#e4e9ef',
    borderRadius: raio.md,
    padding: 3,
  },
  segmentosEscuros: { backgroundColor: 'rgba(255,255,255,0.12)' },
  segmento: {
    flex: 1,
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: raio.md - 3,
    paddingHorizontal: espaco.sm,
  },
  segmentoAtivo: { backgroundColor: cores.superficie, ...sombra(1) },
  segmentoTexto: { fontSize: fonte.normal - 1, fontWeight: peso.medio, color: cores.textoSuave },
  contagem: {
    minWidth: 22,
    paddingHorizontal: 6,
    height: 20,
    borderRadius: 10,
    backgroundColor: cores.borda,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contagemTexto: { fontSize: fonte.pequena, fontWeight: peso.forte, color: cores.textoSuave },
});
