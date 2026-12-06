import {
  GENERIC_VALIDATION_MESSAGE,
  messagesByField,
  validationMessage,
} from '@/components/validationMessages';
import type { EventFieldsToValidate } from '@/core/agenda/eventValidation';
import { validateEventFields } from '@/core/agenda/eventValidation';
import { MAX_EVENT_SPAN_MS } from '@/core/agenda/types';

const valid: EventFieldsToValidate = {
  moduleType: 'general',
  kind: 'generic',
  title: 'Reunião',
  startAt: 1_000_000,
  endAt: 2_000_000,
};

describe('validationMessage', () => {
  it('toda regra que validateEventFields produz tem texto próprio', () => {
    const variants: EventFieldsToValidate[] = [
      { ...valid, kind: 'desconhecido' },
      { ...valid, title: '   ' },
      { ...valid, startAt: -1, endAt: Number.NaN },
      { ...valid, endAt: valid.startAt },
      { ...valid, endAt: valid.startAt + MAX_EVENT_SPAN_MS + 1 },
    ];
    const issues = variants.flatMap(validateEventFields);
    const rules = new Set(issues.map((issue) => `${issue.field}:${issue.rule}`));

    expect([...rules].sort()).toEqual([
      'endAt:after_start',
      'endAt:invalid',
      'endAt:max_span',
      'kind:invalid',
      'startAt:invalid',
      'title:required',
    ]);
    for (const issue of issues) {
      expect(validationMessage(issue)).not.toBe(GENERIC_VALIDATION_MESSAGE);
    }
  });

  it('regra desconhecida cai na mensagem genérica', () => {
    expect(validationMessage({ field: 'title', rule: 'too_long' })).toBe(
      GENERIC_VALIDATION_MESSAGE,
    );
  });
});

describe('messagesByField', () => {
  it('mostra só a primeira mensagem de cada campo', () => {
    expect(
      messagesByField([
        { field: 'endAt', rule: 'after_start' },
        { field: 'endAt', rule: 'max_span' },
        { field: 'title', rule: 'required' },
      ]),
    ).toEqual({
      endAt: 'O fim precisa ser depois do início.',
      title: 'Dê um título ao evento.',
    });
  });

  it('sem problemas, nada a mostrar', () => {
    expect(messagesByField([])).toEqual({});
  });
});
