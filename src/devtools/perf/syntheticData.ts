import { addDays, startOfDay } from '@/core/agenda/calendar';
import { createEventRepository } from '@/core/agenda/eventRepository';
import type { NewEventInput } from '@/core/agenda/eventRepository';
import { createEventSeriesService } from '@/core/agenda/eventSeries';
import type { RecurrenceRule, Weekday } from '@/core/agenda/recurrence';
import type { EventId } from '@/core/agenda/types';
import type { SqlDatabase } from '@/core/database/driver';
import type { RepositoryDependencies } from '@/core/database/repository';
import { createUuidV7Generator } from '@/core/ids/uuidv7';
import type { Clock } from '@/core/time/clock';
import type { EpochMs } from '@/core/types/primitives';
import { createBodyMeasurementRepository } from '@/modules/health/bodyMeasurementRepository';
import { createWorkoutExerciseRepository } from '@/modules/health/exerciseRepository';
import type { BodyMetric, WorkoutExerciseId } from '@/modules/health/types';
import { seriesModuleHooks } from '@/modules/seriesHooks';
import { attachStudySeries } from '@/modules/study/studySeries';
import { createStudySubjectRepository } from '@/modules/study/subjectRepository';
import { createStudyTopicRepository } from '@/modules/study/topicRepository';
import type { StudyTopicId } from '@/modules/study/types';

/**
 * Dados sintéticos de 2 anos de uso para medir desempenho (Passo 10c). Só para testes e para o
 * teste de desempenho do aparelho, sempre num banco descartável: NUNCA no banco do usuário.
 *
 * Volume (decisão do Passo 10): ~6 eventos por dia, treino e estudo 4x por semana, medidas todo
 * mês, mais 8 semanas de repetições futuras (como o app mantém). As repetições são criadas pelo
 * serviço de séries de verdade; os eventos avulsos, pelo repositório; o resultado dos eventos
 * passados (concluído/pulado, séries de treino, sessões de estudo) é gravado direto em SQL.
 * Determinístico: a mesma semente e o mesmo `now` geram os mesmos dados.
 */
export interface SyntheticDataOptions {
  /** "Hoje" dos dados: o passado vai até aqui; as repetições seguem 8 semanas à frente. */
  readonly now: EpochMs;
  /** Padrão 2. */
  readonly years?: number;
  /** Padrão 1. */
  readonly seed?: number;
}

export interface SyntheticDataSummary {
  readonly events: number;
  readonly workoutSets: number;
  readonly studySessions: number;
  readonly measurements: number;
  readonly durationMs: number;
}

/** PRNG pequeno e determinístico (mulberry32). Nada aqui é segredo. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Relógio parado em `now`: os dados (e as consultas medidas depois) não dependem da hora real. */
export function fixedClock(now: EpochMs): Clock {
  return { now: () => now };
}

/** Dependências de repositório para o banco descartável, com IDs determinísticos. */
export function syntheticDeps(
  db: SqlDatabase,
  now: EpochMs,
  seed = 1,
): RepositoryDependencies & { readonly db: SqlDatabase } {
  const clock = fixedClock(now);
  const random = seededRandom(seed ^ 0x5eed);
  const ids = createUuidV7Generator({
    clock,
    randomBytes: (length) => Uint8Array.from({ length }, () => Math.floor(random() * 256)),
  });
  return { db, clock, ids };
}

const EXERCISES = [
  // Treino A
  { name: 'Supino reto', group: 'Peito', baseKg: 50 },
  { name: 'Supino inclinado', group: 'Peito', baseKg: 40 },
  { name: 'Desenvolvimento', group: 'Ombros', baseKg: 25 },
  { name: 'Elevação lateral', group: 'Ombros', baseKg: 8 },
  { name: 'Tríceps corda', group: 'Tríceps', baseKg: 20 },
  { name: 'Mergulho', group: 'Tríceps', baseKg: 0 },
  // Treino B
  { name: 'Agachamento', group: 'Pernas', baseKg: 60 },
  { name: 'Leg press', group: 'Pernas', baseKg: 120 },
  { name: 'Remada curvada', group: 'Costas', baseKg: 45 },
  { name: 'Puxada frente', group: 'Costas', baseKg: 45 },
  { name: 'Rosca direta', group: 'Bíceps', baseKg: 14 },
  { name: 'Panturrilha em pé', group: 'Pernas', baseKg: 40 },
] as const;
const EXERCISES_PER_WORKOUT = 6;
const SETS_PER_EXERCISE = 3;

const SUBJECTS = [
  { name: 'Cálculo', topics: ['Limites', 'Derivadas', 'Integrais', 'Séries', 'EDOs'] },
  { name: 'Inglês', topics: ['Phrasal verbs', 'Listening', 'Writing', 'Pronúncia', 'Leitura'] },
  { name: 'Programação', topics: ['TypeScript', 'SQL', 'Algoritmos', 'Redes', 'Testes'] },
] as const;

const GENERAL_TITLES = [
  'Reunião de equipe',
  'Responder e-mails',
  'Almoço',
  'Mercado',
  'Ligar para a família',
  'Leitura',
  'Revisar planejamento',
  'Consulta',
  'Caminhada',
  'Projeto pessoal',
] as const;

/** Metas de 2 anos: começo → fim, com ruído de medição. */
const BODY_TRENDS: Record<BodyMetric, readonly [number, number]> = {
  weight_kg: [84, 77],
  chest_cm: [100, 103],
  waist_cm: [92, 84],
  hip_cm: [102, 98],
  biceps_cm: [33, 35.5],
  thigh_cm: [58, 60],
  calf_cm: [37, 38],
};

const SUMMARY_TEXT =
  'Resumo do que lembrei sem consultar: o conceito principal, dois exemplos resolvidos e a dúvida ' +
  'que ficou para a próxima revisão. Ligação com o assunto anterior e onde a regra deixa de valer. ';

const MINUTE = 60 * 1000;

function pick<T>(items: readonly T[], random: () => number): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error('pick from an empty list');
  return item;
}

/** Primeiro dia ≥ `from` com o dia da semana pedido, na hora pedida (horário local). */
function firstWeekdayAt(from: EpochMs, weekday: Weekday, hour: number, minute = 0): EpochMs {
  let day = startOfDay(from);
  while (new Date(day).getDay() !== weekday) day = addDays(day, 1);
  const date = new Date(day);
  date.setHours(hour, minute, 0, 0);
  return date.getTime();
}

function atTime(day: EpochMs, hour: number, minute = 0): EpochMs {
  const date = new Date(day);
  date.setHours(hour, minute, 0, 0);
  return date.getTime();
}

function weekly(weekdays: readonly Weekday[]): RecurrenceRule {
  return { frequency: 'weekly', weekdays, end: { kind: 'never' } };
}

const NEVER_ENDS = { kind: 'never' } as const;

export async function generateSyntheticData(
  db: SqlDatabase,
  options: SyntheticDataOptions,
): Promise<SyntheticDataSummary> {
  const startedAt = Date.now();
  const { now } = options;
  const seed = options.seed ?? 1;
  const random = seededRandom(seed);
  const deps = syntheticDeps(db, now, seed);
  const firstDay = startOfDay(addDays(now, -Math.round(365 * (options.years ?? 2))));

  // Catálogo: exercícios, disciplinas e tópicos.
  const { exerciseIds, topicIds } = await db.transaction(async (tx) => {
    const scoped = { ...deps, db: tx };
    const exercises = createWorkoutExerciseRepository(scoped);
    const subjects = createStudySubjectRepository(scoped);
    const topics = createStudyTopicRepository(scoped);
    const exerciseIdList: WorkoutExerciseId[] = [];
    for (const exercise of EXERCISES) {
      const created = await exercises.create({ name: exercise.name, muscleGroup: exercise.group });
      exerciseIdList.push(created.id);
    }
    const topicIdList: StudyTopicId[] = [];
    for (const subject of SUBJECTS) {
      const createdSubject = await subjects.create({ name: subject.name });
      for (const title of subject.topics) {
        const topic = await topics.create({ subjectId: createdSubject.id, title });
        topicIdList.push(topic.id);
      }
    }
    return { exerciseIds: exerciseIdList, topicIds: topicIdList };
  });

  // Séries de verdade: treino e estudo 4x por semana, medidas todo mês, um compromisso diário.
  const series = createEventSeriesService(deps, seriesModuleHooks);
  const seriesToCreate: {
    readonly input: NewEventInput;
    readonly rule: RecurrenceRule;
    readonly topicId?: StudyTopicId;
  }[] = [];
  const addSeries = (
    input: Omit<NewEventInput, 'startAt' | 'endAt'> & { readonly durationMin: number },
    firstStart: EpochMs,
    rule: RecurrenceRule,
    topicId?: StudyTopicId,
  ) => {
    const { durationMin, ...rest } = input;
    seriesToCreate.push({
      input: {
        ...rest,
        startAt: firstStart,
        endAt: firstStart + durationMin * MINUTE,
      } as NewEventInput,
      rule,
      topicId,
    });
  };
  addSeries(
    { moduleType: 'health', kind: 'workout', title: 'Treino A', durationMin: 60 },
    firstWeekdayAt(firstDay, 1, 7),
    weekly([1, 4]),
  );
  addSeries(
    { moduleType: 'health', kind: 'workout', title: 'Treino B', durationMin: 60 },
    firstWeekdayAt(firstDay, 2, 7),
    weekly([2, 5]),
  );
  const [topicA, topicB] = topicIds;
  if (topicA === undefined || topicB === undefined) throw new Error('topics were not created');
  addSeries(
    { moduleType: 'study', kind: 'study_block', title: 'Estudo: Derivadas', durationMin: 50 },
    firstWeekdayAt(firstDay, 1, 19),
    weekly([1, 3]),
    topicA,
  );
  addSeries(
    { moduleType: 'study', kind: 'study_block', title: 'Estudo: Phrasal verbs', durationMin: 50 },
    firstWeekdayAt(firstDay, 2, 19),
    weekly([2, 4]),
    topicB,
  );
  addSeries(
    { moduleType: 'health', kind: 'body_check', title: 'Medidas corporais', durationMin: 15 },
    atTime(firstDay, 8),
    { frequency: 'monthly', weekdays: [], end: NEVER_ENDS },
  );
  addSeries(
    { moduleType: 'general', kind: 'generic', title: 'Planejar o dia', durationMin: 15 },
    atTime(firstDay, 6, 30),
    { frequency: 'daily', weekdays: [], end: NEVER_ENDS },
  );
  for (const { input, rule, topicId } of seriesToCreate) {
    await series.create(
      input,
      rule,
      topicId === undefined
        ? undefined
        : (attachDeps, created) => attachStudySeries(attachDeps, created.id, topicId),
    );
  }
  await series.materializeUntil();

  // Eventos avulsos: 3 a 5 por dia, até o fim do horizonte das repetições.
  const lastDay = addDays(startOfDay(now), 8 * 7);
  await db.transaction(async (tx) => {
    const events = createEventRepository({ ...deps, db: tx });
    for (let day = firstDay; day <= lastDay; day = addDays(day, 1)) {
      const count = 3 + Math.floor(random() * 3);
      for (let index = 0; index < count; index += 1) {
        const start = atTime(day, 9 + Math.floor(random() * 12), random() < 0.5 ? 0 : 30);
        const durationMin = pick([30, 60, 90], random);
        await events.create({
          moduleType: 'general',
          kind: 'generic',
          title: pick(GENERAL_TITLES, random),
          startAt: start,
          endAt: start + durationMin * MINUTE,
        });
      }
    }
  });

  // Passado: concluído (85%), pulado (8%) ou esquecido; registros dos concluídos.
  await db.transaction(async (tx) => {
    const scoped = { ...deps, db: tx };
    const body = createBodyMeasurementRepository(scoped);
    const past = await tx.getAll<{
      id: string;
      kind: string;
      title: string;
      start_at: number;
      end_at: number;
    }>(
      `SELECT id, kind, title, start_at, end_at FROM events
       WHERE deleted_at IS NULL AND end_at <= ? ORDER BY start_at, id`,
      [now],
    );
    const span = Math.max(1, now - firstDay);
    for (const event of past) {
      const roll = random();
      if (roll >= 0.93) continue;
      if (roll >= 0.85) {
        await tx.run(`UPDATE events SET status = 'skipped', updated_at = ? WHERE id = ?`, [
          event.end_at,
          event.id,
        ]);
        continue;
      }
      await tx.run(
        `UPDATE events SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?`,
        [event.end_at, event.end_at, event.id],
      );
      const progress = (event.start_at - firstDay) / span; // 0 → 1 ao longo dos 2 anos

      if (event.kind === 'workout') {
        const offset = event.title === 'Treino A' ? 0 : EXERCISES_PER_WORKOUT;
        for (let slot = 0; slot < EXERCISES_PER_WORKOUT; slot += 1) {
          const exercise = EXERCISES[offset + slot];
          const exerciseId = exerciseIds[offset + slot];
          if (exercise === undefined || exerciseId === undefined) continue;
          const weight = Math.round((exercise.baseKg * (1 + 0.3 * progress)) / 2.5) * 2.5;
          for (let set = 1; set <= SETS_PER_EXERCISE; set += 1) {
            const performedAt = event.start_at + (slot * SETS_PER_EXERCISE + set) * 3 * MINUTE;
            await tx.run(
              `INSERT INTO workout_sets (id, event_id, exercise_id, set_index, weight_kg, reps, rir,
                 note, performed_at, created_at, updated_at, deleted_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, NULL)`,
              [
                deps.ids.newId(),
                event.id,
                exerciseId,
                set,
                weight,
                8 + Math.floor(random() * 5),
                1 + Math.floor(random() * 3),
                performedAt,
                performedAt,
                performedAt,
              ],
            );
          }
        }
      } else if (event.kind === 'study_block') {
        const session = await tx.getFirst<{ id: string }>(
          'SELECT id FROM study_sessions WHERE event_id = ?',
          [event.id],
        );
        if (session === null) continue;
        await tx.run(
          `UPDATE study_sessions SET duration_sec = ?, self_rating = ?, studied_at = ?,
             updated_at = ? WHERE id = ?`,
          [
            2400 + Math.floor(random() * 1200),
            1 + Math.floor(random() * 4),
            event.end_at,
            event.end_at,
            session.id,
          ],
        );
        await tx.run(
          `INSERT INTO study_session_contents (session_id, blank_summary, feynman_explanation,
             anchor_looks_like, anchor_why_exists, anchor_where_breaks, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            session.id,
            SUMMARY_TEXT.repeat(3),
            SUMMARY_TEXT.repeat(2),
            'Parece com o assunto da semana passada.',
            'Existe para simplificar o caso geral.',
            'Quebra quando a hipótese principal não vale.',
            event.end_at,
          ],
        );
      } else if (event.kind === 'body_check') {
        for (const [metric, [from, to]] of Object.entries(BODY_TRENDS) as [
          BodyMetric,
          readonly [number, number],
        ][]) {
          const noise = (random() - 0.5) * (metric === 'weight_kg' ? 1.2 : 0.8);
          const value = Math.round((from + (to - from) * progress + noise) * 10) / 10;
          await body.set(event.id as EventId, metric, value);
        }
      }
    }
  });

  const count = async (sql: string) =>
    (await db.getFirst<{ n: number }>(`SELECT count(*) AS n FROM ${sql}`))?.n ?? 0;
  return {
    events: await count('events WHERE deleted_at IS NULL'),
    workoutSets: await count('workout_sets WHERE deleted_at IS NULL'),
    studySessions: await count('study_sessions'),
    measurements: await count('body_measurements WHERE deleted_at IS NULL'),
    durationMs: Date.now() - startedAt,
  };
}
