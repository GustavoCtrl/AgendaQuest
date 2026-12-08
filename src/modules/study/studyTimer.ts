import { formatShortDate } from '@/core/agenda/format';
import type { EpochMs } from '@/core/types/primitives';

import type { StudySession } from './types';

const MS_PER_SEC = 1000;

/**
 * Segundos estudados até `now`: o acumulado das pausas mais o trecho em andamento. Tudo vem de
 * instantes gravados, então o tempo continua certo depois de fechar o app. Relógio que voltou
 * (fuso, ajuste manual) não desconta tempo: o trecho em andamento fica em zero.
 */
export function elapsedSec(
  session: Pick<StudySession, 'durationSec' | 'timerStartedAt'>,
  now: EpochMs,
): number {
  if (session.timerStartedAt === null) return session.durationSec;
  return session.durationSec + Math.max(0, Math.floor((now - session.timerStartedAt) / MS_PER_SEC));
}

/** idle = nunca iniciado; running = contando; paused = parado com tempo acumulado. */
export type TimerPhase = 'idle' | 'running' | 'paused';

export function timerPhase(
  session: Pick<StudySession, 'durationSec' | 'timerStartedAt'>,
): TimerPhase {
  if (session.timerStartedAt !== null) return 'running';
  return session.durationSec > 0 ? 'paused' : 'idle';
}

/** Botão do cronômetro em cada fase. */
export const TIMER_BUTTON_LABEL: Readonly<Record<TimerPhase, string>> = {
  idle: 'Iniciar',
  running: 'Pausar',
  paused: 'Retomar',
};

/** "0:00", "12:05", "1:02:03" (cronômetro). */
export function formatStopwatch(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const hours = Math.floor(sec / 3600);
  const minutes = Math.floor((sec % 3600) / 60);
  const seconds = String(sec % 60).padStart(2, '0');
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${minutes}:${seconds}`;
}

/** Sessões concluídas do mesmo tópico (sem contar este bloco). */
export interface TopicHistory {
  readonly count: number;
  /** null quando count = 0. */
  readonly lastStudiedAt: EpochMs | null;
}

/**
 * Histórico leve do tópico: só quantas vezes e quando foi a última. Nunca os resumos anteriores,
 * que entregariam a resposta do Resumo em Branco.
 */
export function topicHistoryText(history: TopicHistory, now: EpochMs): string {
  if (history.count === 0 || history.lastStudiedAt === null) return 'Primeira vez neste tópico.';
  const times = history.count === 1 ? '1 vez' : `${history.count} vezes`;
  return `Estudado ${times} antes · última em ${formatShortDate(history.lastStudiedAt, now)}`;
}

/** Duração planejada: "45 min", "1 h", "1 h 30 min". */
export function formatMinutes(totalMin: number): string {
  const min = Math.max(0, Math.round(totalMin));
  const hours = Math.floor(min / 60);
  const rest = min % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
