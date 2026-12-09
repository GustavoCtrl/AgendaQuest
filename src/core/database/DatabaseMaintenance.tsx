import { useEffect, useEffectEvent } from 'react';
import { AppState } from 'react-native';

import { createSettingsRepository } from '../settings/settingsRepository';
import { systemClock } from '../time/clock';
import { useDatabase } from './DatabaseProvider';
import type { SqlExecutor } from './driver';
import type { MaintenanceRunner } from './maintenance';
import { createMaintenanceRunner, MAINTENANCE_DELAY_AFTER_OPEN_MS } from './maintenance';

/** Um executor por banco: o agendamento e o botão do diagnóstico não rodam duas ao mesmo tempo. */
const runners = new WeakMap<SqlExecutor, MaintenanceRunner>();

/** Manutenção do banco do app (só abaixo do DatabaseProvider). */
export function useMaintenanceRunner(): MaintenanceRunner {
  const db = useDatabase();
  let runner = runners.get(db);
  if (runner === undefined) {
    runner = createMaintenanceRunner({
      db,
      clock: systemClock,
      settings: createSettingsRepository({ db, clock: systemClock }),
    });
    runners.set(db, runner);
  }
  return runner;
}

/**
 * Agenda a manutenção silenciosa (spec 6.2): 30 s depois de abrir e ao ir para segundo plano,
 * no máximo a cada 6 h. Falha não incomoda ninguém: tenta de novo na próxima oportunidade.
 */
export function DatabaseMaintenance() {
  const runner = useMaintenanceRunner();

  const runIfDue = useEffectEvent(() => {
    runner.run().catch((error: unknown) => {
      // Só em desenvolvimento: o usuário não precisa saber, mas quem programa precisa.
      if (__DEV__) console.warn('Manutenção do banco falhou', error);
    });
  });

  useEffect(() => {
    const timer = setTimeout(() => runIfDue(), MAINTENANCE_DELAY_AFTER_OPEN_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') runIfDue();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  return null;
}
