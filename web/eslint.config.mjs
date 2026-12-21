import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/**', 'node_modules/**'] },
  js.configs.recommended,
  {
    files: ['app.js', 'js/**/*.js'],
    languageOptions: { sourceType: 'module', globals: globals.browser },
  },
];
