// "Pílula" com o estado da ligação ao servidor (login, perfil, servidor).
// Com sessão iniciada mostra COMO chegam as atualizações (modo de src/lib/tempo-real.js):
//   verde:    "Em tempo real"           (WebSocket aberto)
//   verde-água: "Atualização automática" (plano B: a app pergunta ao servidor de 15 em 15 s — o
//             servidor tem o tempo real desligado ou o WebSocket falhou)
//   vermelho: "Sem ligação" (+ " — Configurar" quando é tocável)
//   cinzento: "A ligar…"
// Sem sessão (ex.: no login) mostra só se o servidor responde (useSessao().ligado / servidorUrl):
//   verde "Ligado a 192.168.1.50:3000" · vermelho "Sem ligação ao servidor" · cinzento "A verificar a ligação…"
// Props:
//   onPress   opcional: ao tocar (normalmente abre o ecrã /servidor)
//   style     estilos extra
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text } from 'react-native';

import { descreverEndereco } from '../lib/config';
import { useSessao } from '../lib/sessao';
import { useModoTempoReal } from '../lib/tempo-real';
import { cores, espaco, peso, raio, tingir } from '../tema';

// Aspeto de cada modo do tempo real (com sessão)
const MODOS = {
  tempo_real: { cor: cores.sucesso, icone: 'flash', texto: 'Em tempo real' },
  automatica: { cor: cores.acento, icone: 'sync', texto: 'Atualização automática' },
  sem_ligacao: { cor: cores.perigo, icone: 'cloud-offline-outline', texto: 'Sem ligação' },
  a_ligar: { cor: cores.textoSuave, icone: 'sync-outline', texto: 'A ligar…' },
};

export default function PilulaLigacao({ onPress, style }) {
  const { ligado, servidorUrl } = useSessao();
  const modo = useModoTempoReal();
  const endereco = descreverEndereco(servidorUrl);

  let corEstado = cores.textoSuave;
  let icone = 'sync-outline';
  let texto = 'A verificar a ligação…';
  if (MODOS[modo]) {
    ({ cor: corEstado, icone, texto } = MODOS[modo]);
    if (modo === 'sem_ligacao' && onPress) texto = 'Sem ligação — Configurar';
  } else if (ligado === true) {
    corEstado = cores.sucesso;
    icone = 'wifi';
    texto = `Ligado a ${endereco}`;
  } else if (ligado === false) {
    corEstado = cores.perigo;
    icone = 'cloud-offline-outline';
    // "— Configurar" só quando a pílula abre o ecrã do servidor
    texto = onPress ? 'Sem ligação ao servidor — Configurar' : 'Sem ligação ao servidor';
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={MODOS[modo] ? `${texto} (${endereco})` : texto}
      style={({ pressed }) => [
        estilos.pilula,
        { backgroundColor: tingir(corEstado, 0.12), borderColor: tingir(corEstado, 0.35) },
        pressed && estilos.premido,
        style,
      ]}
    >
      <Ionicons name={icone} size={15} color={corEstado} />
      <Text style={[estilos.texto, { color: corEstado }]} numberOfLines={1}>
        {texto}
      </Text>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  pilula: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: espaco.xs + 2,
    paddingHorizontal: espaco.md,
    paddingVertical: 6,
    borderRadius: raio.pilula,
    borderWidth: 1,
    maxWidth: '100%',
  },
  premido: { opacity: 0.8 },
  texto: { fontSize: 13, fontWeight: peso.medio, flexShrink: 1 },
});
