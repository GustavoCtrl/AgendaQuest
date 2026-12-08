import { useCallback, useEffect, useRef, useState } from 'react';

import type { EventSeries } from './eventSeries';
import type { EventSeriesId } from './types';
import { useEventSeriesService } from './useEventSeriesService';

export type EventSeriesState =
  | { readonly status: 'loading' }
  | { readonly status: 'error' }
  /** series null = evento avulso, ou a série foi excluída. */
  | { readonly status: 'ready'; readonly series: EventSeries | null };

/**
 * A série de um evento recorrente (regra para o Modo Foco e para a edição). `seriesId` null =
 * evento avulso: pronto na hora, sem série. Só a resposta da ÚLTIMA busca é aplicada.
 */
export function useEventSeries(seriesId: EventSeriesId | null): {
  readonly state: EventSeriesState;
  reload(): void;
} {
  const service = useEventSeriesService();
  const [state, setState] = useState<{
    readonly id: EventSeriesId | null;
    readonly value: EventSeriesState;
  }>({ id: null, value: { status: 'loading' } });
  const latestRequest = useRef(0);

  const reload = useCallback(() => {
    if (seriesId === null) return;
    latestRequest.current += 1;
    const request = latestRequest.current;
    service.getById(seriesId).then(
      (series) => {
        if (request === latestRequest.current) {
          setState({ id: seriesId, value: { status: 'ready', series } });
        }
      },
      () => {
        if (request === latestRequest.current) {
          setState({ id: seriesId, value: { status: 'error' } });
        }
      },
    );
  }, [service, seriesId]);

  useEffect(reload, [reload]);

  if (seriesId === null) return { state: { status: 'ready', series: null }, reload };
  // Resultado de outra série (a nova ainda não chegou) conta como carregando.
  return { state: state.id === seriesId ? state.value : { status: 'loading' }, reload };
}
