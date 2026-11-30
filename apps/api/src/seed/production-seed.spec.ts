import { assertProductionSeedAllowed, CONFIRM_PRODUCTION_FLAG } from './production-seed';

describe('assertProductionSeedAllowed (M7)', () => {
  it('needs a -prod database and the confirmation flag', () => {
    expect(() =>
      assertProductionSeedAllowed('bloom-builder-prod', [CONFIRM_PRODUCTION_FLAG]),
    ).not.toThrow();
    expect(() => assertProductionSeedAllowed('bloom-builder-prod', [])).toThrow(
      /--confirm-production/,
    );
    for (const name of ['bloom-builder-dev', 'bloom-builder-test', 'bloom-builder', 'prod-copy']) {
      expect(() => assertProductionSeedAllowed(name, [CONFIRM_PRODUCTION_FLAG])).toThrow(
        /ending in -prod/,
      );
    }
  });

  it('takes neither demo orders nor a catalog reset', () => {
    for (const flag of ['--demo-orders', '--reset-catalog']) {
      expect(() =>
        assertProductionSeedAllowed('bloom-builder-prod', [CONFIRM_PRODUCTION_FLAG, flag]),
      ).toThrow(flag);
    }
  });
});
