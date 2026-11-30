import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

/**
 * (M7) The Vercel function as Vercel deploys and runs it. Two builds passed every local test and
 * still answered 500 there: a CommonJS build (ERR_REQUIRE_ESM) and one whose @bloom-builder/shared
 * import Vercel's builder rewrote to CommonJS ("does not provide an export named"). This builds
 * dist/serverless/index.mjs, copies only the traced files outside the workspace with that rewrite
 * applied, and runs them on Node 22 with --no-experimental-require-module
 * (scripts/smoke-serverless.mjs explains each check).
 */
describe('Vercel function bundle (scripts/smoke-serverless.mjs)', () => {
  it('builds, traces and serves /health like Vercel', () => {
    const result = spawnSync(
      process.execPath,
      [join(__dirname, '..', 'scripts', 'smoke-serverless.mjs')],
      {
        cwd: join(__dirname, '..'),
        encoding: 'utf8',
        timeout: 240_000,
      },
    );
    const output = `${result.stdout}\n${result.stderr}`;
    if (result.status !== 0)
      throw new Error(`smoke test failed (exit ${result.status}):\n${output}`);
    expect(output).toContain('Serverless smoke test passed');
  });
});
