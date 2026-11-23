// Rota inicial "/": decide para onde ir.
//   a carregar a sessão → indicador de carregamento
//   sem sessão          → /login
//   com sessão          → separadores (Início)
import { Redirect } from 'expo-router';

import Carregando from '../componentes/Carregando';
import { useSessao } from '../lib/sessao';

export default function RotaInicial() {
  const { carregando, utilizador } = useSessao();
  if (carregando) return <Carregando texto="A iniciar a CMM Terreno…" />;
  return <Redirect href={utilizador ? '/(tabs)' : '/login'} />;
}
