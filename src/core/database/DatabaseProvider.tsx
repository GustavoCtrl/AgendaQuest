import type { ReactNode } from 'react';
import { createContext, useContext, useEffect, useState } from 'react';

import type { SqlDatabase } from './driver';
import type { DatabaseOpenError, DatabaseSession } from './openAppDatabase';
import { asDatabaseOpenError } from './openAppDatabase';

type DatabaseState =
  | { readonly status: 'opening' }
  | { readonly status: 'ready'; readonly db: SqlDatabase }
  | { readonly status: 'failed'; readonly error: DatabaseOpenError };

export interface DatabaseRecoveryActions {
  retry(): void;
  /** Use apenas quando canStartFresh(error) for verdadeiro. */
  startFresh(): void;
}

interface DatabaseProviderProps {
  readonly session: DatabaseSession;
  /** Exibido enquanto o banco abre e as migrations rodam. */
  readonly opening: ReactNode;
  readonly renderFailure: (error: DatabaseOpenError, actions: DatabaseRecoveryActions) => ReactNode;
  readonly children: ReactNode;
}

const DatabaseContext = createContext<SqlDatabase | null>(null);

/** Só renderiza `children` com o banco aberto, cifrado e migrado. */
export function DatabaseProvider({
  session,
  opening,
  renderFailure,
  children,
}: DatabaseProviderProps) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<DatabaseState>({ status: 'opening' });

  useEffect(() => {
    let active = true;
    session.get().then(
      (database) => {
        if (active) setState({ status: 'ready', db: database.db });
      },
      (error: unknown) => {
        if (active) setState({ status: 'failed', error: asDatabaseOpenError(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [session, attempt]);

  const actions: DatabaseRecoveryActions = {
    retry() {
      setState({ status: 'opening' });
      setAttempt((value) => value + 1);
    },
    startFresh() {
      setState({ status: 'opening' });
      session.startFresh().then(
        () => setAttempt((value) => value + 1),
        (error: unknown) => setState({ status: 'failed', error: asDatabaseOpenError(error) }),
      );
    },
  };

  if (state.status === 'opening') return opening;
  if (state.status === 'failed') return renderFailure(state.error, actions);
  return <DatabaseContext value={state.db}>{children}</DatabaseContext>;
}

/** Banco do app. Só pode ser usado abaixo do DatabaseProvider. */
export function useDatabase(): SqlDatabase {
  const db = useContext(DatabaseContext);
  if (db === null) {
    throw new Error('useDatabase() must be used inside <DatabaseProvider>.');
  }
  return db;
}
