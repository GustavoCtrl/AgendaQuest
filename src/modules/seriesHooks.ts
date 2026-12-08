import type { SeriesModuleHooks } from '@/core/agenda/eventSeries';
import type { EventId } from '@/core/agenda/types';

import { bodyEventsWithData } from './health/bodyMeasurementRepository';
import { workoutEventsWithData } from './health/workoutSetRepository';
import { createStudyOccurrenceSessions, studyEventsWithData } from './study/studySeries';

/**
 * O que cada módulo acrescenta às séries de eventos, entregue ao núcleo pela raiz do app
 * (SeriesHooksProvider):
 * - repetições novas de bloco de estudo ganham a sessão com o tópico da série;
 * - repetições com registros (séries de treino; medidas corporais; estudo cronometrado, concluído
 *   ou escrito) ficam intactas quando a série muda ou termina.
 */
export const seriesModuleHooks: SeriesModuleHooks = {
  occurrencesCreated: createStudyOccurrenceSessions,
  async hasData(executor, eventIds) {
    const found = new Set<EventId>(await workoutEventsWithData(executor, eventIds));
    for (const id of await bodyEventsWithData(executor, eventIds)) found.add(id);
    for (const id of await studyEventsWithData(executor, eventIds)) found.add(id);
    return found;
  },
};
