import type { SettingsRepository } from '@/core/settings/settingsRepository';
import { createSettingsRepository } from '@/core/settings/settingsRepository';
import type { AppSettings } from '@/core/settings/types';
import { DEFAULT_APP_SETTINGS } from '@/core/settings/types';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness } from '../../support/repositoryHarness';

let harness: RepositoryHarness;
let settings: SettingsRepository;

beforeEach(async () => {
  harness = await createRepositoryHarness();
  settings = createSettingsRepository(harness.deps);
});
afterEach(() => harness.close());

async function storedRow(key: string) {
  return harness.handle.db.getFirst<{ value: string; updated_at: number }>(
    'SELECT value, updated_at FROM app_settings WHERE key = ?',
    [key],
  );
}

describe('settingsRepository', () => {
  it('sem valor salvo devolve o padrão', async () => {
    expect(await settings.get('agenda.weekStartsOn')).toBe(
      DEFAULT_APP_SETTINGS['agenda.weekStartsOn'],
    );
    expect(await settings.get('health.proteinGoalG')).toBeNull();
  });

  it('grava como JSON e sobrescreve (upsert), atualizando updated_at', async () => {
    await settings.set('agenda.weekStartsOn', 1);
    expect(await settings.get('agenda.weekStartsOn')).toBe(1);
    expect(await storedRow('agenda.weekStartsOn')).toEqual({
      value: '1',
      updated_at: harness.clock.now(),
    });

    harness.clock.advance(1_000);
    await settings.set('agenda.weekStartsOn', 0);
    expect(await settings.get('agenda.weekStartsOn')).toBe(0);
    expect(await storedRow('agenda.weekStartsOn')).toEqual({
      value: '0',
      updated_at: harness.clock.now(),
    });
  });

  it('bloqueio do app começa desligado e pode ser ligado', async () => {
    expect(await settings.get('security.appLock')).toBe(false);
    await settings.set('security.appLock', true);
    expect(await settings.get('security.appLock')).toBe(true);
  });

  it('aceita null onde o tipo permite', async () => {
    await settings.set('health.proteinGoalG', 140);
    await settings.set('health.proteinGoalG', null);
    expect(await settings.get('health.proteinGoalG')).toBeNull();
  });

  it.each<[keyof AppSettings, unknown]>([
    ['agenda.weekStartsOn', 2],
    ['onboarding.completed', 'sim'],
    ['health.sleepGoalHours', 0],
    ['health.sleepGoalHours', 25],
    ['health.proteinGoalG', -1],
    ['health.proteinGoalG', 1.5],
    ['security.appLock', 1],
    ['security.appLock', 'true'],
  ])('recusa %s = %p sem gravar', async (key, value) => {
    await expect(settings.set(key, value as never)).rejects.toMatchObject({
      code: 'validation',
      issues: [{ field: key, rule: 'invalid' }],
    });
    expect(await storedRow(key)).toBeNull();
  });

  it.each([
    ['JSON quebrado', '{'],
    ['valor fora do permitido', '7'],
  ])('valor salvo inválido (%s) → DataIntegrityError', async (_label, raw) => {
    await harness.handle.db.run(
      "INSERT INTO app_settings (key, value, updated_at) VALUES ('agenda.weekStartsOn', ?, 0)",
      [raw],
    );
    await expect(settings.get('agenda.weekStartsOn')).rejects.toMatchObject({
      code: 'data_integrity',
      table: 'app_settings',
      rowId: 'agenda.weekStartsOn',
    });
  });
});
