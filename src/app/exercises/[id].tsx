import { Stack, useLocalSearchParams } from 'expo-router';

import { ExerciseHistoryView } from '@/modules/health/ExerciseHistoryView';
import { parseExerciseIdParam } from '@/modules/health/overloadText';

/** Erro inesperado ao desenhar esta tela: mensagem amigável e "Tentar de novo". */
export { ScreenError as ErrorBoundary } from '@/components/ScreenError';

/** Histórico de cargas de um exercício (Passo 12): pela lista da Evolução ou pelo Modo Foco. */
export default function ExerciseHistoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Exercício' }} />
      <ExerciseHistoryView exerciseId={parseExerciseIdParam(id)} />
    </>
  );
}
