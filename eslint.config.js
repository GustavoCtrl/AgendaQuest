const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierRecommended = require('eslint-plugin-prettier/recommended');

const FEATURE_MODULES = ['general', 'health', 'study'];

module.exports = defineConfig([
  globalIgnores(['dist/*', '.expo/*', 'coverage/*', 'android/*', 'ios/*']),
  expoConfig,
  prettierRecommended,
  {
    files: ['src/**/*.{ts,tsx}', 'test/**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        // Cada arquivo usa o tsconfig mais próximo (raiz para src/, test/tsconfig.json para test/).
        projectService: true,
        tsconfigRootDir: __dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { fixStyle: 'separate-type-imports' },
      ],
      // Promises esquecidas quebram a atomicidade das transações e engolem erros.
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
    },
  },
  {
    // Fronteiras da arquitetura (spec 6.4).
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'import/no-restricted-paths': [
        'error',
        {
          zones: [
            {
              target: './src/core',
              from: ['./src/modules', './src/components', './src/app', './src/devtools'],
              message: 'core/ é a base: não pode depender de modules/, components/ ou app/.',
            },
            {
              target: ['./src/components', './src/modules'],
              from: './src/devtools',
              message: 'devtools/ é só para desenvolvimento: usado pelas telas de dev em app/.',
            },
            {
              target: './src/components',
              from: ['./src/modules', './src/app'],
              message: 'components/ é reutilizável: não pode depender de modules/ ou app/.',
            },
            {
              target: './src/modules',
              from: './src/app',
              message: 'modules/ não pode depender das rotas em app/.',
            },
            ...FEATURE_MODULES.map((name) => ({
              target: `./src/modules/${name}`,
              from: './src/modules',
              except: [`./${name}`],
              message:
                'Módulos são desacoplados: compartilhe via core/ em vez de importar outro módulo.',
            })),
          ],
        },
      ],
    },
  },
]);
