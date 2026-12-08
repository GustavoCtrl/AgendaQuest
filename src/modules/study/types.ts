import type { EventId } from '@/core/agenda/types';
import type { Brand } from '@/core/types/brand';
import type { EpochMs, SoftDeletable, Timestamps } from '@/core/types/primitives';

export type StudySubjectId = Brand<string, 'StudySubjectId'>;
export type StudyTopicId = Brand<string, 'StudyTopicId'>;
export type StudySessionId = Brand<string, 'StudySessionId'>;
export type FlashcardId = Brand<string, 'FlashcardId'>;
export type ReviewLogId = Brand<string, 'ReviewLogId'>;

/** Disciplina: agrupa tópicos para a Prática Mista / intercalação (spec 3.2, etapa 3). */
export interface StudySubject extends Timestamps, SoftDeletable {
  readonly id: StudySubjectId;
  readonly name: string;
  readonly isDemo: boolean;
}

export const TOPIC_STATUSES = ['active', 'mastered', 'archived'] as const;
export type TopicStatus = (typeof TOPIC_STATUSES)[number];

export interface StudyTopic extends Timestamps, SoftDeletable {
  readonly id: StudyTopicId;
  readonly subjectId: StudySubjectId;
  readonly title: string;
  readonly status: TopicStatus;
  readonly masteredAt: EpochMs | null;
}

/** Escala da spec 3.2: Errei, Difícil, Bom, Fácil. Inteiro no banco para o algoritmo. */
export const REVIEW_RATING = { again: 1, hard: 2, good: 3, easy: 4 } as const;
export type ReviewRating = (typeof REVIEW_RATING)[keyof typeof REVIEW_RATING];

interface StudySessionFields extends Timestamps {
  readonly id: StudySessionId;
  readonly eventId: EventId;
  readonly durationSec: number;
  /** Autoavaliação geral (ex.: revisão de tópico sem flashcards). */
  readonly selfRating: ReviewRating | null;
  /** Preenchido ao concluir; null = sessão apenas planejada. */
  readonly studiedAt: EpochMs | null;
  /** Cronômetro rodando desde este instante; null = parado. Tempo = durationSec + (agora − início). */
  readonly timerStartedAt: EpochMs | null;
  /** Concluído sem cronômetro: durationSec é a duração planejada do evento ("(planejado)"). */
  readonly durationIsPlanned: boolean;
}

/** Estudo/revisão aponta para um tópico; prática intercalada, para uma disciplina. Exatamente um. */
export type StudySessionTarget =
  | { readonly topicId: StudyTopicId; readonly subjectId: null }
  | { readonly topicId: null; readonly subjectId: StudySubjectId };

/** Extensão 1:1 de um evento do módulo study: criada com o evento, preenchida na execução. */
export type StudySession = StudySessionFields & StudySessionTarget;

/** Conteúdo extenso, carregado só ao abrir a sessão (spec 6.2). */
export interface StudySessionContent {
  readonly sessionId: StudySessionId;
  /** Resumo em Branco: 5 a 10 linhas escritas de memória. */
  readonly blankSummary: string;
  readonly feynmanExplanation: string;
  /** Perguntas de ancoragem (spec 3.1). */
  readonly anchors: {
    readonly looksLike: string | null;
    readonly whyExists: string | null;
    readonly whereBreaks: string | null;
  };
  readonly updatedAt: EpochMs;
}

export const FLASHCARD_STATES = [
  'new',
  'learning',
  'review',
  'relearning',
  'mastered',
  'archived',
] as const;
export type FlashcardState = (typeof FLASHCARD_STATES)[number];

export const FLASHCARD_ORIGINS = ['manual', 'ai'] as const;
export type FlashcardOrigin = (typeof FLASHCARD_ORIGINS)[number];

/** Estado de agendamento (SM-2 com escala de 4 notas). */
export interface FlashcardSchedule {
  readonly state: FlashcardState;
  readonly easeFactor: number;
  readonly intervalDays: number;
  readonly repetitions: number;
  readonly lapses: number;
  readonly nextReviewAt: EpochMs | null;
  readonly lastReviewedAt: EpochMs | null;
}

export interface Flashcard extends FlashcardSchedule, Timestamps, SoftDeletable {
  readonly id: FlashcardId;
  readonly topicId: StudyTopicId;
  readonly sourceSessionId: StudySessionId | null;
  readonly origin: FlashcardOrigin;
  readonly front: string;
  readonly back: string;
}

/** Registro imutável de uma revisão (append-only: um trigger bloqueia UPDATE). */
export interface ReviewLog {
  readonly id: ReviewLogId;
  readonly flashcardId: FlashcardId;
  readonly sessionId: StudySessionId | null;
  readonly rating: ReviewRating;
  readonly reviewedAt: EpochMs;
  /** Quando o cartão estava agendado: mede revisão "dentro do prazo". */
  readonly dueAt: EpochMs | null;
  readonly prevIntervalDays: number;
  readonly newIntervalDays: number;
  readonly prevEaseFactor: number;
  readonly newEaseFactor: number;
  readonly responseMs: number | null;
}
