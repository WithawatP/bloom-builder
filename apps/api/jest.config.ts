import type { Config } from 'jest';

// Runs unit specs (src/**/*.spec.ts) and e2e specs (test/**/*.e2e-spec.ts) in one `pnpm test`.
const config: Config = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '(src/.*\\.spec|test/.*\\.e2e-spec)\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': 'ts-jest',
  },
  // Allow ESM-style '.js' specifiers that point at .ts sources.
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  collectCoverageFrom: ['src/**/*.(t|j)s'],
  coverageDirectory: './coverage',
  testEnvironment: 'node',
  // The first run downloads a mongod binary for mongodb-memory-server.
  testTimeout: 120_000,
};

export default config;
