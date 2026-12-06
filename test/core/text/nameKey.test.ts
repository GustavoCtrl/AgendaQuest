import { toNameKey } from '@/core/text/nameKey';

describe('toNameKey', () => {
  it.each([
    ['  Elevação   Lateral ', 'elevacao lateral'],
    ['SUPINO RETO', 'supino reto'],
    ['Ñandu Çedilha Über', 'nandu cedilha uber'],
    ['Café com\tleite\n', 'cafe com leite'], // NBSP, tab e quebra de linha viram um espaço
    ['İstanbul', 'istanbul'], // toLowerCase('İ') = 'i' + U+0307: a marca também sai
    ['Pull-up', 'pull-up'],
    ['Supino 45°', 'supino 45°'],
    ['   ', ''],
  ])('%p → %p', (input, expected) => {
    expect(toNameKey(input)).toBe(expected);
  });

  it('entrada em NFC ou NFD gera a mesma chave', () => {
    const composed = 'Ação'.normalize('NFC');
    const decomposed = 'Ação'.normalize('NFD');
    expect(composed).not.toBe(decomposed);
    expect(toNameKey(decomposed)).toBe(toNameKey(composed));
  });

  it('caracteres não latinos saem recompostos (NFC)', () => {
    expect(toNameKey('한국어'.normalize('NFD'))).toBe('한국어'.normalize('NFC'));
  });

  it('mantém pontuação: "Pull-up" e "Pull up" são nomes diferentes', () => {
    expect(toNameKey('Pull-up')).not.toBe(toNameKey('Pull up'));
  });

  it('é idempotente', () => {
    for (const input of ['  Elevação Lateral', 'İstanbul', 'Pull-up', 'Café com leite']) {
      expect(toNameKey(toNameKey(input))).toBe(toNameKey(input));
    }
  });
});
