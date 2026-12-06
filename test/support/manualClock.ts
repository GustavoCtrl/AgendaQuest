import type { Clock } from '@/core/time/clock';
import type { EpochMs } from '@/core/types/primitives';

/** Relógio controlado pelo teste: o tempo só muda via set/advance. */
export interface ManualClock extends Clock {
  set(ms: EpochMs): void;
  advance(ms: number): void;
}

export function createManualClock(start: EpochMs = Date.UTC(2026, 11, 6, 12, 0)): ManualClock {
  let current = start;
  return {
    now: () => current,
    set: (ms) => {
      current = ms;
    },
    advance: (ms) => {
      current += ms;
    },
  };
}
