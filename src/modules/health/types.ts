import type { EventId } from '@/core/agenda/types';
import type { Brand } from '@/core/types/brand';
import type { EpochMs, LocalDate, SoftDeletable, Timestamps } from '@/core/types/primitives';

export type WorkoutExerciseId = Brand<string, 'WorkoutExerciseId'>;
export type WorkoutSetId = Brand<string, 'WorkoutSetId'>;
export type BodyMeasurementId = Brand<string, 'BodyMeasurementId'>;

export interface WorkoutExercise extends Timestamps, SoftDeletable {
  readonly id: WorkoutExerciseId;
  readonly name: string;
  readonly muscleGroup: string | null;
}

/** Série registrada no Modo Foco de um evento de treino. */
export interface WorkoutSet extends Timestamps, SoftDeletable {
  readonly id: WorkoutSetId;
  readonly eventId: EventId;
  readonly exerciseId: WorkoutExerciseId;
  /** Ordem da série dentro do exercício neste treino (1, 2, 3...). */
  readonly setIndex: number;
  /** 0 = só peso corporal. */
  readonly weightKg: number;
  readonly reps: number;
  /** Repetições de reserva (0 a 10), opcional. */
  readonly rir: number | null;
  readonly note: string | null;
  readonly performedAt: EpochMs;
}

export type SleepQuality = 1 | 2 | 3 | 4 | 5;

/**
 * Check-in diário: uma linha por dia civil.
 * Convenção: o sono registrado em `logDate` é o da noite que terminou naquela manhã.
 */
export interface HealthDailyLog extends Timestamps {
  readonly logDate: LocalDate;
  readonly sleepHours: number | null;
  readonly sleepQuality: SleepQuality | null;
  readonly proteinG: number | null;
  readonly proteinGoalMet: boolean | null;
  /** Padrão alimentar do dia, em campo único. */
  readonly dietNote: string | null;
}

/**
 * Medidas corporais (spec 4.1), na ordem da tela; unidade no sufixo. Um valor por medida (mesmo
 * lado do corpo sempre). Lista extensível: o banco não restringe `metric`.
 */
export const BODY_METRICS = [
  'weight_kg',
  'chest_cm',
  'waist_cm',
  'hip_cm',
  'biceps_cm',
  'thigh_cm',
  'calf_cm',
] as const;
export type BodyMetric = (typeof BODY_METRICS)[number];

export interface BodyMeasurement extends Timestamps, SoftDeletable {
  readonly id: BodyMeasurementId;
  /** Evento de acompanhamento corporal que originou a medida, se houver. */
  readonly eventId: EventId | null;
  readonly metric: BodyMetric;
  readonly value: number;
  readonly measuredAt: EpochMs;
}
