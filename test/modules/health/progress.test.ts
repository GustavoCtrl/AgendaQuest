import { sessionProgress, suggestNextSet } from '@/modules/health/progress';
import { parseWeightKg } from '@/modules/health/setValues';
import { weightInputText } from '@/modules/health/workoutFormat';

const s = (weightKg: number, reps: number) => ({ weightKg, reps });

describe('sessionProgress', () => {
  const previous = [s(30, 10), s(30, 10), s(30, 8)]; // carga máx. 30, volume 840

  it('sem séries hoje ou sem treino anterior → sem selo', () => {
    expect(sessionProgress([], previous)).toBeNull();
    expect(sessionProgress([s(50, 10)], [])).toBeNull();
  });

  it('carga máxima maior → ↑ Carga, mesmo com volume menor', () => {
    expect(sessionProgress([s(32.5, 3)], previous)).toBe('load');
  });

  it('carga maior tem prioridade sobre volume maior', () => {
    expect(sessionProgress([s(35, 10), s(35, 10), s(35, 10)], previous)).toBe('load');
  });

  it('mesma carga e volume total maior → ↑ Volume', () => {
    expect(sessionProgress([s(30, 10), s(30, 10), s(30, 9)], previous)).toBe('volume');
  });

  it('volume só vale ao SUPERAR: igual não ganha selo', () => {
    expect(sessionProgress([s(30, 10), s(30, 10), s(30, 8)], previous)).toBeNull();
  });

  it('séries de hoje ainda abaixo do total anterior → sem selo (aparece ao passar)', () => {
    expect(sessionProgress([s(30, 10), s(30, 10)], previous)).toBeNull();
  });

  it('carga menor com volume maior → ↑ Volume', () => {
    expect(sessionProgress([s(25, 12), s(25, 12), s(25, 12)], previous)).toBe('volume');
  });

  it('só peso corporal nos dois: compara o total de repetições', () => {
    expect(sessionProgress([s(0, 12), s(0, 10)], [s(0, 10), s(0, 10)])).toBe('volume');
    expect(sessionProgress([s(0, 10), s(0, 10)], [s(0, 10), s(0, 10)])).toBeNull();
  });

  it('peso corporal antes e carga hoje → ↑ Carga', () => {
    expect(sessionProgress([s(5, 8)], [s(0, 15)])).toBe('load');
  });
});

describe('suggestNextSet', () => {
  it('primeira vez → nada', () => {
    expect(suggestNextSet([], [])).toBeNull();
  });

  it('antes da primeira série de hoje → 1ª série do treino anterior', () => {
    expect(suggestNextSet([], [s(30, 10), s(30, 8)])).toEqual(s(30, 10));
  });

  it('depois de registrar → última série de hoje', () => {
    expect(suggestNextSet([s(32.5, 10), s(32.5, 8)], [s(30, 10)])).toEqual(s(32.5, 8));
  });

  it('não leva RIR nem outros campos', () => {
    const withRir = { weightKg: 20, reps: 12, rir: 2 };
    expect(suggestNextSet([withRir], [])).toEqual(s(20, 12));
  });
});

describe('weightInputText', () => {
  it.each([
    [30, '30'],
    [32.5, '32,5'],
    [1.25, '1,25'],
    [0, '0'],
    [1000, '1000'],
  ])('%d → "%s"', (weightKg, text) => {
    expect(weightInputText(weightKg)).toBe(text);
  });

  it('volta como a mesma carga pelo parseWeightKg', () => {
    for (const weightKg of [0, 2.5, 32.5, 99.75, 1000]) {
      expect(parseWeightKg(weightInputText(weightKg))).toEqual({ ok: true, value: weightKg });
    }
  });
});
