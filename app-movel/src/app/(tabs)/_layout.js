// Separadores (barra de baixo) depois de entrar. Primeiro o NÚCLEO, depois as extensões, por fim o Perfil:
//   Início · Tarefas · Unidade (só quem chefia — utilizador.permissoes.chefiar)
//   Mapa    — extensão E3 (modulos.mapa) e permissão ver_mapa: as unidades que trabalham sobretudo na
//             rua, as chefias que as gerem e a Proteção Civil
//   Alertas — extensão E6 (modulos.protecao_civil): avisos de Proteção Civil (EXERCÍCIO), para todos
//   Perfil
// A regra está em src/lib/modulos.js (separadoresVisiveis). Os separadores que não se aplicam ficam
// com href: null, que esconde o botão sem apagar a rota; se alguém abrir a rota de uma extensão
// desligada (ligação, notificação antiga…), o próprio ecrã mostra «Esta extensão está desligada
// neste servidor» (componente ExtensaoDesligada).
// Nota SDK 57: o Tabs em JavaScript importa-se de 'expo-router/js-tabs'
// (o "Tabs" exportado diretamente por 'expo-router' está marcado como obsoleto).
import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';

import { separadoresVisiveis } from '../../lib/modulos';
import { useSessao } from '../../lib/sessao';
import { cores, peso } from '../../tema';

// Ícone de cada separador (contorno quando não está selecionado)
function icone(nome) {
  return function IconeSeparador({ color, size, focused }) {
    return <Ionicons name={focused ? nome : `${nome}-outline`} size={size} color={color} />;
  };
}

// href: undefined = separador visível; null = escondido (a rota continua a existir)
const mostrar = (visivel) => (visivel ? undefined : null);

export default function LayoutSeparadores() {
  const { utilizador, modulos } = useSessao();
  const visiveis = separadoresVisiveis(modulos, utilizador?.permissoes);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: cores.primaria,
        tabBarInactiveTintColor: cores.textoSuave,
        tabBarLabelStyle: { fontSize: 12, fontWeight: peso.medio },
        tabBarStyle: { backgroundColor: cores.superficie, borderTopColor: cores.borda },
        sceneStyle: { backgroundColor: cores.fundo },
      }}
    >
      {/* Núcleo */}
      <Tabs.Screen name="index" options={{ title: 'Início', tabBarIcon: icone('home') }} />
      <Tabs.Screen name="tarefas" options={{ title: 'Tarefas', tabBarIcon: icone('clipboard') }} />
      <Tabs.Screen
        name="unidade"
        options={{ title: 'Unidade', tabBarIcon: icone('people'), href: mostrar(visiveis.unidade) }}
      />
      {/* Extensões */}
      <Tabs.Screen name="mapa" options={{ title: 'Mapa', tabBarIcon: icone('map'), href: mostrar(visiveis.mapa) }} />
      <Tabs.Screen
        name="alertas"
        options={{ title: 'Alertas', tabBarIcon: icone('warning'), href: mostrar(visiveis.alertas) }}
      />
      <Tabs.Screen name="perfil" options={{ title: 'Perfil', tabBarIcon: icone('person-circle') }} />
    </Tabs>
  );
}
