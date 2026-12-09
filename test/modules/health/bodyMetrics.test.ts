import {
  BODY_METRIC_INFO,
  formatDelta,
  formatMeasurement,
  measurementDelta,
  measurementInputText,
  parseMeasurement,
  periodText,
  previousMeasurementText,
  trendText,
  validateMeasurement,
} from '@/modules/health/bodyMetrics';
import { BODY_METRICS } from '@/modules/health/types';

describe('catálogo', () => {
  it('as 7 medidas, na ordem da tela, com nome e unidade', () => {
    expect(
      BODY_METRICS.map((m) => `${BODY_METRIC_INFO[m].label} (${BODY_METRIC_INFO[m].unit})`),
    ).toEqual([
      'Peso (kg)',
      'Peitoral (cm)',
      'Cintura (cm)',
      'Quadril (cm)',
      'Bíceps (cm)',
      'Coxa (cm)',
      'Panturrilha (cm)',
    ]);
  });
});

describe('parseMeasurement', () => {
  it('aceita vírgula ou ponto, com até 1 casa', () => {
    expect(parseMeasurement('waist_cm', '82,5')).toEqual({ ok: true, value: 82.5 });
    expect(parseMeasurement('waist_cm', ' 82.5 ')).toEqual({ ok: true, value: 82.5 });
    expect(parseMeasurement('weight_kg', '72')).toEqual({ ok: true, value: 72 });
  });

  it('vazio = sem medida (apagar)', () => {
    expect(parseMeasurement('waist_cm', '  ')).toEqual({ ok: true, value: null });
  });

  it('recusa 2 casas, texto e fora da faixa', () => {
    for (const text of ['82,55', 'abc', '8,', ',5', '-80', '1.000']) {
      expect(parseMeasurement('waist_cm', text)).toEqual({ ok: false });
    }
    expect(parseMeasurement('waist_cm', '9,9')).toEqual({ ok: false });
    expect(parseMeasurement('waist_cm', '300')).toEqual({ ok: true, value: 300 });
    expect(parseMeasurement('waist_cm', '301')).toEqual({ ok: false });
    expect(parseMeasurement('weight_kg', '19,9')).toEqual({ ok: false });
    expect(parseMeasurement('weight_kg', '400')).toEqual({ ok: true, value: 400 });
  });
});

it('validateMeasurement: faixa e 1 casa', () => {
  expect(validateMeasurement('weight_kg', 72.5)).toEqual([]);
  expect(validateMeasurement('weight_kg', 72.55)).toEqual([{ field: 'value', rule: 'invalid' }]);
  expect(validateMeasurement('weight_kg', Number.NaN)).toEqual([
    { field: 'value', rule: 'invalid' },
  ]);
  expect(validateMeasurement('chest_cm', 5)).toEqual([{ field: 'value', rule: 'invalid' }]);
});

describe('formato', () => {
  it('vírgula decimal, sem zero sobrando', () => {
    expect(measurementInputText(82.5)).toBe('82,5');
    expect(measurementInputText(82)).toBe('82');
    expect(formatMeasurement('waist_cm', 82.5)).toBe('82,5 cm');
    expect(formatMeasurement('weight_kg', 75)).toBe('75 kg');
  });

  it('diferença sem ruído de ponto flutuante, com sinal', () => {
    expect(measurementDelta(82.5, 82.1)).toBe(0.4);
    expect(measurementDelta(80, 82)).toBe(-2);
    expect(formatDelta('waist_cm', 0.5)).toBe('+0,5 cm');
    expect(formatDelta('waist_cm', -2)).toBe('−2 cm');
    expect(formatDelta('weight_kg', 0)).toBe('sem mudança');
  });
});

describe('previousMeasurementText', () => {
  const now = new Date(2026, 11, 8, 9).getTime();
  const previous = { value: 83, at: new Date(2026, 10, 8, 9).getTime() };

  it('valor anterior, data e diferença para o de hoje', () => {
    expect(previousMeasurementText('waist_cm', previous, 82.5, now)).toBe(
      'Anterior: 83 cm em 8 de nov. · −0,5 cm',
    );
  });

  it('sem valor hoje: só o anterior; sem anterior: nada', () => {
    expect(previousMeasurementText('waist_cm', previous, null, now)).toBe(
      'Anterior: 83 cm em 8 de nov.',
    );
    expect(previousMeasurementText('waist_cm', undefined, 82, now)).toBeNull();
  });
});

describe('periodText', () => {
  const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 9).getTime();

  it('dias, meses e anos pelo calendário', () => {
    expect(periodText(at(2026, 12, 8), at(2026, 12, 8))).toBeNull();
    expect(periodText(at(2026, 12, 8), at(2026, 12, 9))).toBe('1 dia');
    expect(periodText(at(2026, 12, 8), at(2027, 1, 7))).toBe('30 dias');
    expect(periodText(at(2026, 12, 8), at(2027, 1, 8))).toBe('1 mês');
    expect(periodText(at(2026, 9, 8), at(2026, 12, 8))).toBe('3 meses');
    expect(periodText(at(2026, 1, 31), at(2026, 2, 28))).toBe('28 dias');
    expect(periodText(at(2025, 12, 8), at(2026, 12, 8))).toBe('1 ano');
    expect(periodText(at(2024, 10, 8), at(2026, 12, 8))).toBe('2 anos e 2 meses');
  });
});

describe('trendText', () => {
  const at = (m: number) => new Date(2026, m - 1, 8, 9).getTime();

  it('valores da mais antiga à mais nova, mudança total e período', () => {
    const points = [
      { value: 84, at: at(9) },
      { value: 83.5, at: at(10) },
      { value: 82, at: at(12) },
    ];
    expect(trendText('waist_cm', points)).toBe('Cintura: 84 → 83,5 → 82 cm · −2 cm em 3 meses');
  });

  it('subiu ou ficou igual; mesmo dia sem período', () => {
    expect(
      trendText('weight_kg', [
        { value: 72.5, at: at(11) },
        { value: 73, at: at(12) },
      ]),
    ).toBe('Peso: 72,5 → 73 kg · +0,5 kg em 1 mês');
    expect(
      trendText('hip_cm', [
        { value: 98, at: at(12) },
        { value: 98, at: at(12) },
      ]),
    ).toBe('Quadril: 98 → 98 cm · sem mudança');
  });

  it('menos de 2 medições: nada', () => {
    expect(trendText('waist_cm', [{ value: 82, at: at(12) }])).toBeNull();
    expect(trendText('waist_cm', [])).toBeNull();
  });
});
