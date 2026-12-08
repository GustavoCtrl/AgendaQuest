import { migration0001InitialSchema } from './0001_initial_schema';
import { migration0002StudySessionTimer } from './0002_study_session_timer';
import type { Migration } from './migration';

/**
 * Histórico completo, em ordem. Para mudar o schema: criar `NNNN_nome.ts` e acrescentar aqui.
 * Nunca editar uma migration já publicada.
 */
export const MIGRATIONS: readonly Migration[] = [
  migration0001InitialSchema,
  migration0002StudySessionTimer,
];

/** Versão de schema que este build espera. Vai no cabeçalho do backup (Fase 3). */
export const LATEST_SCHEMA_VERSION: number = MIGRATIONS.length;
