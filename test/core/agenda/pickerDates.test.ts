import {
  applyPickedDate,
  applyPickedTime,
  toDatePickerInitial,
  toTimePickerInitial,
} from '@/core/agenda/pickerDates';

// Jest roda com TZ=America/Sao_Paulo (UTC-3 hoje; teve horário de verão até 2019).

/** Instante local (mês 1–12, como se lê). */
function local(year: number, month: number, day: number, hour = 0, minute = 0): number {
  return new Date(year, month - 1, day, hour, minute).getTime();
}

/** O que o DatePickerDialog devolve: meia-noite UTC do dia escolhido. */
function pickedDay(isoDate: string): Date {
  return new Date(isoDate);
}

describe('toDatePickerInitial', () => {
  it('usa o dia civil local, não o dia em UTC', () => {
    // 22:30 em São Paulo já é 01:30 do dia 7 em UTC.
    expect(toDatePickerInitial(local(2026, 12, 6, 22, 30))).toBe('2026-12-06');
  });

  it('funciona logo depois da meia-noite local', () => {
    expect(toDatePickerInitial(local(2026, 12, 7, 0, 10))).toBe('2026-12-07');
  });
});

describe('applyPickedDate', () => {
  it('troca o dia e mantém a hora local do valor atual', () => {
    const result = applyPickedDate(pickedDay('2026-12-10'), local(2026, 12, 6, 22, 30));
    expect(result).toBe(local(2026, 12, 10, 22, 30));
  });

  it('lê o dia escolhido em UTC (a meia-noite UTC é o dia anterior em São Paulo)', () => {
    const result = applyPickedDate(pickedDay('2027-01-01'), local(2026, 12, 31, 9, 0));
    expect(result).toBe(local(2027, 1, 1, 9, 0));
  });

  it('em dia sem meia-noite (início do horário de verão) cai no mesmo dia', () => {
    // 2018-11-04: 00:00 pulou para 01:00 em São Paulo.
    const result = new Date(applyPickedDate(pickedDay('2018-11-04'), local(2018, 10, 1, 0, 30)));
    expect([result.getFullYear(), result.getMonth() + 1, result.getDate()]).toEqual([2018, 11, 4]);
    expect(result.getHours()).toBe(1);
  });
});

describe('toTimePickerInitial / applyPickedTime', () => {
  it('passa o próprio instante em ISO', () => {
    const instant = local(2026, 12, 6, 14, 20);
    expect(new Date(toTimePickerInitial(instant)).getTime()).toBe(instant);
  });

  it('troca hora e minuto, mantém o dia do valor atual e zera os segundos', () => {
    const picked = new Date(2026, 11, 6, 14, 45, 30, 500);
    expect(applyPickedTime(picked, local(2026, 12, 10, 9, 0))).toBe(local(2026, 12, 10, 14, 45));
  });

  it('ignora o dia que vier no resultado do seletor', () => {
    const picked = new Date(2030, 0, 1, 8, 15);
    expect(applyPickedTime(picked, local(2026, 12, 6, 23, 0))).toBe(local(2026, 12, 6, 8, 15));
  });
});
