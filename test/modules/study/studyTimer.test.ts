import type { EpochMs } from '@/core/types/primitives';
import {
  elapsedSec,
  formatMinutes,
  formatStopwatch,
  timerPhase,
  topicHistoryText,
} from '@/modules/study/studyTimer';

const T0 = Date.UTC(2026, 11, 7, 13, 0) as EpochMs;
const at = (ms: number) => (T0 + ms) as EpochMs;

describe('elapsedSec', () => {
  it('parado: só o acumulado', () => {
    expect(elapsedSec({ durationSec: 125, timerStartedAt: null }, at(999_999))).toBe(125);
  });

  it('rodando: acumulado + trecho em andamento, em segundos inteiros', () => {
    expect(elapsedSec({ durationSec: 60, timerStartedAt: T0 }, at(90_999))).toBe(150);
  });

  it('relógio que voltou não desconta o acumulado', () => {
    expect(elapsedSec({ durationSec: 60, timerStartedAt: T0 }, at(-30_000))).toBe(60);
  });
});

describe('timerPhase', () => {
  it.each([
    [0, null, 'idle'],
    [0, T0, 'running'],
    [30, T0, 'running'],
    [30, null, 'paused'],
  ] as const)('duração %d, início %s → %s', (durationSec, timerStartedAt, phase) => {
    expect(timerPhase({ durationSec, timerStartedAt })).toBe(phase);
  });
});

describe('formatStopwatch', () => {
  it.each([
    [0, '0:00'],
    [5, '0:05'],
    [725, '12:05'],
    [3600, '1:00:00'],
    [3723, '1:02:03'],
    [-4, '0:00'],
  ])('%d s → %s', (sec, text) => {
    expect(formatStopwatch(sec)).toBe(text);
  });
});

describe('formatMinutes', () => {
  it.each([
    [45, '45 min'],
    [60, '1 h'],
    [90, '1 h 30 min'],
    [0, '0 min'],
  ])('%d → %s', (min, text) => {
    expect(formatMinutes(min)).toBe(text);
  });
});

describe('topicHistoryText', () => {
  const now = new Date(2026, 11, 7, 10).getTime() as EpochMs;

  it('sem sessões concluídas: primeira vez', () => {
    expect(topicHistoryText({ count: 0, lastStudiedAt: null }, now)).toBe(
      'Primeira vez neste tópico.',
    );
  });

  it('singular e plural, com a data da última', () => {
    const last = new Date(2026, 11, 2, 18).getTime() as EpochMs;
    expect(topicHistoryText({ count: 1, lastStudiedAt: last }, now)).toBe(
      'Estudado 1 vez antes · última em 2 de dez.',
    );
    expect(topicHistoryText({ count: 3, lastStudiedAt: last }, now)).toBe(
      'Estudado 3 vezes antes · última em 2 de dez.',
    );
  });
});
