import { useCallback, useEffect, useRef, useState } from 'react';

import type { AgendaEvent, EventId } from './types';
import { useEventRepository } from './useEventRepository';

export type AgendaEventState =
  | { readonly status: 'loading' }
  | { readonly status: 'missing' }
  | { readonly status: 'error' }
  | { readonly status: 'ready'; readonly event: AgendaEvent };

/**
 * Um evento pelo id. `id` null (parâmetro de rota inválido) conta como evento inexistente.
 *
 * - `reload()` busca de novo mantendo o que está na tela até a resposta chegar (ex.: ao voltar da
 *   edição, sem piscar o carregamento).
 * - `retry()` mostra o carregamento e busca de novo (botão "Tentar novamente").
 * - `replace(event)` mostra o evento que acabou de ser gravado, sem nova busca (null = não existe
 *   mais). Descarta buscas ainda em andamento, que trariam o estado anterior.
 *
 * Só a resposta da ÚLTIMA busca é aplicada.
 */
export function useAgendaEvent(id: EventId | null): {
  readonly state: AgendaEventState;
  reload(): void;
  retry(): void;
  replace(event: AgendaEvent | null): void;
} {
  const events = useEventRepository();
  const [state, setState] = useState<{
    readonly id: EventId | null;
    readonly value: AgendaEventState;
  }>({ id: null, value: { status: 'loading' } });
  const latestRequest = useRef(0);

  const reload = useCallback(() => {
    if (id === null) return;
    latestRequest.current += 1;
    const request = latestRequest.current;
    events.getById(id).then(
      (event) => {
        if (request !== latestRequest.current) return;
        setState({
          id,
          value: event === null ? { status: 'missing' } : { status: 'ready', event },
        });
      },
      () => {
        if (request === latestRequest.current) setState({ id, value: { status: 'error' } });
      },
    );
  }, [events, id]);

  useEffect(reload, [reload]);

  const retry = useCallback(() => {
    setState({ id, value: { status: 'loading' } });
    reload();
  }, [id, reload]);

  const replace = useCallback(
    (event: AgendaEvent | null) => {
      if (id === null) return;
      latestRequest.current += 1;
      setState({
        id,
        value: event === null ? { status: 'missing' } : { status: 'ready', event },
      });
    },
    [id],
  );

  if (id === null) return { state: { status: 'missing' }, reload, retry, replace };
  // Resultado de outro id (o novo ainda não chegou) conta como carregando.
  const current: AgendaEventState = state.id === id ? state.value : { status: 'loading' };
  return { state: current, reload, retry, replace };
}
