import {
  formatDayLong,
  formatDayTitle,
  formatEventSpan,
  formatShortDate,
  formatTime,
  formatTimeRange,
  formatWeekRange,
} from '@/core/agenda/format';

/**
 * Textos do ICU do Node. No aparelho o Hermes usa o ICU do Android, que pode diferir em detalhes
 * (ex.: ponto em abreviações); a conferência visual fica para o teste no celular.
 */
function local(year: number, month: number, day: number, hour = 0, minute = 0): number {
  return new Date(year, month - 1, day, hour, minute).getTime();
}

describe('format (pt-BR, 24 h)', () => {
  it('hora com dois dígitos e sem AM/PM', () => {
    expect(formatTime(local(2026, 12, 7, 9, 5))).toBe('09:05');
    expect(formatTime(local(2026, 12, 7, 0, 0))).toBe('00:00');
    expect(formatTime(local(2026, 12, 7, 23, 59))).toBe('23:59');
    expect(formatTimeRange(local(2026, 12, 7, 9), local(2026, 12, 7, 10, 30))).toBe('09:00–10:30');
  });

  it('títulos de dia', () => {
    expect(formatDayTitle(local(2026, 12, 7))).toBe('seg., 7 de dez.');
    expect(formatDayLong(local(2026, 12, 7))).toBe('segunda-feira, 7 de dezembro');
  });

  it('data curta: sem o ano no mesmo ano, com o ano em outro', () => {
    const now = local(2026, 12, 7, 10);
    expect(formatShortDate(local(2026, 12, 2, 18), now)).toBe('2 de dez.');
    expect(formatShortDate(local(2025, 12, 2, 18), now)).toBe('2 de dez. de 2025');
  });

  it.each([
    ['mesmo mês', local(2026, 12, 6), '6–12 de dez. de 2026'],
    ['meses diferentes', local(2026, 11, 29), '29 de nov. – 5 de dez. de 2026'],
    ['anos diferentes', local(2026, 12, 28), '28 de dez. de 2026 – 3 de jan. de 2027'],
  ])('intervalo da semana: %s', (_label, weekStart, expected) => {
    expect(formatWeekRange(weekStart)).toBe(expected);
  });

  describe('formatEventSpan', () => {
    it('mesmo dia: dia por extenso e intervalo de horas', () => {
      expect(formatEventSpan(local(2026, 12, 7, 9), local(2026, 12, 7, 10, 30))).toEqual({
        main: 'segunda-feira, 7 de dezembro',
        detail: '09:00–10:30',
      });
    });

    it('terminar à meia-noite seguinte conta como mesmo dia', () => {
      expect(formatEventSpan(local(2026, 12, 7, 23), local(2026, 12, 8))).toEqual({
        main: 'segunda-feira, 7 de dezembro',
        detail: '23:00–00:00',
      });
    });

    it('atravessa dias: início e fim com o dia de cada um', () => {
      expect(formatEventSpan(local(2026, 12, 7, 22), local(2026, 12, 8, 6))).toEqual({
        main: 'seg., 7 de dez., 22:00',
        detail: 'até ter., 8 de dez., 06:00',
      });
    });

    it('terminar à meia-noite de dois dias depois não conta como mesmo dia', () => {
      expect(formatEventSpan(local(2026, 12, 7, 9), local(2026, 12, 9))).toEqual({
        main: 'seg., 7 de dez., 09:00',
        detail: 'até qua., 9 de dez., 00:00',
      });
    });
  });
});
