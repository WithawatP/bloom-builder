import type { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { Env } from '../config/env';
import { InternalController } from './internal.controller';
import type { OrderExpiryService } from './order-expiry.service';

const SECRET = 'c'.repeat(40);

function controller(secret: string) {
  const run = jest.fn().mockResolvedValue({ expired: 0 });
  const config = { get: () => secret } as unknown as ConfigService<Env, true>;
  const ctrl = new InternalController({ run } as unknown as OrderExpiryService, config);
  return { ctrl, run };
}

const withAuth = (value?: string) =>
  ({ get: (name: string) => (name === 'authorization' ? value : undefined) }) as Request;

describe('InternalController (M7)', () => {
  it('has no route without CRON_SECRET', () => {
    const { ctrl, run } = controller('');
    expect(() => ctrl.expireReservations(withAuth(`Bearer ${SECRET}`))).toThrow(
      expect.objectContaining({ status: 404 }),
    );
    expect(run).not.toHaveBeenCalled();
  });

  it('runs the expiry only with the bearer secret', async () => {
    const { ctrl, run } = controller(SECRET);
    expect(() => ctrl.expireReservations(withAuth(`Bearer ${SECRET}x`))).toThrow(
      expect.objectContaining({ status: 401 }),
    );
    expect(run).not.toHaveBeenCalled();
    await expect(ctrl.expireReservations(withAuth(`Bearer ${SECRET}`))).resolves.toEqual({
      expired: 0,
    });
    expect(run).toHaveBeenCalledTimes(1);
  });
});
