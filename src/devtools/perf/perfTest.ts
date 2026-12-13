import type { SqlDatabase } from '@/core/database/driver';
import { databaseSizeBytes } from '@/core/database/maintenance';
import type { EpochMs } from '@/core/types/primitives';

import type { QueryTiming } from './hotQueries';
import { measureHotQueries, prepareHotQueries } from './hotQueries';
import type { SyntheticDataSummary } from './syntheticData';
import { generateSyntheticData, syntheticDeps } from './syntheticData';

/** Banco descartável onde o teste roda. `close` também apaga o arquivo. */
export interface ScratchDatabase {
  readonly db: SqlDatabase;
  close(): Promise<void>;
}

export interface PerfReport {
  readonly data: SyntheticDataSummary;
  readonly sizeBytes: number;
  readonly timings: readonly QueryTiming[];
}

export type PerfStage = 'opening' | 'generating' | 'measuring';

/**
 * Teste de desempenho (Passo 10c): abre um banco descartável, grava 2 anos de dados sintéticos,
 * mede as consultas das telas e fecha (apagando o banco) mesmo se algo falhar.
 */
export async function runPerfTest(
  openScratch: () => Promise<ScratchDatabase>,
  now: EpochMs,
  onStage?: (stage: PerfStage) => void,
): Promise<PerfReport> {
  onStage?.('opening');
  const scratch = await openScratch();
  try {
    onStage?.('generating');
    const data = await generateSyntheticData(scratch.db, { now });
    onStage?.('measuring');
    // Outra semente: se alguma consulta criar linhas, os IDs não repetem os da geração.
    const queries = await prepareHotQueries({
      ...syntheticDeps(scratch.db, now, 2),
      db: scratch.db,
    });
    const timings = await measureHotQueries(queries);
    return { data, sizeBytes: await databaseSizeBytes(scratch.db), timings };
  } finally {
    await scratch.close();
  }
}

const integer = new Intl.NumberFormat('pt-BR');
const oneDecimal = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export const PERF_STAGE_TEXT: Record<PerfStage, string> = {
  opening: 'Abrindo banco descartável…',
  generating: 'Gerando 2 anos de dados…',
  measuring: 'Medindo consultas…',
};

/** "4.848 eventos · 6.390 séries de treino · … · 724 flashcards · … · banco com 2,1 MB". */
export function perfSummaryText(report: PerfReport): string {
  const { data } = report;
  return [
    `${integer.format(data.events)} eventos`,
    `${integer.format(data.workoutSets)} séries de treino`,
    `${integer.format(data.studySessions)} sessões de estudo`,
    `${integer.format(data.measurements)} medidas`,
    `${integer.format(data.flashcards)} flashcards`,
    `${integer.format(data.reviewLogs)} respostas`,
    `gerado em ${oneDecimal.format(data.durationMs / 1000)} s`,
    `banco com ${oneDecimal.format(report.sizeBytes / (1024 * 1024))} MB`,
  ].join(' · ');
}

/** "3,1 ms (máx. 4,0 ms)". */
export function timingText(timing: QueryTiming): string {
  return `${oneDecimal.format(timing.medianMs)} ms (máx. ${oneDecimal.format(timing.maxMs)} ms)`;
}
