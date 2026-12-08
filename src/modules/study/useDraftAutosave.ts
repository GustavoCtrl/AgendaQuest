import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AppState } from 'react-native';

/** idle = nada mudou ainda; saving = gravando ou esperando a pausa na digitação. */
export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error';

/** Espera curta depois da última tecla: grava em pausas, não a cada letra. */
const DEFAULT_DELAY_MS = 800;

export interface DraftAutosave<D> {
  readonly status: AutosaveStatus;
  /** Rascunho mudou: grava depois de uma pausa na digitação. */
  change(draft: D): void;
  /**
   * Descarta a gravação agendada e espera as que já começaram. Usado antes de Concluir, que grava
   * o texto final ele mesmo (um autosave atrasado não pode chegar depois).
   */
  settle(): Promise<void>;
}

/**
 * Autosave de um rascunho: uma gravação por vez, na ordem (a última vence), e grava na hora o que
 * estiver pendente quando o app vai para segundo plano ou a tela fecha (o texto não se perde se o
 * sistema matar o app depois).
 */
export function useDraftAutosave<D>(
  save: (draft: D) => Promise<void>,
  delayMs = DEFAULT_DELAY_MS,
): DraftAutosave<D> {
  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const pending = useRef<{ readonly draft: D } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Fila das gravações: cada uma começa depois da anterior terminar. */
  const queue = useRef<Promise<void>>(Promise.resolve());

  function clearTimer() {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }

  function writePending(): Promise<void> {
    clearTimer();
    const next = pending.current;
    if (next === null) return queue.current;
    pending.current = null;
    queue.current = queue.current
      .then(() => save(next.draft))
      .then(
        () => {
          if (pending.current === null) setStatus('saved');
        },
        () => setStatus('error'),
      );
    return queue.current;
  }

  const flushNow = useEffectEvent(() => {
    void writePending();
  });

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') flushNow();
    });
    return () => {
      subscription.remove();
      flushNow();
    };
  }, []);

  return {
    status,
    change(draft) {
      pending.current = { draft };
      setStatus('saving');
      clearTimer();
      timer.current = setTimeout(() => void writePending(), delayMs);
    },
    settle() {
      clearTimer();
      pending.current = null;
      return queue.current;
    },
  };
}
