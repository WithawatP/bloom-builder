// @vitest-environment node
import { databaseName, testDatabaseName, withDatabase } from './e2e-env';

const ATLAS_SEED_LIST =
  'mongodb://user:pass@ac-0.example.mongodb.net:27017,ac-1.example.mongodb.net:27017/bloom-builder?ssl=true&replicaSet=atlas-x-shard-0&authSource=admin';
const ATLAS_SRV =
  'mongodb+srv://user:pass@cluster0.example.mongodb.net/bloom-builder-dev?retryWrites=true&w=majority';

describe('e2e test database', () => {
  it('swaps only the database name, keeping hosts and options', () => {
    expect(withDatabase(ATLAS_SEED_LIST, 'bloom-builder-test')).toBe(
      'mongodb://user:pass@ac-0.example.mongodb.net:27017,ac-1.example.mongodb.net:27017/bloom-builder-test?ssl=true&replicaSet=atlas-x-shard-0&authSource=admin',
    );
    expect(withDatabase(ATLAS_SRV, 'bloom-builder-test')).toBe(
      'mongodb+srv://user:pass@cluster0.example.mongodb.net/bloom-builder-test?retryWrites=true&w=majority',
    );
    expect(withDatabase('mongodb+srv://u:p@c.example.net', 'x')).toBe(
      'mongodb+srv://u:p@c.example.net/x',
    );
  });

  it('reads the database name', () => {
    expect(databaseName(ATLAS_SEED_LIST)).toBe('bloom-builder');
    expect(databaseName(ATLAS_SRV)).toBe('bloom-builder-dev');
  });

  it('names the test database after the dev one, never the same', () => {
    expect(testDatabaseName('bloom-builder-dev')).toBe('bloom-builder-test');
    expect(testDatabaseName('bloom_builder_dev')).toBe('bloom_builder_test');
    expect(testDatabaseName('bloom-builder')).toBe('bloom-builder-test');
    expect(testDatabaseName('')).toBe('bloom-builder-test');
  });
});
