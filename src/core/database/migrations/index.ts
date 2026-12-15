import { migration0001InitialSchema } from './0001_initial_schema';
import { migration0002StudySessionTimer } from './0002_study_session_timer';
import { migration0003EventSeries } from './0003_event_series';
import { migration0004EventSeriesMonthDay } from './0004_event_series_month_day';
import { migration0005StudySeries } from './0005_study_series';
import { migration0006EventSeriesMonthInterval } from './0006_event_series_month_interval';
import { migration0007XpLedgerSource } from './0007_xp_ledger_source';
import { migration0008XpLedgerEarned } from './0008_xp_ledger_earned';
import { migration0009FlashcardReviews } from './0009_flashcard_reviews';
import { migration0010EventsCompleted } from './0010_events_completed';
import type { Migration } from './migration';

/**
 * Histórico completo, em ordem. Para mudar o schema: criar `NNNN_nome.ts` e acrescentar aqui.
 * Nunca editar uma migration já publicada.
 */
export const MIGRATIONS: readonly Migration[] = [
  migration0001InitialSchema,
  migration0002StudySessionTimer,
  migration0003EventSeries,
  migration0004EventSeriesMonthDay,
  migration0005StudySeries,
  migration0006EventSeriesMonthInterval,
  migration0007XpLedgerSource,
  migration0008XpLedgerEarned,
  migration0009FlashcardReviews,
  migration0010EventsCompleted,
];

/** Versão de schema que este build espera. Vai no cabeçalho do backup (Fase 3). */
export const LATEST_SCHEMA_VERSION: number = MIGRATIONS.length;
