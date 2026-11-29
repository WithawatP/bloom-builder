import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

/** apps/api/.env, wherever the seed is started from. */
export const API_ENV_FILE = resolve(__dirname, '../../.env');

/**
 * The environment the seed reads its SEED_* values from: the .env file with the real environment
 * on top (a variable set in the shell wins, as with ConfigModule).
 *
 * The seed cannot rely on process.env after its module boots: ConfigModule with `validate` writes
 * back only the keys validateEnv returns, so SEED_* never reach process.env. SEED_* stay out of
 * validateEnv on purpose — the app itself does not need them.
 */
export function seedEnvSource(
  envFile: string = API_ENV_FILE,
  processEnv: NodeJS.ProcessEnv = process.env,
): Record<string, string | undefined> {
  const fromFile = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
  return { ...fromFile, ...processEnv };
}
