import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import base from '../../eslint.config.base.mjs';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  ...base,
  globalIgnores(['.next/**', '.next-prodcheck/**', 'out/**', 'build/**', 'next-env.d.ts']),
]);
