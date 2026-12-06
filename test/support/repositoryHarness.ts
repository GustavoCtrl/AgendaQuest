import type { RepositoryDependencies } from '@/core/database/repository';

import type { ManualClock } from './manualClock';
import { createManualClock } from './manualClock';
import type { TestDatabase } from './nodeSqlite';
import { openMigratedTestDatabase } from './nodeSqlite';
import type { RecordingExecutor } from './recordingExecutor';
import { recordingExecutor } from './recordingExecutor';
import { createTestIdGenerator } from './testIds';

/** Banco migrado + relógio manual + IDs reais + gravação do SQL executado. */
export interface RepositoryHarness {
  readonly handle: TestDatabase;
  readonly clock: ManualClock;
  readonly recorder: RecordingExecutor;
  /** Dependências com `db` = recorder (passa pela fila do banco, como no app). */
  readonly deps: RepositoryDependencies;
  close(): void;
}

export async function createRepositoryHarness(): Promise<RepositoryHarness> {
  const handle = await openMigratedTestDatabase();
  const clock = createManualClock();
  const recorder = recordingExecutor(handle.db);
  return {
    handle,
    clock,
    recorder,
    deps: { db: recorder, clock, ids: createTestIdGenerator(clock) },
    close: () => handle.close(),
  };
}

/** Captura o erro de uma promessa (falha o teste se ela resolver). */
export async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('esperava que a promessa fosse rejeitada');
}
