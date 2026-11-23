// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type * as StripePure from '@stripe/stripe-js/pure';
import { describe, expect, it, vi } from 'vitest';
import { createStripeLoader, StripeLoadError } from './stripe';

type PureModule = typeof StripePure;

/** A fake `@stripe/stripe-js/pure` whose loadStripe answers with each value in turn. */
function fakePure(...answers: Array<object | null | Error>) {
  const loadStripe = vi.fn(async () => {
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return next ?? null;
  });
  const importPure = vi.fn(async () => ({ loadStripe }) as unknown as PureModule);
  return { importPure, loadStripe };
}

describe('createStripeLoader', () => {
  it('imports nothing until it is called', () => {
    const { importPure } = fakePure({});
    createStripeLoader('pk_test_x', importPure);
    expect(importPure).not.toHaveBeenCalled();
  });

  it('loads once and shares the result', async () => {
    const stripe = { confirmPromptPayPayment: vi.fn() };
    const { importPure, loadStripe } = fakePure(stripe);
    const load = createStripeLoader('pk_test_x', importPure);
    await expect(Promise.all([load(), load()])).resolves.toEqual([stripe, stripe]);
    await expect(load()).resolves.toBe(stripe);
    expect(loadStripe).toHaveBeenCalledTimes(1);
    expect(loadStripe).toHaveBeenCalledWith('pk_test_x');
  });

  it('without a publishable key it fails without loading Stripe.js', async () => {
    const { importPure } = fakePure({});
    await expect(createStripeLoader('', importPure)()).rejects.toBeInstanceOf(StripeLoadError);
    expect(importPure).not.toHaveBeenCalled();
  });

  it('a failed load rejects with StripeLoadError, and the next call tries again', async () => {
    const stripe = {};
    const { importPure, loadStripe } = fakePure(new Error('Failed to load Stripe.js'), stripe);
    const load = createStripeLoader('pk_test_x', importPure);
    await expect(load()).rejects.toBeInstanceOf(StripeLoadError);
    await expect(load()).resolves.toBe(stripe);
    expect(loadStripe).toHaveBeenCalledTimes(2);
  });

  it('a null Stripe (no window) is a failure too', async () => {
    const { importPure } = fakePure(null);
    await expect(createStripeLoader('pk_test_x', importPure)()).rejects.toBeInstanceOf(
      StripeLoadError,
    );
  });
});

describe('Stripe.js is only reachable through lib/checkout/stripe.ts', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const skip = new Set(['node_modules', 'e2e', 'scripts', 'test-results', 'public']);
  const sources: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!skip.has(entry.name) && !entry.name.startsWith('.')) walk(join(dir, entry.name));
      } else if (/\.(ts|tsx|mts|js|mjs)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
        sources.push(join(dir, entry.name));
      }
    }
  };
  walk(root);
  const rel = (file: string) => relative(root, file).split(sep).join('/');

  it('no other web source mentions @stripe/stripe-js', () => {
    expect(sources.map(rel)).toContain('lib/checkout/stripe.ts');
    const offenders = sources
      .filter((file) => rel(file) !== 'lib/checkout/stripe.ts')
      .filter((file) => readFileSync(file, 'utf8').includes('@stripe/stripe-js'))
      .map(rel);
    expect(offenders).toEqual([]);
  });

  it('the loader imports only types statically, and the side-effect-free entry on demand', () => {
    const code = readFileSync(join(root, 'lib/checkout/stripe.ts'), 'utf8');
    const statics = [
      ...code.matchAll(/^import\s+(type\s+)?[^;]*?from\s+'@stripe\/stripe-js[^']*'/gm),
    ];
    expect(statics.length).toBeGreaterThan(0);
    expect(statics.every((m) => m[1])).toBe(true);
    const dynamics = [...code.matchAll(/import\('(@stripe\/stripe-js[^']*)'\)/g)].map((m) => m[1]);
    expect(dynamics).toEqual(['@stripe/stripe-js/pure']);
  });
});
