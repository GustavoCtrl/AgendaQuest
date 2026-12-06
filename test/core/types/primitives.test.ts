import { isLocalDate, parseLocalDate, toLocalDate } from '@/core/types/primitives';

describe('LocalDate', () => {
  it.each(['2026-12-06', '2028-02-29', '2026-01-01'])('aceita %s', (value) => {
    expect(isLocalDate(value)).toBe(true);
  });

  it.each([
    '2026-02-29',
    '2026-13-01',
    '2026-04-31',
    '2026-1-01',
    '06/12/2026',
    '2026-12-06T00:00',
  ])('rejeita %s', (value) => {
    expect(isLocalDate(value)).toBe(false);
  });

  it('parseLocalDate lança RangeError para valor inválido', () => {
    expect(() => parseLocalDate('2026-02-30')).toThrow(RangeError);
    expect(parseLocalDate('2026-02-28')).toBe('2026-02-28');
  });

  it('toLocalDate usa o dia civil no fuso local, não o dia em UTC', () => {
    expect(toLocalDate(new Date(2026, 11, 6, 23, 59))).toBe('2026-12-06');
    expect(toLocalDate(new Date(2026, 0, 1, 0, 0))).toBe('2026-01-01');
  });
});
