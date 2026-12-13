import { useCallback, useEffect, useMemo, useState } from 'react';

import type { WeekStart } from '@/core/agenda/calendar';
import { startOfWeek } from '@/core/agenda/calendar';
import type { TimeWindow } from '@/core/agenda/types';
import { useDeviceDependencies } from '@/core/database/useDeviceDependencies';
import type { EpochMs } from '@/core/types/primitives';

import type { ExerciseOverview, PersonalRecord, SessionCursor } from './exerciseHistoryRepository';
import { createExerciseHistoryRepository } from './exerciseHistoryRepository';
import { createWorkoutExerciseRepository } from './exerciseRepository';
import type { OverloadPeriod, SessionEntry, SessionSummary } from './overload';
import { periodWindow } from './overload';
import type { WorkoutExercise, WorkoutExerciseId } from './types';

export type Loadable<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly value: T }
  | { readonly status: 'error' };

const LOADING = { status: 'loading' } as const;

/**
 * Carrega `load` sempre que `key` muda (null = ainda não dá para carregar). O resultado fica
 * guardado com a chave: chave diferente = carregando, sem mostrar dado de outra escolha.
 */
function useKeyedLoad<T>(
  key: string | null,
  load: () => Promise<T>,
): { readonly state: Loadable<T>; retry(): void } {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    readonly key: string;
    readonly state: Loadable<T>;
  } | null>(null);
  const fullKey = key === null ? null : `${key}#${attempt}`;

  useEffect(() => {
    if (fullKey === null) return;
    let active = true;
    load().then(
      (value) => {
        if (active) setResult({ key: fullKey, state: { status: 'ready', value } });
      },
      () => {
        if (active) setResult({ key: fullKey, state: { status: 'error' } });
      },
    );
    return () => {
      active = false;
    };
  }, [fullKey, load]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { state: result !== null && result.key === fullKey ? result.state : LOADING, retry };
}

function useRepositories() {
  const deps = useDeviceDependencies();
  return useMemo(
    () => ({
      history: createExerciseHistoryRepository(deps),
      exercises: createWorkoutExerciseRepository(deps),
      now: () => deps.clock.now(),
    }),
    [deps],
  );
}

export interface OverviewSnapshot {
  readonly items: readonly ExerciseOverview[];
  /** Quando foi lido (datas relativas a "agora" sem chamar o relógio ao desenhar). */
  readonly loadedAt: EpochMs;
}

/** Lista "Cargas por exercício": variação nos últimos 3 meses. */
export function useExerciseOverview(weekStartsOn: WeekStart | null) {
  const { history, now } = useRepositories();
  const load = useCallback(async (): Promise<OverviewSnapshot> => {
    const loadedAt = now();
    const items = await history.overview(periodWindow(loadedAt, '3m', weekStartsOn ?? 0));
    return { items, loadedAt };
  }, [history, now, weekStartsOn]);
  return useKeyedLoad(weekStartsOn === null ? null : `overview|${weekStartsOn}`, load);
}

export interface ExerciseHeader {
  /** null = não existe ou foi excluído do catálogo. */
  readonly exercise: WorkoutExercise | null;
  readonly record: PersonalRecord | null;
  readonly loadedAt: EpochMs;
}

/** Nome e recorde de todos os tempos. */
export function useExerciseHeader(exerciseId: WorkoutExerciseId | null) {
  const { history, exercises, now } = useRepositories();
  const load = useCallback(async (): Promise<ExerciseHeader> => {
    if (exerciseId === null) return { exercise: null, record: null, loadedAt: now() };
    const exercise = await exercises.getById(exerciseId);
    const record = exercise === null ? null : await history.personalRecord(exerciseId);
    return { exercise, record, loadedAt: now() };
  }, [exerciseId, exercises, history, now]);
  return useKeyedLoad(`header|${exerciseId ?? ''}`, load);
}

export interface PeriodSnapshot {
  readonly window: TimeWindow;
  readonly thisWeekStart: EpochMs;
  /** Da mais antiga para a mais recente. */
  readonly sessions: readonly SessionSummary[];
  readonly loadedAt: EpochMs;
}

/** Sessões do período escolhido (gráfico e variação). */
export function useExercisePeriod(
  exerciseId: WorkoutExerciseId | null,
  period: OverloadPeriod,
  weekStartsOn: WeekStart | null,
) {
  const { history, now } = useRepositories();
  const load = useCallback(async (): Promise<PeriodSnapshot> => {
    const loadedAt = now();
    const week = weekStartsOn ?? 0;
    const window = periodWindow(loadedAt, period, week);
    const sessions = exerciseId === null ? [] : await history.sessionsInWindow(exerciseId, window);
    return { window, thisWeekStart: startOfWeek(loadedAt, week), sessions, loadedAt };
  }, [exerciseId, history, now, period, weekStartsOn]);
  return useKeyedLoad(
    weekStartsOn === null ? null : `period|${exerciseId ?? ''}|${period}|${weekStartsOn}`,
    load,
  );
}

export interface SessionList {
  readonly entries: readonly SessionEntry[];
  /** Ainda há sessões mais antigas para carregar. */
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  /** "Carregar mais" falhou (as já carregadas continuam). */
  readonly moreFailed: boolean;
}

/** Lista de sessões, da mais recente para a mais antiga, 20 por vez ("Carregar mais"). */
export function useExerciseSessions(exerciseId: WorkoutExerciseId | null) {
  const { history } = useRepositories();
  const loadFirst = useCallback(
    () =>
      exerciseId === null
        ? Promise.resolve({ sessions: [], next: null })
        : history.sessionsPage(exerciseId),
    [exerciseId, history],
  );
  const first = useKeyedLoad(`sessions|${exerciseId ?? ''}`, loadFirst);
  const firstPage = first.state.status === 'ready' ? first.state.value : null;

  // Páginas seguintes, guardadas junto com a primeira a que se ligam.
  const [more, setMore] = useState<{
    readonly base: object;
    readonly entries: readonly SessionEntry[];
    readonly next: SessionCursor | null;
    readonly loading: boolean;
    readonly failed: boolean;
  } | null>(null);
  const extra = more !== null && more.base === firstPage ? more : null;
  const cursor = extra !== null ? extra.next : (firstPage?.next ?? null);

  const loadMore = useCallback(() => {
    if (exerciseId === null || firstPage === null || cursor === null || extra?.loading) return;
    const base = firstPage;
    const entries = extra?.entries ?? [];
    setMore({ base, entries, next: cursor, loading: true, failed: false });
    history.sessionsPage(exerciseId, { after: cursor }).then(
      (page) =>
        setMore({
          base,
          entries: [...entries, ...page.sessions],
          next: page.next,
          loading: false,
          failed: false,
        }),
      () => setMore({ base, entries, next: cursor, loading: false, failed: true }),
    );
  }, [cursor, exerciseId, extra, firstPage, history]);

  const state: Loadable<SessionList> =
    first.state.status !== 'ready'
      ? first.state
      : {
          status: 'ready',
          value: {
            entries: [...first.state.value.sessions, ...(extra?.entries ?? [])],
            hasMore: cursor !== null,
            loadingMore: extra?.loading ?? false,
            moreFailed: extra?.failed ?? false,
          },
        };
  return { state, retry: first.retry, loadMore };
}
