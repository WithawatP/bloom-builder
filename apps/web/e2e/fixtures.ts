import { test as base } from '@playwright/test';
import { DEV_API_URL, E2E_API_URL } from './e2e-env';

export { expect } from '@playwright/test';
export type { Page } from '@playwright/test';

/**
 * `test` with the browser's api calls rerouted from the dev api to the e2e api (test database).
 * Use `api` (= E2E_API_URL) for calls made from the spec itself.
 */
export const test = base.extend<{ api: string }>({
  api: E2E_API_URL,
  // (`provide` is Playwright's `use`; renamed so the React hooks lint rule leaves it alone)
  context: async ({ context }, provide) => {
    await context.route(`${DEV_API_URL}/**`, (route) =>
      route.continue({ url: E2E_API_URL + route.request().url().slice(DEV_API_URL.length) }),
    );
    await provide(context);
  },
});
