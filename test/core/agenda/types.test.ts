import { MAX_EVENT_SPAN_MS, parseModuleKind } from '@/core/agenda/types';

describe('parseModuleKind', () => {
  it.each([
    ['general', 'generic'],
    ['health', 'workout'],
    ['health', 'body_check'],
    ['study', 'study_block'],
    ['study', 'review'],
    ['study', 'interleaving'],
  ])('aceita %s/%s', (moduleType, kind) => {
    expect(parseModuleKind(moduleType, kind)).toEqual({ moduleType, kind });
  });

  it.each([
    ['health', 'review'],
    ['study', 'workout'],
    ['finance', 'generic'],
    ['toString', 'generic'],
    ['__proto__', 'generic'],
  ])('rejeita %s/%s', (moduleType, kind) => {
    expect(parseModuleKind(moduleType, kind)).toBeNull();
  });
});

describe('MAX_EVENT_SPAN_MS', () => {
  it('vale 7 dias, o mesmo literal do CHECK em events (0001)', () => {
    expect(MAX_EVENT_SPAN_MS).toBe(604_800_000);
  });
});
