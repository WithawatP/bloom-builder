import { describe, expect, it } from 'vitest';
import type { BouquetSize } from '@/lib/builder/slots';
import { proceduralVariant, resolveFlowerModel, resolveWrapModel } from './registry';

describe('flower model registry', () => {
  it('uses the procedural placeholder while no .glb exists', () => {
    expect(resolveFlowerModel({ modelKey: 'rose_red' }, new Set())).toEqual({
      kind: 'procedural',
      variant: 'rose',
    });
  });

  it('loads /models/flower_<modelKey>.v<version>.glb once the model is available', () => {
    expect(resolveFlowerModel({ modelKey: 'peony' }, new Set(['peony']))).toEqual({
      kind: 'gltf',
      url: '/models/flower_peony.v1.glb',
    });
  });

  it('loads an alias from the model it shares (one .glb, recoloured)', () => {
    const available = new Set(['tulip']);
    expect(resolveFlowerModel({ modelKey: 'tulip_white' }, available)).toEqual({
      kind: 'gltf',
      url: '/models/flower_tulip.v1.glb',
    });
    expect(resolveFlowerModel({ modelKey: 'tulip' }, available)).toEqual({
      kind: 'gltf',
      url: '/models/flower_tulip.v1.glb',
    });
    // Without the shared model, the alias still gets its own placeholder shape.
    expect(resolveFlowerModel({ modelKey: 'tulip_white' }, new Set())).toEqual({
      kind: 'procedural',
      variant: 'tulip',
    });
  });

  it('picks a placeholder shape from the model key', () => {
    expect(proceduralVariant('rose_pink')).toBe('rose');
    expect(proceduralVariant('tulip_white')).toBe('tulip');
    expect(proceduralVariant('peony')).toBe('peony');
    expect(proceduralVariant('daisy')).toBe('daisy');
    expect(proceduralVariant('lily')).toBe('lily');
    expect(proceduralVariant('hydrangea')).toBe('hydrangea');
    expect(proceduralVariant('orchid')).toBe('generic');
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
