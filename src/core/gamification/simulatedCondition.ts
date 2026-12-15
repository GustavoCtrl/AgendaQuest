import { useSyncExternalStore } from 'react';

import type { CharacterCondition } from './characterCondition';

/*
 * Estado do personagem forçado pela galeria de desenvolvimento (Passo 14d), para ver os cinco no
 * app de verdade sem esperar dias nem mexer nos dados. Só em memória: fechar o app desfaz. Fora do
 * desenvolvimento ninguém chama simulateCondition.
 */
let simulated: CharacterCondition | null = null;
const listeners = new Set<() => void>();

/** null volta ao estado real. */
export function simulateCondition(condition: CharacterCondition | null): void {
  simulated = condition;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** O estado simulado agora; null = vale o real. */
export function useSimulatedCondition(): CharacterCondition | null {
  return useSyncExternalStore(subscribe, () => simulated);
}
