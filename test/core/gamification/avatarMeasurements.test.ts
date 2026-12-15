import { DEFAULT_AVATAR, parseAvatarConfig } from '@/core/gamification/avatarCatalog';
import {
  bmiBand,
  bmiOf,
  measuredBodyText,
  measuredBodyType,
  MUSCULAR_STRENGTH_XP,
  parseHeightCm,
  resolveAvatarBody,
} from '@/core/gamification/avatarMeasurements';
import { readBodyReading } from '@/core/gamification/characterRepository';
import { createSettingsRepository } from '@/core/settings/settingsRepository';

import { createRepositoryHarness } from '../../support/repositoryHarness';

const measure = (weightKg: number | null, waistCm: number | null, strengthXp = 0) =>
  measuredBodyType({ reading: { weightKg, waistCm }, heightCm: 175, strengthXp });

describe('tipo de corpo pelo IMC', () => {
  it('as 6 faixas de IMC', () => {
    expect([17, 18.5, 24.9, 25, 29.9, 30, 34.9, 35, 39.9, 40, 55].map(bmiBand)).toEqual([
      'underweight',
      'normal',
      'normal',
      'overweight',
      'overweight',
      'obese1',
      'obese1',
      'obese2',
      'obese2',
      'obese3',
      'obese3',
    ]);
    expect(bmiOf(70, 175)).toBeCloseTo(22.86, 2);
  });

  it('sem a cintura vale só o IMC, e o texto pede a cintura', () => {
    const result = measure(95, null);
    expect(result).toMatchObject({ status: 'ok', bodyType: 'obese1', reason: 'bmi' });
    expect(measuredBodyText(result)).toContain('Registre a cintura');
  });

  it('IMC alto com cintura fina e Força alta é musculatura: Normal', () => {
    const result = measure(95, 84, MUSCULAR_STRENGTH_XP);
    expect(result).toMatchObject({ status: 'ok', bodyType: 'normal', band: 'obese1' });
    expect(measuredBodyText(result)).toContain('indica musculatura');
  });

  it('IMC alto com cintura fina e Força baixa: no máximo Sobrepeso, nunca Obesidade', () => {
    expect(measure(95, 84, MUSCULAR_STRENGTH_XP - 1)).toMatchObject({
      bodyType: 'overweight',
      reason: 'leanWaist',
    });
    // Já em Sobrepeso pelo IMC: continua Sobrepeso.
    expect(measure(82, 84)).toMatchObject({ bodyType: 'overweight', reason: 'bmi' });
  });

  it('cintura alta não corrige: vale a faixa do IMC', () => {
    expect(measure(95, 100, 7000)).toMatchObject({ bodyType: 'obese1', reason: 'bmi' });
  });

  it('IMC normal ou baixo nunca é alterado pela cintura ou pela Força', () => {
    expect(measure(70, 70, 7000)).toMatchObject({ bodyType: 'normal', reason: 'bmi' });
    expect(measure(52, 64, 7000)).toMatchObject({ bodyType: 'underweight', reason: 'bmi' });
  });

  it('sem peso ou sem altura avisa o que falta', () => {
    expect(
      measuredBodyType({ reading: { weightKg: null, waistCm: 80 }, heightCm: null, strengthXp: 0 }),
    ).toEqual({ status: 'missing', missing: ['weight', 'height'] });
    const noHeight = measuredBodyType({
      reading: { weightKg: 70, waistCm: null },
      heightCm: null,
      strengthXp: 0,
    });
    expect(measuredBodyText(noHeight)).toContain('Informe a altura');
  });
});

describe('avatar com as medidas', () => {
  it('só troca o tipo de corpo quando ligado e com as medidas completas', () => {
    const ok = measure(95, null);
    expect(resolveAvatarBody(DEFAULT_AVATAR, ok)).toBe(DEFAULT_AVATAR);
    const on = { ...DEFAULT_AVATAR, reflectMeasurements: true };
    expect(resolveAvatarBody(on, ok).bodyType).toBe('obese1');
    expect(resolveAvatarBody(on, measure(null, null))).toBe(on);
  });

  it('o JSON antigo, sem o campo, fica desligado', () => {
    const { reflectMeasurements: _omitted, ...legacy } = DEFAULT_AVATAR;
    expect(parseAvatarConfig(JSON.stringify(legacy))?.reflectMeasurements).toBe(false);
    expect(
      parseAvatarConfig(JSON.stringify({ ...DEFAULT_AVATAR, reflectMeasurements: true }))
        ?.reflectMeasurements,
    ).toBe(true);
  });
});

describe('altura digitada', () => {
  it('aceita centímetros e metros, com vírgula', () => {
    expect(parseHeightCm('175', 100, 250)).toBe(175);
    expect(parseHeightCm(' 175,5 ', 100, 250)).toBe(175.5);
    expect(parseHeightCm('1,75', 100, 250)).toBe(175);
    expect(parseHeightCm('1.8', 100, 250)).toBe(180);
  });

  it('recusa vazio, texto e fora da faixa', () => {
    for (const text of ['', 'abc', '90', '260', '0', '-170']) {
      expect(parseHeightCm(text, 100, 250)).toBeNull();
    }
  });
});

describe('leitura das medidas e da altura no banco', () => {
  it('pega o peso e a cintura mais recentes, sem as excluídas', async () => {
    const harness = await createRepositoryHarness();
    try {
      const insert = (id: string, metric: string, value: number, at: number, deleted = false) =>
        harness.handle.db.run(
          `INSERT INTO body_measurements (id, event_id, metric, value, measured_at, created_at, updated_at, deleted_at)
           VALUES (?, NULL, ?, ?, ?, 0, 0, ?)`,
          [id, metric, value, at, deleted ? at : null],
        );
      expect(await readBodyReading(harness.deps.db)).toEqual({ weightKg: null, waistCm: null });
      await insert('w1', 'weight_kg', 80, 1000);
      await insert('w2', 'weight_kg', 78, 2000);
      await insert('w3', 'weight_kg', 70, 3000, true);
      await insert('c1', 'waist_cm', 90, 500);
      await insert('h1', 'hip_cm', 99, 4000);
      expect(await readBodyReading(harness.deps.db)).toEqual({ weightKg: 78, waistCm: 90 });
    } finally {
      harness.close();
    }
  });

  it('a altura é uma configuração validada (100–250 cm)', async () => {
    const harness = await createRepositoryHarness();
    try {
      const settings = createSettingsRepository(harness.deps);
      expect(await settings.get('profile.heightCm')).toBeNull();
      await settings.set('profile.heightCm', 175.5);
      expect(await settings.get('profile.heightCm')).toBe(175.5);
      await expect(settings.set('profile.heightCm', 90)).rejects.toThrow();
      await settings.set('profile.heightCm', null);
      expect(await settings.get('profile.heightCm')).toBeNull();
    } finally {
      harness.close();
    }
  });
});
