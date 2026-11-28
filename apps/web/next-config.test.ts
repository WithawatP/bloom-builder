import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from 'next/constants';
import { describe, expect, it } from 'vitest';
// The matcher Next uses for `headers()` sources (path-to-regexp v6, bundled with Next).
// @ts-expect-error -- Next ships this compiled module without types.
import { pathToRegexp } from 'next/dist/compiled/path-to-regexp';
import { pageExtensionsFor, VERSIONED_MODEL_SOURCE } from './next.config';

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

// Versioned models are cached for a year (M6.5); the unversioned ones (wrap, cloud, fillers) keep
// Next's default (revalidate every time).
describe('model caching', () => {
  const regexp: RegExp = pathToRegexp(VERSIONED_MODEL_SOURCE, []);
  it('matches versioned flower models only', () => {
    expect(regexp.test('/models/flower_rose.v1.glb')).toBe(true);
    expect(regexp.test('/models/flower_gypsophila.v12.glb')).toBe(true);
    expect(regexp.test('/models/wrap_large.glb')).toBe(false);
    expect(regexp.test('/models/flower_tulip.glb')).toBe(false);
    expect(regexp.test('/models/sub/flower_rose.v1.glb')).toBe(false);
  });
});
