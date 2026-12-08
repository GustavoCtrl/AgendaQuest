import { addDays, startOfDay } from '@/core/agenda/calendar';
import type { RecurrenceEnd, RecurrenceRule, Weekday } from '@/core/agenda/recurrence';
import {
  countBefore,
  defaultRule,
  firstOccurrence,
  followStart,
  MATERIALIZE_AHEAD_DAYS,
  materializeHorizon,
  maskToWeekdays,
  occurrencesBetween,
  occurrenceStarts,
  recurrenceIssues,
  ruleFromOccurrence,
  sameRule,
  weekdaysToMask,
  withMonthInterval,
} from '@/core/agenda/recurrence';
import type { EpochMs } from '@/core/types/primitives';

/** Instante local (mês 1–12). O Jest roda em America/Sao_Paulo (jest.config.js). */
function local(year: number, month: number, day: number, hour = 0, minute = 0): EpochMs {
  return new Date(year, month - 1, day, hour, minute).getTime();
}

const NEVER: RecurrenceEnd = { kind: 'never' };

function rule(
  frequency: RecurrenceRule['frequency'],
  weekdays: Weekday[] = [],
  end: RecurrenceEnd = NEVER,
): RecurrenceRule {
  return { frequency, weekdays, end };
}

/** Primeiros n inícios, em texto local "AAAA-MM-DD HH:MM" para ler fácil. */
function firstN(firstStartAt: EpochMs, r: RecurrenceRule, n: number): string[] {
  const result: string[] = [];
  for (const start of occurrenceStarts({ firstStartAt, rule: r })) {
    if (result.length === n) break;
    const d = new Date(start);
    const pad = (x: number) => String(x).padStart(2, '0');
    result.push(
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`,
    );
  }
  return result;
}

describe('occurrenceStarts', () => {
  it('todo dia, mantendo a hora local', () => {
    expect(firstN(local(2026, 12, 30, 7, 30), rule('daily'), 4)).toEqual([
      '2026-12-30 07:30',
      '2026-12-31 07:30',
      '2027-01-01 07:30',
      '2027-01-02 07:30',
    ]);
  });

  it('horário de verão (São Paulo, 2018: a meia-noite de 4/11 não existiu): continua às 7h', () => {
    const starts = occurrencesBetween(
      { firstStartAt: local(2018, 11, 3, 7), rule: rule('daily') },
      0,
      local(2018, 11, 6),
    );
    expect(starts.map((s) => new Date(s).getHours())).toEqual([7, 7, 7]);
    // O dia da mudança tem 23 h: somar 24 h teria dado 8h.
    expect(starts[1]! - starts[0]!).toBe(23 * 3_600_000);
  });

  it('toda semana em dias escolhidos, começando no próprio dia do início', () => {
    // 2026-12-07 é segunda-feira.
    expect(firstN(local(2026, 12, 9, 18), rule('weekly', [1, 3]), 4)).toEqual([
      '2026-12-09 18:00', // quarta
      '2026-12-14 18:00', // segunda
      '2026-12-16 18:00',
      '2026-12-21 18:00',
    ]);
  });

  it('dia do início fora da regra: a primeira repetição é o próximo dia marcado', () => {
    expect(firstN(local(2026, 12, 8, 9), rule('weekly', [1]), 2)).toEqual([
      '2026-12-14 09:00',
      '2026-12-21 09:00',
    ]);
  });

  it('a cada 2 semanas, contando da semana do início (domingo a sábado)', () => {
    expect(firstN(local(2026, 12, 7, 9), rule('biweekly', [1, 5]), 4)).toEqual([
      '2026-12-07 09:00',
      '2026-12-11 09:00',
      '2026-12-21 09:00',
      '2026-12-25 09:00',
    ]);
  });

  it('todo mês no mesmo dia; 31 cai no último dia dos meses curtos (fevereiro bissexto também)', () => {
    expect(firstN(local(2027, 12, 31, 8), rule('monthly'), 4)).toEqual([
      '2027-12-31 08:00',
      '2028-01-31 08:00',
      '2028-02-29 08:00',
      '2028-03-31 08:00',
    ]);
    expect(firstN(local(2026, 1, 30, 8), rule('monthly'), 3)).toEqual([
      '2026-01-30 08:00',
      '2026-02-28 08:00',
      '2026-03-30 08:00', // volta ao dia 30, não fica preso no 28
    ]);
  });

  it('termina depois de N vezes', () => {
    expect(
      firstN(local(2026, 12, 7, 9), rule('daily', [], { kind: 'count', count: 3 }), 10),
    ).toEqual(['2026-12-07 09:00', '2026-12-08 09:00', '2026-12-09 09:00']);
  });

  it('termina numa data, incluindo o último dia', () => {
    const until: RecurrenceEnd = { kind: 'until', lastDay: local(2026, 12, 21) };
    expect(firstN(local(2026, 12, 7, 23, 30), rule('weekly', [1], until), 10)).toEqual([
      '2026-12-07 23:30',
      '2026-12-14 23:30',
      '2026-12-21 23:30',
    ]);
  });
});

it('occurrencesBetween: só as que começam em [from, until), contando N vezes desde o início', () => {
  const pattern = {
    firstStartAt: local(2026, 12, 1, 9),
    rule: rule('daily', [], { kind: 'count', count: 5 }),
  };
  expect(occurrencesBetween(pattern, local(2026, 12, 3), local(2026, 12, 10))).toEqual([
    local(2026, 12, 3, 9),
    local(2026, 12, 4, 9),
    local(2026, 12, 5, 9),
  ]);
});

describe('recurrenceIssues', () => {
  const start = local(2026, 12, 9, 18); // quarta

  it('regra válida → nada', () => {
    expect(recurrenceIssues(rule('weekly', [1, 3]), start)).toEqual([]);
    expect(recurrenceIssues(rule('monthly', [], { kind: 'count', count: 12 }), start)).toEqual([]);
  });

  it('semanal sem dias', () => {
    expect(recurrenceIssues(rule('biweekly'), start)).toEqual([
      { field: 'recurrenceWeekdays', rule: 'required' },
    ]);
  });

  it.each([0, -1, 1.5, 501, Number.NaN])('N vezes = %d é inválido', (count) => {
    expect(recurrenceIssues(rule('daily', [], { kind: 'count', count }), start)).toEqual([
      { field: 'recurrenceCount', rule: 'invalid' },
    ]);
  });

  it('último dia antes do início', () => {
    const end: RecurrenceEnd = { kind: 'until', lastDay: local(2026, 12, 8) };
    expect(recurrenceIssues(rule('daily', [], end), start)).toEqual([
      { field: 'recurrenceUntil', rule: 'before_start' },
    ]);
  });

  it('último dia no próprio dia do início vale (uma repetição)', () => {
    const end: RecurrenceEnd = { kind: 'until', lastDay: local(2026, 12, 9) };
    expect(recurrenceIssues(rule('daily', [], end), start)).toEqual([]);
  });

  it('nenhuma repetição até o último dia (só segunda, termina na quinta)', () => {
    const end: RecurrenceEnd = { kind: 'until', lastDay: local(2026, 12, 10) };
    expect(recurrenceIssues(rule('weekly', [1], end), start)).toEqual([
      { field: 'recurrenceUntil', rule: 'no_occurrence' },
    ]);
    expect(firstOccurrence({ firstStartAt: start, rule: rule('weekly', [1], end) })).toBeNull();
  });
});

describe('formulário', () => {
  it('defaultRule: semanais começam no dia da semana do início', () => {
    expect(defaultRule('weekly', local(2026, 12, 9))).toEqual(rule('weekly', [3]));
    expect(defaultRule('monthly', local(2026, 12, 9))).toEqual(rule('monthly'));
  });

  it('followStart: o dia padrão acompanha o início; dias escolhidos à mão ficam', () => {
    const wednesday = local(2026, 12, 9);
    const friday = local(2026, 12, 11);
    expect(followStart(rule('weekly', [3]), wednesday, friday)).toEqual(rule('weekly', [5]));
    expect(followStart(rule('weekly', [1, 3]), wednesday, friday)).toEqual(rule('weekly', [1, 3]));
    expect(followStart(rule('weekly', [1]), wednesday, friday)).toEqual(rule('weekly', [1]));
    expect(followStart(rule('daily'), wednesday, friday)).toEqual(rule('daily'));
  });
});

it('dias da semana ↔ bits do banco', () => {
  expect(weekdaysToMask([0, 1, 6])).toBe(0b1000011);
  expect(maskToWeekdays(0b1000011)).toEqual([0, 1, 6]);
  expect(maskToWeekdays(weekdaysToMask([3, 5]))).toEqual([3, 5]);
});

describe('materializeHorizon', () => {
  const now = local(2026, 12, 7, 15);

  it('8 semanas depois de hoje, até o fim do dia', () => {
    expect(materializeHorizon(now)).toBe(addDays(startOfDay(now), MATERIALIZE_AHEAD_DAYS + 1));
  });

  it('série que começa depois: 8 semanas depois do primeiro início', () => {
    const later = local(2027, 3, 1, 9);
    expect(materializeHorizon(now, { firstStartAt: later })).toBe(
      addDays(startOfDay(later), MATERIALIZE_AHEAD_DAYS + 1),
    );
  });

  it('janela da agenda além do horizonte: vai até o fim da janela', () => {
    const windowEnd = local(2027, 6, 1);
    expect(materializeHorizon(now, { windowEnd })).toBe(windowEnd);
  });
});

describe('dia do mês guardado (monthDay)', () => {
  it('série do dia 31 continuada de 28 de fev. volta ao dia 31', () => {
    const monthly: RecurrenceRule = { ...rule('monthly'), monthDay: 31 };
    expect(firstN(local(2027, 2, 28, 8), monthly, 4)).toEqual([
      '2027-02-28 08:00',
      '2027-03-31 08:00',
      '2027-04-30 08:00',
      '2027-05-31 08:00',
    ]);
  });

  it('followStart: mudar só a hora mantém o dia; mudar o dia passa a seguir o novo', () => {
    const monthly: RecurrenceRule = { ...rule('monthly'), monthDay: 31 };
    expect(followStart(monthly, local(2027, 2, 28, 8), local(2027, 2, 28, 10))).toBe(monthly);
    expect(followStart(monthly, local(2027, 2, 28, 8), local(2027, 2, 26, 8))).toEqual(
      rule('monthly'),
    );
  });

  it('monthDay fora de 1–31 ou em outra frequência é inválido', () => {
    const start = local(2027, 2, 28);
    expect(recurrenceIssues({ ...rule('monthly'), monthDay: 32 }, start)).toEqual([
      { field: 'recurrence', rule: 'invalid' },
    ]);
    expect(recurrenceIssues({ ...rule('daily'), monthDay: 31 }, start)).toEqual([
      { field: 'recurrence', rule: 'invalid' },
    ]);
    expect(recurrenceIssues({ ...rule('monthly'), monthDay: 31 }, start)).toEqual([]);
  });
});

describe('a cada N meses (monthInterval)', () => {
  it('a cada 3 meses, mantendo a hora; 31 cai no último dia dos meses curtos', () => {
    const quarterly = withMonthInterval(rule('monthly'), 3);
    expect(firstN(local(2027, 1, 31, 8), quarterly, 5)).toEqual([
      '2027-01-31 08:00',
      '2027-04-30 08:00',
      '2027-07-31 08:00',
      '2027-10-31 08:00',
      '2028-01-31 08:00',
    ]);
  });

  it('a cada 6 e 12 meses', () => {
    expect(firstN(local(2026, 12, 7, 9), withMonthInterval(rule('monthly'), 6), 3)).toEqual([
      '2026-12-07 09:00',
      '2027-06-07 09:00',
      '2027-12-07 09:00',
    ]);
    expect(firstN(local(2028, 2, 29, 9), withMonthInterval(rule('monthly'), 12), 2)).toEqual([
      '2028-02-29 09:00',
      '2029-02-28 09:00',
    ]);
  });

  it('withMonthInterval: 1 tira o campo (todo mês)', () => {
    expect(withMonthInterval(rule('monthly'), 2)).toEqual({ ...rule('monthly'), monthInterval: 2 });
    expect(withMonthInterval({ ...rule('monthly'), monthInterval: 2 }, 1)).toEqual(rule('monthly'));
  });

  it('intervalo fora de 2–12, quebrado ou em outra frequência é inválido', () => {
    const start = local(2027, 1, 7);
    const invalid = [{ field: 'recurrence', rule: 'invalid' }];
    for (const monthInterval of [0, 1, 13, 2.5]) {
      expect(recurrenceIssues({ ...rule('monthly'), monthInterval }, start)).toEqual(invalid);
    }
    expect(recurrenceIssues({ ...rule('daily'), monthInterval: 3 }, start)).toEqual(invalid);
    expect(recurrenceIssues({ ...rule('monthly'), monthInterval: 12 }, start)).toEqual([]);
  });

  it('followStart: mudar o dia do mês mantém o intervalo', () => {
    const monthly: RecurrenceRule = { ...rule('monthly'), monthDay: 31, monthInterval: 3 };
    expect(followStart(monthly, local(2027, 2, 28, 8), local(2027, 2, 26, 8))).toEqual({
      ...rule('monthly'),
      monthInterval: 3,
    });
  });

  it('ruleFromOccurrence mantém o intervalo (e o dia original vindo de um mês curto)', () => {
    const pattern = {
      firstStartAt: local(2027, 1, 31, 8),
      rule: { ...rule('monthly', [], { kind: 'count', count: 4 }), monthInterval: 3 },
    };
    expect(ruleFromOccurrence(pattern, local(2027, 4, 30, 8))).toEqual({
      ...rule('monthly', [], { kind: 'count', count: 3 }),
      monthInterval: 3,
      monthDay: 31,
    });
  });

  it('sameRule: intervalo diferente é outra regra; 1 = ausente', () => {
    const quarterly = withMonthInterval(rule('monthly'), 3);
    expect(sameRule(quarterly, withMonthInterval(rule('monthly'), 3))).toBe(true);
    expect(sameRule(quarterly, rule('monthly'))).toBe(false);
    expect(sameRule({ ...rule('monthly'), monthInterval: 1 }, rule('monthly'))).toBe(true);
  });
});

describe('countBefore', () => {
  it('conta só as repetições com início antes do instante', () => {
    const pattern = { firstStartAt: local(2026, 12, 7, 18), rule: rule('weekly', [1, 3]) };
    expect(countBefore(pattern, local(2026, 12, 7, 18))).toBe(0);
    expect(countBefore(pattern, local(2026, 12, 14, 18))).toBe(2);
    expect(countBefore(pattern, local(2026, 12, 14, 18, 1))).toBe(3);
  });

  it('respeita o fim da regra', () => {
    const pattern = {
      firstStartAt: local(2026, 12, 7),
      rule: rule('daily', [], { kind: 'count', count: 3 }),
    };
    expect(countBefore(pattern, local(2027, 1, 1))).toBe(3);
  });
});

describe('ruleFromOccurrence', () => {
  it('"N vezes" vira o que falta, contando esta repetição', () => {
    const pattern = {
      firstStartAt: local(2026, 12, 7, 18),
      rule: rule('weekly', [1, 3], { kind: 'count', count: 10 }),
    };
    expect(ruleFromOccurrence(pattern, local(2026, 12, 14, 18))).toEqual(
      rule('weekly', [1, 3], { kind: 'count', count: 8 }),
    );
  });

  it('fim por data e sem fim ficam iguais', () => {
    const until: RecurrenceEnd = { kind: 'until', lastDay: local(2027, 3, 1) };
    const pattern = { firstStartAt: local(2026, 12, 7), rule: rule('daily', [], until) };
    expect(ruleFromOccurrence(pattern, local(2026, 12, 20))).toEqual(rule('daily', [], until));
  });

  it('todo mês a partir de um mês curto guarda o dia original', () => {
    const pattern = { firstStartAt: local(2027, 1, 31, 8), rule: rule('monthly') };
    expect(ruleFromOccurrence(pattern, local(2027, 2, 28, 8))).toEqual({
      ...rule('monthly'),
      monthDay: 31,
    });
    expect(ruleFromOccurrence(pattern, local(2027, 3, 31, 8))).toEqual(rule('monthly'));
  });
});

describe('sameRule', () => {
  it('compara frequência, dias (em qualquer ordem), fim e dia do mês', () => {
    expect(sameRule(rule('weekly', [3, 1]), rule('weekly', [1, 3]))).toBe(true);
    expect(sameRule(rule('weekly', [1]), rule('weekly', [1, 3]))).toBe(false);
    expect(sameRule(rule('weekly', [1]), rule('biweekly', [1]))).toBe(false);
    expect(
      sameRule(
        rule('daily', [], { kind: 'count', count: 3 }),
        rule('daily', [], { kind: 'count', count: 4 }),
      ),
    ).toBe(false);
    expect(
      sameRule(
        rule('daily', [], { kind: 'until', lastDay: 1 }),
        rule('daily', [], { kind: 'until', lastDay: 1 }),
      ),
    ).toBe(true);
    expect(sameRule(rule('daily'), rule('daily', [], { kind: 'count', count: 1 }))).toBe(false);
    expect(sameRule({ ...rule('monthly'), monthDay: 31 }, rule('monthly'))).toBe(false);
  });
});
