import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from 'next/constants';
import { describe, expect, it } from 'vitest';
import { pageExtensionsFor } from './next.config';

// /[locale]/dev/sounds is `page.dev.tsx`: a page under `next dev` only. A production build does not
// know the extension, so the route 404s and its code is not bundled (pnpm check:dev-pages proves
// it on a real build).
describe('development-only pages', () => {
  it('`.dev.tsx` pages exist under next dev', () => {
    expect(pageExtensionsFor(PHASE_DEVELOPMENT_SERVER)).toContain('dev.tsx');
  });

  it('a production build has no `.dev.tsx` pages', () => {
    expect(pageExtensionsFor(PHASE_PRODUCTION_BUILD)).not.toContain('dev.tsx');
    expect(pageExtensionsFor('phase-production-server')).not.toContain('dev.tsx');
  });
});
