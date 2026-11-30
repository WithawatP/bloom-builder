// Vercel function entry (vercel.json rewrites every path here). An ES module: @nestjs/* are
// ESM-only and Vercel's Node does not allow require() of them. The app is built into
// dist/serverless/index.mjs by `pnpm build` (scripts/build-serverless.mjs); see src/serverless.ts.
export { handler as default } from '../dist/serverless/index.mjs';
