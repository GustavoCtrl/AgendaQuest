import { addDays, dayWindow, startOfDay, weekWindow } from '@/core/agenda/calendar';
import { createEventRepository } from '@/core/agenda/eventRepository';
import { createEventSeriesService } from '@/core/agenda/eventSeries';
import type { EventId } from '@/core/agenda/types';
import type { SqlDatabase } from '@/core/database/driver';
import type { RepositoryDependencies } from '@/core/database/repository';
import { readBodyReading, readCharacterCondition } from '@/core/gamification/characterRepository';
import { createXpLedgerRepository } from '@/core/gamification/xpLedgerRepository';
import { createBodyMeasurementRepository } from '@/modules/health/bodyMeasurementRepository';
import { createExerciseHistoryRepository } from '@/modules/health/exerciseHistoryRepository';
import { createWorkoutExerciseRepository } from '@/modules/health/exerciseRepository';
import { periodWindow } from '@/modules/health/overload';
import type { WorkoutExerciseId } from '@/modules/health/types';
import { createWorkoutSetRepository } from '@/modules/health/workoutSetRepository';
import { seriesModuleHooks } from '@/modules/seriesHooks';
import { createFlashcardRepository } from '@/modules/study/flashcardRepository';
import { reviewCountRequests } from '@/modules/study/reviewCardCounts';
import { createReviewLogRepository } from '@/modules/study/reviewLogRepository';
import { createStudySessionRepository } from '@/modules/study/studySessionRepository';
import { createStudySubjectRepository } from '@/modules/study/subjectRepository';
import type { StudyTopicId } from '@/modules/study/types';

/** Meta do Passo 10: cada consulta das telas em menos de 50 ms no aparelho. */
export const QUERY_TARGET_MS = 50;

export interface HotQuery {
  /** Nome mostrado no teste do aparelho. */
  readonly name: string;
  readonly run: () => Promise<unknown>;
}

export interface QueryTiming {
  readonly name: string;
  readonly medianMs: number;
  readonly maxMs: number;
}

interface EventSample {
  readonly id: EventId;
  readonly startAt: number;
}

async function latestPast(
  deps: RepositoryDependencies,
  kind: string,
  extra = '',
): Promise<{ id: string; start_at: number } | null> {
  return deps.db.getFirst<{ id: string; start_at: number }>(
    `SELECT id, start_at FROM events
     WHERE deleted_at IS NULL AND kind = ? AND status = 'completed' AND start_at <= ? ${extra}
     ORDER BY start_at DESC LIMIT 1`,
    [kind, deps.clock.now()],
  );
}

/**
 * As consultas que as telas fazem o tempo todo, pelos repositórios de verdade (o mesmo SQL do
 * app), sobre os dados já gravados. Os exemplos (o treino mais recente, etc.) são escolhidos aqui,
 * fora da medição.
 */
export async function prepareHotQueries(
  deps: RepositoryDependencies & { readonly db: SqlDatabase },
): Promise<HotQuery[]> {
  const now = deps.clock.now();
  const events = createEventRepository(deps);
  const series = createEventSeriesService(deps, seriesModuleHooks);
  const sets = createWorkoutSetRepository(deps);
  const body = createBodyMeasurementRepository(deps);
  const sessions = createStudySessionRepository(deps);
  const exercises = createWorkoutExerciseRepository(deps);
  const subjects = createStudySubjectRepository(deps);
  const history = createExerciseHistoryRepository(deps);
  const flashcards = createFlashcardRepository(deps);
  const reviewLogs = createReviewLogRepository(deps);
  const ledger = createXpLedgerRepository(deps);

  const workoutRow = await latestPast(deps, 'workout');
  const bodyRow = await latestPast(deps, 'body_check');
  const studyRow = await latestPast(deps, 'study_block');
  if (workoutRow === null || bodyRow === null || studyRow === null) {
    throw new Error('the database has no completed workout, body check or study block');
  }
  const workout: EventSample = { id: workoutRow.id as EventId, startAt: workoutRow.start_at };
  const bodyCheck: EventSample = { id: bodyRow.id as EventId, startAt: bodyRow.start_at };
  const exerciseRow = await deps.db.getFirst<{ exercise_id: string }>(
    'SELECT exercise_id FROM workout_sets WHERE event_id = ? AND deleted_at IS NULL LIMIT 1',
    [workout.id],
  );
  const topicRow = await deps.db.getFirst<{ topic_id: string }>(
    'SELECT topic_id FROM study_sessions WHERE event_id = ? AND topic_id IS NOT NULL',
    [studyRow.id],
  );
  if (exerciseRow === null || topicRow === null) {
    throw new Error('the sample workout or study block has no data');
  }
  const exerciseId = exerciseRow.exercise_id as WorkoutExerciseId;
  const topicId = topicRow.topic_id as StudyTopicId;
  const thisWeek = weekWindow(now, 0);
  const weekEvents = await events.listInWindow(thisWeek);
  const weekIds = weekEvents.map((event) => event.id);
  const weekReviews = reviewCountRequests(weekEvents, now);
  // Página do histórico de 1 ano atrás: o cursor é o treino mais recente daquela época.
  const yearAgo = await deps.db.getFirst<{ id: string; start_at: number }>(
    `SELECT e.id, e.start_at FROM events e
     WHERE e.deleted_at IS NULL AND e.module_type = 'health' AND e.kind = 'workout'
       AND e.start_at <= ?
       AND EXISTS (SELECT 1 FROM workout_sets s
                   WHERE s.event_id = e.id AND s.exercise_id = ? AND s.deleted_at IS NULL)
     ORDER BY e.start_at DESC LIMIT 1`,
    [addDays(now, -365), exerciseId],
  );
  if (yearAgo === null) throw new Error('the sample exercise has no history from a year ago');
  const yearAgoCursor = { startAt: yearAgo.start_at, eventId: yearAgo.id as EventId };
  // A revisão pendente do tópico e a última concluída (com respostas).
  const pending = await sessions.pendingReview(topicId);
  const pendingEvent = pending === null ? null : await events.getById(pending.eventId);
  const pendingSession = pending === null ? null : await sessions.getByEventId(pending.eventId);
  const lastReview = await latestPast(deps, 'review');
  const lastReviewSession =
    lastReview === null ? null : await sessions.getByEventId(lastReview.id as EventId);
  if (pendingEvent === null || pendingSession === null || lastReviewSession === null) {
    throw new Error('the sample topic has no pending or completed review');
  }
  const reviewDayEnd = addDays(startOfDay(pendingEvent.startAt), 1);

  return [
    // Piso: o custo fixo de uma ida e volta ao banco, sem trabalho de SQL. As outras somam a isso
    // uma vez por comando que fazem.
    { name: 'Banco: consulta vazia (custo fixo)', run: () => deps.db.getFirst('SELECT 1 AS one') },
    { name: 'Agenda: hoje', run: () => events.listInWindow(dayWindow(now)) },
    { name: 'Agenda: semana', run: () => events.listInWindow(thisWeek) },
    {
      name: 'Agenda: semana de 1 ano atrás',
      run: () => events.listInWindow(weekWindow(addDays(now, -365), 0)),
    },
    // A agenda confere o horizonte das repetições a cada semana mostrada.
    {
      name: 'Séries: conferir repetições',
      run: () => series.materializeUntil(thisWeek.end),
    },
    {
      name: 'Séries: repetições com registros (semana)',
      run: () => seriesModuleHooks.hasData(deps.db, weekIds),
    },
    {
      name: 'Treino: última sessão do exercício',
      run: () => sets.lastSession(exerciseId, workout),
    },
    { name: 'Treino: séries do treino', run: () => sets.listForEvent(workout.id) },
    { name: 'Treino: lista de exercícios', run: () => exercises.list() },
    {
      name: 'Cargas: exercícios com variação (3 meses)',
      run: () => history.overview(periodWindow(now, '3m', 0)),
    },
    { name: 'Cargas: sessões do exercício (página)', run: () => history.sessionsPage(exerciseId) },
    {
      name: 'Cargas: sessões de 1 ano atrás (página)',
      run: () => history.sessionsPage(exerciseId, { after: yearAgoCursor }),
    },
    {
      name: 'Cargas: gráfico de 1 ano',
      run: () => history.sessionsInWindow(exerciseId, periodWindow(now, '1y', 0)),
    },
    { name: 'Cargas: recorde do exercício', run: () => history.personalRecord(exerciseId) },
    { name: 'Medidas: histórico (5 por medida)', run: () => body.history(bodyCheck, 5) },
    {
      name: 'Estudo: histórico do tópico',
      run: () => sessions.topicHistory(topicId, studyRow.id as EventId),
    },
    { name: 'Estudo: lista de disciplinas', run: () => subjects.list() },
    {
      name: 'Revisões: cards da revisão',
      run: () => flashcards.dueForReview(topicId, reviewDayEnd, pendingSession.id),
    },
    {
      name: 'Revisões: cards errados a rever',
      run: () => flashcards.retryForReview(lastReviewSession.id),
    },
    {
      name: 'Revisões: acertos da revisão',
      run: () => reviewLogs.tally(lastReviewSession.id),
    },
    { name: 'Revisões: próxima data do tópico', run: () => flashcards.earliestDue(topicId) },
    { name: 'Revisões: revisão pendente do tópico', run: () => sessions.pendingReview(topicId) },
    { name: 'Revisões: cards do tópico (página)', run: () => flashcards.topicPage(topicId) },
    {
      name: 'Revisões: cards por revisão (agenda da semana)',
      run: () => flashcards.dueCounts(weekReviews),
    },
    // Lidas a cada vez que a Agenda ou a Evolução aparece.
    { name: 'Personagem: estado (7 dias)', run: () => readCharacterCondition(deps.db, now) },
    { name: 'Personagem: peso e cintura recentes', run: () => readBodyReading(deps.db) },
    { name: 'Personagem: últimos ganhos', run: () => ledger.recent(40) },
  ];
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const value =
    sorted.length % 2 === 1
      ? sorted[middle]
      : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
  return value ?? 0;
}

/** Uma rodada de aquecimento e depois `runs` medições de cada consulta, uma por vez. */
export async function measureHotQueries(
  queries: readonly HotQuery[],
  runs = 7,
): Promise<QueryTiming[]> {
  const timings: QueryTiming[] = [];
  for (const query of queries) {
    await query.run();
    const samples: number[] = [];
    for (let index = 0; index < runs; index += 1) {
      const start = performance.now();
      await query.run();
      samples.push(performance.now() - start);
    }
    timings.push({ name: query.name, medianMs: median(samples), maxMs: Math.max(...samples) });
  }
  return timings;
}
