import type { SeriesModuleHooks } from '@/core/agenda/eventSeries';
import { runDataProbe } from '@/core/agenda/eventSeries';

import { bodyEventsWithDataSql } from './health/bodyMeasurementRepository';
import { workoutEventsWithDataSql } from './health/workoutSetRepository';
import { createStudyOccurrenceSessions, studyEventsWithDataSql } from './study/studySeries';

/**
 * O que cada módulo acrescenta às séries de eventos, entregue ao núcleo pela raiz do app
 * (SeriesHooksProvider):
 * - repetições novas de bloco de estudo ganham a sessão com o tópico da série;
 * - repetições com registros (séries de treino; medidas corporais; estudo cronometrado, concluído
 *   ou escrito) ficam intactas quando a série muda ou termina.
 */
export const seriesModuleHooks: SeriesModuleHooks = {
  occurrencesCreated: createStudyOccurrenceSessions,
  // Os três módulos num só comando (UNION).
  hasData: (executor, eventIds) =>
    runDataProbe(
      executor,
      eventIds,
      workoutEventsWithDataSql,
      bodyEventsWithDataSql,
      studyEventsWithDataSql,
    ),
};
