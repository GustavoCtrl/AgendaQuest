import {
  changeDraftEnd,
  changeDraftStart,
  createInitialDraft,
  DEFAULT_EVENT_DURATION_MS,
  draftFieldsToValidate,
  draftFromEvent,
  draftToNewEvent,
  draftToPatch,
  parseDayParam,
  parseEventIdParam,
  sameEventFields,
} from '@/core/agenda/eventDraft';
import type { EventRepository } from '@/core/agenda/eventRepository';
import { createEventRepository } from '@/core/agenda/eventRepository';
import { validateEventFields } from '@/core/agenda/eventValidation';
import type { AgendaEvent, ModuleKind } from '@/core/agenda/types';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness } from '../../support/repositoryHarness';

const HOUR = 3_600_000;
const GENERAL: ModuleKind = { moduleType: 'general', kind: 'generic' };

/** Instante local (mês 1–12, como se lê). */
function local(year: number, month: number, day: number, hour = 0, minute = 0): number {
  return new Date(year, month - 1, day, hour, minute).getTime();
}

describe('createInitialDraft', () => {
  it('hoje: começa na próxima hora cheia e dura 1 h', () => {
    const draft = createInitialDraft(local(2026, 12, 6), local(2026, 12, 6, 14, 20));
    expect(draft).toEqual({
      title: '',
      notes: '',
      startAt: local(2026, 12, 6, 15),
      endAt: local(2026, 12, 6, 16),
      recurrence: null,
    });
  });

  it('hoje, em hora cheia exata: vai para a hora seguinte', () => {
    const draft = createInitialDraft(local(2026, 12, 6), local(2026, 12, 6, 14, 0));
    expect(draft.startAt).toBe(local(2026, 12, 6, 15));
  });

  it('hoje, depois das 23:00: fica em 23:00 para não cair no dia seguinte', () => {
    const draft = createInitialDraft(local(2026, 12, 6), local(2026, 12, 6, 23, 40));
    expect(draft.startAt).toBe(local(2026, 12, 6, 23));
    expect(draft.endAt).toBe(local(2026, 12, 7, 0));
  });

  it('outro dia: começa às 09:00', () => {
    const draft = createInitialDraft(local(2026, 12, 10), local(2026, 12, 6, 14, 20));
    expect(draft.startAt).toBe(local(2026, 12, 10, 9));
    expect(draft.endAt - draft.startAt).toBe(DEFAULT_EVENT_DURATION_MS);
  });

  it('aceita qualquer instante do dia (normaliza para o início do dia)', () => {
    const draft = createInitialDraft(local(2026, 12, 10, 17, 45), local(2026, 12, 6, 14, 20));
    expect(draft.startAt).toBe(local(2026, 12, 10, 9));
  });

  it('dia sem meia-noite (horário de verão): a sugestão continua no mesmo dia', () => {
    // 2018-11-04 em São Paulo: 00:00 pulou para 01:00.
    const draft = createInitialDraft(local(2018, 11, 4, 12), local(2018, 11, 4, 1, 20));
    expect(new Date(draft.startAt).getDate()).toBe(4);
    expect(new Date(draft.startAt).getHours()).toBe(2);
  });
});

describe('changeDraftStart / changeDraftEnd', () => {
  const draft = {
    title: 'Reunião',
    notes: '',
    startAt: local(2026, 12, 6, 9),
    endAt: local(2026, 12, 6, 10, 30),
    recurrence: null,
  };

  it('mudar o início leva o fim junto, mantendo a duração', () => {
    const next = changeDraftStart(draft, local(2026, 12, 7, 14));
    expect(next.startAt).toBe(local(2026, 12, 7, 14));
    expect(next.endAt).toBe(local(2026, 12, 7, 15, 30));
    expect(next.title).toBe('Reunião');
  });

  it('mudar o fim não mexe no início, mesmo que fique inválido', () => {
    const next = changeDraftEnd(draft, local(2026, 12, 6, 8));
    expect(next.startAt).toBe(draft.startAt);
    expect(next.endAt).toBe(local(2026, 12, 6, 8));
    expect(validateEventFields(draftToNewEvent(next, GENERAL))).toContainEqual({
      field: 'endAt',
      rule: 'after_start',
    });
  });

  it('repetição semanal: o dia padrão acompanha o novo início', () => {
    const weekly = changeDraftStart(
      { ...draft, recurrence: { frequency: 'weekly', weekdays: [0], end: { kind: 'never' } } },
      local(2026, 12, 9, 9), // quarta
    );
    expect(weekly.recurrence?.weekdays).toEqual([3]);
  });

  it('não altera o rascunho original', () => {
    changeDraftStart(draft, local(2026, 12, 7, 14));
    expect(draft.endAt).toBe(local(2026, 12, 6, 10, 30));
  });
});

describe('draftToNewEvent', () => {
  it('cria evento do módulo Geral, tipo genérico', () => {
    const input = draftToNewEvent(
      {
        title: 'Pagar conta',
        notes: 'Boleto da luz',
        startAt: local(2026, 12, 6, 9),
        endAt: local(2026, 12, 6, 9) + HOUR,
        recurrence: null,
      },
      GENERAL,
    );
    expect(input).toEqual({
      moduleType: 'general',
      kind: 'generic',
      title: 'Pagar conta',
      notes: 'Boleto da luz',
      startAt: local(2026, 12, 6, 9),
      endAt: local(2026, 12, 6, 10),
    });
    expect(validateEventFields(input)).toEqual([]);
  });

  it('rascunho inicial sem título não passa na validação', () => {
    const draft = createInitialDraft(local(2026, 12, 6), local(2026, 12, 6, 14));
    expect(validateEventFields(draftToNewEvent(draft, GENERAL))).toEqual([
      { field: 'title', rule: 'required' },
    ]);
  });

  it('usa o módulo e o tipo escolhidos (Treino)', () => {
    const input = draftToNewEvent(
      {
        title: 'Treino A',
        notes: '',
        startAt: local(2026, 12, 6, 7),
        endAt: local(2026, 12, 6, 8),
        recurrence: null,
      },
      { moduleType: 'health', kind: 'workout' },
    );
    expect(input).toMatchObject({ moduleType: 'health', kind: 'workout', title: 'Treino A' });
    expect(validateEventFields(input)).toEqual([]);
  });
});

describe('parseDayParam', () => {
  const now = local(2026, 12, 6, 14, 20);
  const today = local(2026, 12, 6);

  it('lê o instante e normaliza para o início do dia', () => {
    expect(parseDayParam(String(local(2026, 12, 10, 15)), now)).toBe(local(2026, 12, 10));
  });

  it('usa o primeiro valor quando vem repetido', () => {
    expect(parseDayParam([String(local(2026, 12, 10)), '0'], now)).toBe(local(2026, 12, 10));
  });

  it.each([
    ['ausente', undefined],
    ['vazio', ''],
    ['só espaços', '  '],
    ['texto', 'amanhã'],
    ['negativo', '-5'],
    ['fracionado', '1.5'],
    ['lista vazia', []],
  ])('cai em hoje quando o parâmetro é %s', (_label, value) => {
    expect(parseDayParam(value, now)).toBe(today);
  });
});

describe('edição: draftFromEvent / draftToPatch', () => {
  let harness: RepositoryHarness;
  let events: EventRepository;
  let saved: AgendaEvent;

  beforeEach(async () => {
    harness = await createRepositoryHarness();
    events = createEventRepository(harness.deps);
    saved = await events.create({
      moduleType: 'general',
      kind: 'generic',
      title: 'Dentista',
      notes: 'Levar exames',
      startAt: local(2026, 12, 8, 14),
      endAt: local(2026, 12, 8, 15),
    });
  });

  afterEach(() => harness.close());

  it('abre o formulário com os valores salvos', () => {
    expect(draftFromEvent(saved)).toEqual({
      title: 'Dentista',
      notes: 'Levar exames',
      startAt: local(2026, 12, 8, 14),
      endAt: local(2026, 12, 8, 15),
      recurrence: null,
    });
  });

  it('repetição: abre com a regra a partir dela', () => {
    const rule = { frequency: 'daily', weekdays: [], end: { kind: 'never' } } as const;
    expect(draftFromEvent(saved, rule).recurrence).toBe(rule);
  });

  it('sameEventFields ignora espaços nas pontas e compara horários', () => {
    const draft = draftFromEvent(saved);
    expect(sameEventFields(draft, { ...draft, title: ' Dentista ', notes: 'Levar exames ' })).toBe(
      true,
    );
    expect(sameEventFields(draft, { ...draft, title: 'Dentista 2' })).toBe(false);
    expect(sameEventFields(draft, { ...draft, endAt: draft.endAt + 1 })).toBe(false);
  });

  it('evento sem notas vira campo vazio', async () => {
    const withoutNotes = await events.update(saved.id, { notes: null });
    expect(draftFromEvent(withoutNotes!).notes).toBe('');
  });

  it('salvar sem mexer em nada não grava no banco', async () => {
    harness.recorder.queries.length = 0;
    const result = await events.update(saved.id, draftToPatch(draftFromEvent(saved)));
    expect(result).toEqual(saved);
    expect(harness.recorder.queries.some((query) => query.sql.startsWith('UPDATE'))).toBe(false);
  });

  it('grava só o que mudou e apagar as notas vira null', async () => {
    harness.clock.advance(60_000);
    const draft = changeDraftStart(
      { ...draftFromEvent(saved), title: '  Dentista (retorno) ', notes: '   ' },
      local(2026, 12, 9, 10),
    );
    const updated = await events.update(saved.id, draftToPatch(draft));
    expect(updated).toMatchObject({
      id: saved.id,
      title: 'Dentista (retorno)',
      notes: null,
      startAt: local(2026, 12, 9, 10),
      endAt: local(2026, 12, 9, 11),
      moduleType: 'general',
      kind: 'generic',
    });
    expect(updated!.updatedAt).toBeGreaterThan(saved.updatedAt);
  });

  it('evento excluído não pode ser editado (null)', async () => {
    await events.softDelete(saved.id);
    expect(await events.update(saved.id, draftToPatch(draftFromEvent(saved)))).toBeNull();
  });

  it('a validação usa o módulo e o tipo do evento', () => {
    const fields = draftFieldsToValidate(draftFromEvent(saved), saved);
    expect(fields).toEqual({
      moduleType: 'general',
      kind: 'generic',
      title: 'Dentista',
      startAt: saved.startAt,
      endAt: saved.endAt,
    });
    expect(validateEventFields(fields)).toEqual([]);
  });

  it('parseEventIdParam aceita o ID gerado e recusa o resto', () => {
    expect(parseEventIdParam(saved.id)).toBe(saved.id);
    expect(parseEventIdParam([saved.id])).toBe(saved.id);
    expect(parseEventIdParam(undefined)).toBeNull();
    expect(parseEventIdParam('')).toBeNull();
    expect(parseEventIdParam('abc')).toBeNull();
    expect(parseEventIdParam(saved.id.toUpperCase())).toBeNull();
    expect(parseEventIdParam('00000000-0000-4000-8000-000000000000')).toBeNull(); // v4
  });
});
