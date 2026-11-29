import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

/**
 * (M7) The Vercel function must load where require() of an ES module is not allowed — Vercel's
 * runtime refused the CommonJS build (ERR_REQUIRE_ESM) that passed every local test. This builds
 * dist/serverless/index.mjs and runs api/index.mjs with --no-experimental-require-module
 * (scripts/smoke-serverless.mjs explains each check).
 */
describe('Vercel function bundle (scripts/smoke-serverless.mjs)', () => {
  it('builds and serves /health without require(esm)', () => {
    const result = spawnSync(
      process.execPath,
      [join(__dirname, '..', 'scripts', 'smoke-serverless.mjs')],
      {
        cwd: join(__dirname, '..'),
        encoding: 'utf8',
        timeout: 110_000,
      },
    );
    const output = `${result.stdout}\n${result.stderr}`;
    if (result.status !== 0)
      throw new Error(`smoke test failed (exit ${result.status}):\n${output}`);
    expect(output).toContain('Serverless smoke test passed');
  });
});
