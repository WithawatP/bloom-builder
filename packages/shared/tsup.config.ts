import { defineConfig } from 'tsup';

// Dual build: the NestJS api runs as CommonJS, the Next.js web app consumes ESM.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  target: 'es2022',
});
