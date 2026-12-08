import { useCallback, useEffect, useRef, useState } from 'react';

import type { EpochMs } from '../types/primitives';
import type { AgendaEvent } from './types';
import { useEventRepository } from './useEventRepository';
import { useEventSeriesService } from './useEventSeriesService';

export type AgendaEventsState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly events: readonly AgendaEvent[] }
  | { readonly status: 'error'; readonly error: unknown };

/**
 * Eventos que se sobrepõem a [start, end), com recarga manual (ex.: ao voltar o foco para a agenda).
 * Só a resposta da ÚLTIMA consulta é aplicada: navegar rápido entre semanas não deixa uma resposta
 * atrasada de outra semana sobrescrever a atual.
 *
 * Antes de ler, cria as repetições de eventos recorrentes que ainda faltam até o horizonte (8
 * semanas à frente) ou até o fim da janela, se ela estiver mais longe.
 */
export function useAgendaEvents(
  start: EpochMs,
  end: EpochMs,
): {
  readonly state: AgendaEventsState;
  reload(): void;
} {
  const events = useEventRepository();
  const series = useEventSeriesService();
  const [state, setState] = useState<{ readonly key: string; readonly value: AgendaEventsState }>({
    key: '',
    value: { status: 'loading' },
  });
  const latestRequest = useRef(0);
  const key = `${start}:${end}`;

  const reload = useCallback(() => {
    latestRequest.current += 1;
    const request = latestRequest.current;
    series
      .materializeUntil(end)
      .then(() => events.listInWindow({ start, end }))
      .then(
        (list) => {
          if (request === latestRequest.current) {
            setState({ key: `${start}:${end}`, value: { status: 'ready', events: list } });
          }
        },
        (error: unknown) => {
          if (request === latestRequest.current) {
            setState({ key: `${start}:${end}`, value: { status: 'error', error } });
          }
        },
      );
  }, [events, series, start, end]);

  useEffect(reload, [reload]);

  // Resultado de outra janela (a nova ainda não chegou) conta como carregando.
  return { state: state.key === key ? state.value : { status: 'loading' }, reload };
}
