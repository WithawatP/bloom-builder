import { defineConfig } from 'tsup';

// Dual build: the NestJS api runs as CommonJS, the Next.js web app consumes ESM.
// `thai-address` is a separate entry so its dataset is only bundled where it is imported.
export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'thai-address/index': 'src/thai-address/index.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  target: 'es2022',
});
