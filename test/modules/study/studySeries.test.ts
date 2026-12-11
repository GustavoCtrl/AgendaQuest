import type { EventRepository } from '@/core/agenda/eventRepository';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { EventSeriesService } from '@/core/agenda/eventSeries';
import { createEventSeriesService } from '@/core/agenda/eventSeries';
import type { RecurrenceRule } from '@/core/agenda/recurrence';
import type { AgendaEvent } from '@/core/agenda/types';
import { isAppError } from '@/core/errors';
import type { EpochMs } from '@/core/types/primitives';
import { createBodyMeasurementRepository } from '@/modules/health/bodyMeasurementRepository';
import { createWorkoutExerciseRepository } from '@/modules/health/exerciseRepository';
import { createWorkoutSetRepository } from '@/modules/health/workoutSetRepository';
import { seriesModuleHooks } from '@/modules/seriesHooks';
import { EMPTY_CAPTURE } from '@/modules/study/studyCapture';
import type { StudyBlockService } from '@/modules/study/studyBlocks';
import { createStudyBlockService } from '@/modules/study/studyBlocks';
import { studyEventsWithData } from '@/modules/study/studySeries';
import { createStudySessionRepository } from '@/modules/study/studySessionRepository';
import { createStudySubjectRepository } from '@/modules/study/subjectRepository';
import { createStudyTopicRepository } from '@/modules/study/topicRepository';
import type { StudyTopic } from '@/modules/study/types';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness, rejectionOf } from '../../support/repositoryHarness';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

let harness: RepositoryHarness;
let blocks: StudyBlockService;
let series: EventSeriesService;
let events: EventRepository;
let limits: StudyTopic;
let derivatives: StudyTopic;

beforeEach(async () => {
  harness = await createRepositoryHarness();
  // Relógio do harness: domingo, 6/12/2026, 09:00 em São Paulo.
  const deps = { ...harness.deps, db: harness.handle.db };
  blocks = createStudyBlockService(deps, seriesModuleHooks);
  series = createEventSeriesService(deps, seriesModuleHooks);
  events = createEventRepository(harness.deps);
  const topics = createStudyTopicRepository(harness.deps);
  const calculus = await createStudySubjectRepository(harness.deps).create({ name: 'Cálculo' });
  limits = await topics.create({ subjectId: calculus.id, title: 'Limites' });
  derivatives = await topics.create({ subjectId: calculus.id, title: 'Derivadas' });
});
afterEach(() => harness.close());

function local(year: number, month: number, day: number, hour = 0): EpochMs {
  return new Date(year, month - 1, day, hour).getTime();
}

/** Toda segunda e quarta às 19h, 6 vezes: 7, 9, 14, 16, 21 e 23/12. */
const SIX_MON_WED: RecurrenceRule = {
  frequency: 'weekly',
  weekdays: [1, 3],
  end: { kind: 'count', count: 6 },
};

function fields(title = 'Cálculo — Limites') {
  const startAt = local(2026, 12, 7, 19);
  return { title, notes: null, startAt, endAt: startAt + HOUR };
}

async function occurrences(): Promise<AgendaEvent[]> {
  return events.listInWindow({ start: 0, end: local(2030, 1, 1) });
}

/** Título e tópico da sessão de cada bloco, em ordem. */
async function topicsByBlock(): Promise<string[]> {
  const sessions = createStudySessionRepository(harness.deps);
  const result: string[] = [];
  for (const event of await occurrences()) {
    const session = await sessions.getByEventId(event.id);
    const topic =
      session?.topicId === limits.id
        ? 'Limites'
        : session?.topicId === derivatives.id
          ? 'Derivadas'
          : String(session?.topicId);
    result.push(`${new Date(event.startAt).getDate()} ${topic}`);
  }
  return result;
}

describe('createSeries', () => {
  it('cada repetição nasce com a sua sessão, no tópico da série', async () => {
    const first = await blocks.createSeries(fields(), SIX_MON_WED, limits.id);
    expect(first).toMatchObject({ moduleType: 'study', kind: 'study_block' });
    expect(await topicsByBlock()).toEqual([
      '7 Limites',
      '9 Limites',
      '14 Limites',
      '16 Limites',
      '21 Limites',
      '23 Limites',
    ]);
    expect(
      await harness.handle.db.getFirst('SELECT topic_id FROM study_series WHERE series_id = ?', [
        first.occurrence!.seriesId,
      ]),
    ).toEqual({ topic_id: limits.id });
  });

  it('repetições criadas depois (horizonte andando) também ganham sessão', async () => {
    await blocks.createSeries(
      fields(),
      { frequency: 'weekly', weekdays: [1], end: { kind: 'never' } },
      limits.id,
    );
    const before = (await occurrences()).length;
    // 3 semanas depois o horizonte vai do fim de 1/2 ao de 21/2: segundas 8 e 15/2.
    harness.clock.advance(21 * DAY);
    expect(await series.materializeUntil()).toBe(2);
    const all = await topicsByBlock();
    expect(all).toHaveLength(before + 2);
    expect(all.every((line) => line.endsWith('Limites'))).toBe(true);
  });

  it('tópico excluído depois: as repetições novas ainda ganham sessão (com o tópico antigo)', async () => {
    await blocks.createSeries(
      fields(),
      { frequency: 'weekly', weekdays: [1], end: { kind: 'never' } },
      limits.id,
    );
    await harness.handle.db.run('UPDATE study_topics SET deleted_at = 1 WHERE id = ?', [limits.id]);
    // 3 semanas depois o horizonte vai do fim de 1/2 ao de 21/2: segundas 8 e 15/2.
    harness.clock.advance(21 * DAY);
    expect(await series.materializeUntil()).toBe(2);
    expect((await topicsByBlock()).every((line) => line.endsWith('Limites'))).toBe(true);
  });

  it('tópico inexistente: ValidationError e nada gravado', async () => {
    await harness.handle.db.run('UPDATE study_topics SET deleted_at = 1 WHERE id = ?', [limits.id]);
    const error = await rejectionOf(blocks.createSeries(fields(), SIX_MON_WED, limits.id));
    expect(isAppError(error, 'validation')).toBe(true);
    expect(await occurrences()).toEqual([]);
    expect(await harness.handle.db.getFirst('SELECT count(*) AS n FROM event_series')).toEqual({
      n: 0,
    });
  });
});

describe('updateOccurrence', () => {
  it('só este: troca o tópico só deste bloco, que vira exceção', async () => {
    await blocks.createSeries(fields(), SIX_MON_WED, limits.id);
    const all = await occurrences();
    const updated = await blocks.updateOccurrence(
      all[2]!.id,
      {},
      SIX_MON_WED,
      derivatives.id,
      'this',
    );
    expect(updated?.occurrence?.exception).toBe(true);
    expect(await topicsByBlock()).toEqual([
      '7 Limites',
      '9 Limites',
      '14 Derivadas',
      '16 Limites',
      '21 Limites',
      '23 Limites',
    ]);
  });

  it('este e os próximos: tópico novo daqui em diante; bloco já estudado fica como está', async () => {
    await blocks.createSeries(fields(), SIX_MON_WED, limits.id);
    const all = await occurrences();
    // 16/12 já tem tempo estudado: não muda de tópico nem sai da agenda.
    await blocks.startTimer(all[3]!.id);
    harness.clock.advance(60_000);
    await blocks.pauseTimer(all[3]!.id);

    const updated = await blocks.updateOccurrence(
      all[2]!.id,
      { title: 'Cálculo — Derivadas' },
      { ...SIX_MON_WED, end: { kind: 'count', count: 4 } },
      derivatives.id,
      'following',
    );
    expect(updated).toMatchObject({ id: all[2]!.id, title: 'Cálculo — Derivadas' });
    expect(await topicsByBlock()).toEqual([
      '7 Limites',
      '9 Limites',
      '14 Derivadas',
      '16 Limites',
      '21 Derivadas',
      '23 Derivadas',
    ]);
    expect(
      await harness.handle.db.getFirst('SELECT topic_id FROM study_series WHERE series_id = ?', [
        updated!.occurrence!.seriesId,
      ]),
    ).toEqual({ topic_id: derivatives.id });
  });

  it('bloco concluído: trocar o tópico é recusado e nada muda', async () => {
    await blocks.createSeries(fields(), SIX_MON_WED, limits.id);
    const all = await occurrences();
    await blocks.conclude(all[0]!.id, {
      ...EMPTY_CAPTURE,
      blankSummary: 'Resumo',
      feynmanExplanation: 'Explicação',
    });
    const error = await rejectionOf(
      blocks.updateOccurrence(all[0]!.id, { title: 'X' }, SIX_MON_WED, derivatives.id, 'following'),
    );
    expect(isAppError(error, 'validation')).toBe(true);
    expect((await occurrences()).map((event) => event.title)).toEqual(
      Array(6).fill('Cálculo — Limites'),
    );
  });
});

describe('registros que seguram a repetição', () => {
  it('estudo: cronômetro, conclusão ou texto escrito contam; rascunho vazio não', async () => {
    await blocks.createSeries(fields(), SIX_MON_WED, limits.id);
    const [timed, written, empty, untouched] = await occurrences();
    await blocks.startTimer(timed!.id);
    harness.clock.advance(60_000);
    await blocks.pauseTimer(timed!.id);
    await blocks.saveDraft(written!.id, { ...EMPTY_CAPTURE, feynmanExplanation: 'Ideia' });
    await blocks.saveDraft(empty!.id, { ...EMPTY_CAPTURE, blankSummary: '   ' });

    const found = await studyEventsWithData(harness.handle.db, [
      timed!.id,
      written!.id,
      empty!.id,
      untouched!.id,
    ]);
    expect([...found].sort()).toEqual([timed!.id, written!.id].sort());
  });

  it('treino: séries registradas (não excluídas) contam', async () => {
    const sets = createWorkoutSetRepository(harness.deps);
    const squat = await createWorkoutExerciseRepository(harness.deps).create({
      name: 'Agachamento',
    });
    const workout = (title: string) =>
      events.create({
        moduleType: 'health',
        kind: 'workout',
        title,
        startAt: local(2026, 12, 7, 7),
        endAt: local(2026, 12, 7, 8),
      });
    const [logged, removed, empty] = [await workout('A'), await workout('B'), await workout('C')];
    await sets.add({ eventId: logged.id, exerciseId: squat.id, weightKg: 60, reps: 10, rir: null });
    const gone = await sets.add({
      eventId: removed.id,
      exerciseId: squat.id,
      weightKg: 60,
      reps: 10,
      rir: null,
    });
    await sets.softDelete(gone.id);

    const found = await seriesModuleHooks.hasData(harness.handle.db, [
      logged.id,
      removed.id,
      empty.id,
    ]);
    expect([...found]).toEqual([logged.id]);
  });

  it('os três módulos juntos: um comando só, ids sem repetir', async () => {
    await blocks.createSeries(fields(), SIX_MON_WED, limits.id);
    const [timed, untouched] = await occurrences();
    await blocks.startTimer(timed!.id);
    const event = (kind: 'workout' | 'body_check', title: string) =>
      events.create({
        moduleType: 'health',
        kind,
        title,
        startAt: local(2026, 12, 7, 7),
        endAt: local(2026, 12, 7, 8),
      });
    const workout = await event('workout', 'Treino');
    const bodyCheck = await event('body_check', 'Medidas');
    const squat = await createWorkoutExerciseRepository(harness.deps).create({
      name: 'Agachamento',
    });
    await createWorkoutSetRepository(harness.deps).add({
      eventId: workout.id,
      exerciseId: squat.id,
      weightKg: 60,
      reps: 10,
      rir: null,
    });
    await createBodyMeasurementRepository(harness.deps).set(bodyCheck.id, 'waist_cm', 82);

    const before = harness.recorder.queries.length;
    const ids = [timed!.id, untouched!.id, workout.id, bodyCheck.id];
    const found = await seriesModuleHooks.hasData(harness.recorder, ids);
    expect([...found].sort()).toEqual([timed!.id, workout.id, bodyCheck.id].sort());
    const queries = harness.recorder.queries.slice(before);
    expect(queries).toHaveLength(1);
    expect(queries[0]?.params).toEqual(ids);

    expect(await seriesModuleHooks.hasData(harness.recorder, [])).toEqual(new Set());
    expect(harness.recorder.queries).toHaveLength(before + 1);
  });
});
