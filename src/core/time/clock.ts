import type { EpochMs } from '../types/primitives';

/**
 * Fonte do "agora". Repositórios e o gerador de IDs recebem um Clock em vez de chamar Date.now(),
 * para que os testes controlem o tempo (incluindo relógio voltando, ajuste de fuso ou NTP).
 */
export interface Clock {
  now(): EpochMs;
}

export const systemClock: Clock = {
  now: () => Date.now(),
};
