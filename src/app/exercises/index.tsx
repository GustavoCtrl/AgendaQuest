import { Stack } from 'expo-router';

import { ExerciseOverviewList } from '@/modules/health/ExerciseOverviewList';

/** Erro inesperado ao desenhar esta tela: mensagem amigável e "Tentar de novo". */
export { ScreenError as ErrorBoundary } from '@/components/ScreenError';

/** Cargas por exercício (Passo 12), aberta pela Evolução. */
export default function ExercisesScreen() {
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Cargas por exercício' }} />
      <ExerciseOverviewList />
    </>
  );
}
