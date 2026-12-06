/**
 * Testes ficam em test/ (espelhando src/), compilados com test/tsconfig.json (tipos jest + node).
 * O preset jest-expo já aplica o babel-preset-expo e o alias "@/" do tsconfig.
 *
 * @type {import('jest').Config}
 */
module.exports = {
  preset: 'jest-expo',
  testMatch: ['<rootDir>/test/**/*.test.ts?(x)'],
  clearMocks: true,
};
