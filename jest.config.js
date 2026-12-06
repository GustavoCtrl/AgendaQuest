/**
 * Testes ficam em test/ (espelhando src/), compilados com test/tsconfig.json (tipos jest + node).
 * O preset jest-expo já aplica o babel-preset-expo e o alias "@/" do tsconfig.
 *
 * Fuso fixo: os testes de calendário dependem do fuso local e não podem variar com a máquina.
 * São Paulo tem histórico de horário de verão com troca à MEIA-NOITE (até 2019), o caso mais difícil.
 */
process.env.TZ = 'America/Sao_Paulo';

/**
 * @type {import('jest').Config}
 */
module.exports = {
  preset: 'jest-expo',
  testMatch: ['<rootDir>/test/**/*.test.ts?(x)'],
  clearMocks: true,
};
