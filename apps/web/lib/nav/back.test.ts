import { describe, expect, it } from 'vitest';
import { parentPath, visit } from './back';

describe('parentPath', () => {
  it('maps each page to its parent', () => {
    expect(parentPath('/checkout')).toBe('/builder');
    expect(parentPath('/account/orders/0123456789abcdef01234567')).toBe('/account/orders');
    expect(parentPath('/account/orders')).toBe('/builder');
    expect(parentPath('/account/profile')).toBe('/builder');
    expect(parentPath('/account/presets')).toBe('/builder');
    expect(parentPath('/builder')).toBe('/');
    expect(parentPath('/login')).toBe('/');
  });
});

describe('visit', () => {
  it('pushes new pages, pops on going back, ignores reloads', () => {
    let stack = visit([], '/builder');
    stack = visit(stack, '/checkout');
    stack = visit(stack, '/orders/1');
    expect(stack).toEqual(['/builder', '/checkout', '/orders/1']);
    expect(visit(stack, '/orders/1')).toEqual(stack);
    expect(visit(stack, '/checkout')).toEqual(['/builder', '/checkout']);
    expect(visit(stack, '/orders')).toEqual(['/builder', '/checkout', '/orders/1', '/orders']);
  });

  it('keeps at most 50 entries', () => {
    let stack: string[] = [];
    for (let i = 0; i < 60; i++) stack = visit(stack, `/orders/${i}`);
    expect(stack).toHaveLength(50);
    expect(stack.at(-1)).toBe('/orders/59');
  });
});
