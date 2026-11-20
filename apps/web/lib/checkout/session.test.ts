import { checkoutSession } from './session';

describe('checkoutSession', () => {
  beforeEach(() => sessionStorage.clear());

  it('keeps the checkout draft until cleared', () => {
    expect(checkoutSession.draft()).toBeNull();
    checkoutSession.setDraft({ snapshot: 'data:image/png;base64,AAAA', sourcePresetId: 'p1' });
    expect(checkoutSession.draft()).toEqual({
      snapshot: 'data:image/png;base64,AAAA',
      sourcePresetId: 'p1',
    });
    checkoutSession.setDraft(null);
    expect(checkoutSession.draft()).toBeNull();
  });

  it('returns the pending payment only for its own order', () => {
    checkoutSession.setPayment({
      orderId: 'o1',
      provider: 'mock',
      clientSecret: null,
      mockPaymentId: 'mock_1',
    });
    expect(checkoutSession.payment('o1')?.mockPaymentId).toBe('mock_1');
    expect(checkoutSession.payment('o2')).toBeNull();
  });

  it('survives broken storage contents', () => {
    sessionStorage.setItem('bb_checkout', '{not json');
    expect(checkoutSession.draft()).toBeNull();
  });
});
