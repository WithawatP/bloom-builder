import globals from 'globals';
import base from '../../eslint.config.base.mjs';

export default [
  ...base,
  // Maintenance scripts run in Node (e.g. scripts/build-thai-address.mjs).
  { files: ['scripts/**/*.mjs'], languageOptions: { globals: globals.node } },
];
