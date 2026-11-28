import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { BouquetSize } from '@/lib/builder/slots';
import { AVAILABLE_MODELS, FLOWER_MODEL_VERSIONS } from './available-models';
import { modelUrl, resolveFlowerModel, resolveWrapModel } from './registry';

describe('flower model registry', () => {
  it('uses the generic stand-in while no .glb exists', () => {
    expect(resolveFlowerModel({ modelKey: 'rose_red' }, new Set())).toEqual({ kind: 'procedural' });
    expect(resolveFlowerModel({ modelKey: 'orchid' })).toEqual({ kind: 'procedural' });
  });

  it('loads /models/flower_<key>.v<version>.glb once the model is available', () => {
    expect(resolveFlowerModel({ modelKey: 'daisy' })).toEqual({
      kind: 'gltf',
      url: `/models/flower_daisy.v${FLOWER_MODEL_VERSIONS.daisy}.glb`,
    });
    // A key without a listed version (e.g. a test set) is version 1.
    expect(modelUrl('orchid')).toBe('/models/flower_orchid.v1.glb');
  });

  it('loads colour variants from the model they share (one .glb, recoloured)', () => {
    const rose = `/models/flower_rose.v${FLOWER_MODEL_VERSIONS.rose}.glb`;
    for (const modelKey of ['rose_pink', 'rose_red', 'rose_white']) {
      expect(resolveFlowerModel({ modelKey })).toEqual({ kind: 'gltf', url: rose });
    }
    const tulip = `/models/flower_tulip.v${FLOWER_MODEL_VERSIONS.tulip}.glb`;
    expect(resolveFlowerModel({ modelKey: 'tulip_white' })).toEqual({ kind: 'gltf', url: tulip });
    expect(resolveFlowerModel({ modelKey: 'tulip' })).toEqual({ kind: 'gltf', url: tulip });
  });

  it('has a model for every flower in the seed catalog (M6.5)', () => {
    const seedKeys = [
      'rose_pink',
      'peony',
      'tulip',
      'daisy',
      'lily',
      'hydrangea',
      'rose_red',
      'tulip_white',
      'rose_white',
      'sunflower',
      'carnation',
      'gypsophila',
    ];
    for (const modelKey of seedKeys) {
      expect(resolveFlowerModel({ modelKey }).kind, modelKey).toBe('gltf');
    }
    expect(AVAILABLE_MODELS.size).toBe(9);
  });
});

describe('model files', () => {
  it('every listed flower model is in public/models under its version', () => {
    for (const key of AVAILABLE_MODELS) {
      const file = join(process.cwd(), 'public', modelUrl(key));
      expect(existsSync(file), file).toBe(true);
    }
  });
});

describe('wrap model registry', () => {
  it('uses the procedural wrap while no .glb exists', () => {
    const none = new Set<BouquetSize>();
    expect(resolveWrapModel('large', none)).toEqual({ kind: 'procedural' });
    expect(resolveWrapModel('small', none)).toEqual({ kind: 'procedural' });
  });

  it('loads /models/wrap_<size>.glb for the sizes that have one', () => {
    const available = new Set(['large'] as const);
    expect(resolveWrapModel('large', available)).toEqual({
      kind: 'gltf',
      url: '/models/wrap_large.glb',
    });
    expect(resolveWrapModel('small', available)).toEqual({ kind: 'procedural' });
  });
});
