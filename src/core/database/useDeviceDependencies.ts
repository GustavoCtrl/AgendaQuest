import { useMemo } from 'react';

import { deviceIdGenerator } from '../ids/deviceIdGenerator';
import { systemClock } from '../time/clock';
import { useDatabase } from './DatabaseProvider';
import type { SqlDatabase } from './driver';
import type { RepositoryDependencies } from './repository';

/** Dependências do aparelho. `db` abre transações, para serviços que gravam várias tabelas juntas. */
export interface DeviceDependencies extends RepositoryDependencies {
  readonly db: SqlDatabase;
}

/** Banco do aparelho, relógio do sistema e gerador de IDs nativo (estável enquanto o banco for o mesmo). */
export function useDeviceDependencies(): DeviceDependencies {
  const db = useDatabase();
  return useMemo(() => ({ db, clock: systemClock, ids: deviceIdGenerator }), [db]);
}
