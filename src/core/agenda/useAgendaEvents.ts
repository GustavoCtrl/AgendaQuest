import { useCallback, useEffect, useRef, useState } from 'react';

import type { EpochMs } from '../types/primitives';
import type { AgendaEvent } from './types';
import { useEventRepository } from './useEventRepository';

export type AgendaEventsState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly events: readonly AgendaEvent[] }
  | { readonly status: 'error'; readonly error: unknown };

/**
 * Eventos que se sobrepõem a [start, end), com recarga manual (ex.: ao voltar o foco para a agenda).
 * Só a resposta da ÚLTIMA consulta é aplicada: navegar rápido entre semanas não deixa uma resposta
 * atrasada de outra semana sobrescrever a atual.
 */
export function useAgendaEvents(
  start: EpochMs,
  end: EpochMs,
): {
  readonly state: AgendaEventsState;
  reload(): void;
} {
  const events = useEventRepository();
  const [state, setState] = useState<{ readonly key: string; readonly value: AgendaEventsState }>({
    key: '',
    value: { status: 'loading' },
  });
  const latestRequest = useRef(0);
  const key = `${start}:${end}`;

  const reload = useCallback(() => {
    latestRequest.current += 1;
    const request = latestRequest.current;
    events.listInWindow({ start, end }).then(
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
  }, [events, start, end]);

  useEffect(reload, [reload]);

  // Resultado de outra janela (a nova ainda não chegou) conta como carregando.
  return { state: state.key === key ? state.value : { status: 'loading' }, reload };
}
