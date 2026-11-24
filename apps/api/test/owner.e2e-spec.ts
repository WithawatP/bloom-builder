import type {
  AdminCustomer,
  AdminCustomerPage,
  ApiError,
  AuthResponse,
  Team,
} from '@bloom-builder/shared';
import { Types } from 'mongoose';
import request from 'supertest';
import { TeamService } from '../src/team/team.service';
import { OwnerService } from '../src/users/owner.service';
import {
  bearer,
  closeTestApp,
  createAdmin,
  createTestApp,
  registerUnverified,
  type SignedIn,
  type TestContext,
  verifyEmail,
} from './utils/test-app';

const OWNER_EMAIL = 'owner@example.com';
const PASSWORD = 'owner password 123';

// The owner (OWNER_EMAIL) is always an active, confirmed admin: promoted at boot and on sign-in
// once the email is confirmed, and no route can remove, disable or re-invite it.
describe('owner (e2e)', () => {
  let ctx: TestContext;
  let owner: { userId: string; accessToken: string };
  let admin: SignedIn;
  const http = () => request(ctx.app.getHttpServer());
  const users = () => ctx.connection.collection('users');
  const ownerDoc = () => users().findOne({ email: OWNER_EMAIL });

  async function login(): Promise<AuthResponse> {
    const res = await http()
      .post('/auth/login')
      .send({ email: OWNER_EMAIL, password: PASSWORD })
      .expect(200);
    return res.body as AuthResponse;
  }

  function expectOwnerProtected(res: request.Response): void {
    expect(res.status).toBe(403);
    expect((res.body as ApiError).code).toBe('OWNER_PROTECTED');
  }

  beforeAll(async () => {
    ctx = await createTestApp({ env: { OWNER_EMAIL: OWNER_EMAIL.toUpperCase() } });
    admin = await createAdmin(ctx);
  });
  afterAll(async () => {
    await closeTestApp(ctx);
  });

  it('signing up with the owner email: still a customer until the link is opened, then an admin', async () => {
    await registerUnverified(ctx, { email: OWNER_EMAIL, password: PASSWORD, name: 'Owner' });
    // Anyone can sign up with this address; an unconfirmed account is never promoted.
    await ctx.app.get(OwnerService).onApplicationBootstrap();
    expect(await ownerDoc()).toMatchObject({ role: 'customer', emailVerifiedAt: null });

    const res = await verifyEmail(ctx, OWNER_EMAIL);
    expect(res.body.user.role).toBe('admin');
    const doc = await ownerDoc();
    expect(doc).toMatchObject({ role: 'admin', isDisabled: false });
    expect(doc?.emailVerifiedAt).toBeInstanceOf(Date);
    expect(doc?.adminSince).toBeInstanceOf(Date);
    expect(doc).not.toHaveProperty('unverifiedExpiresAt');
    owner = { userId: res.body.user.id, accessToken: res.body.accessToken };
  });

  it('boot restores the owner (idempotent, keeps adminSince)', async () => {
    const before = await ownerDoc();
    await users().updateOne(
      { email: OWNER_EMAIL },
      { $set: { role: 'customer', isDisabled: true, adminSince: null } },
    );
    const service = ctx.app.get(OwnerService);
    await service.onApplicationBootstrap();
    const restored = await ownerDoc();
    expect(restored).toMatchObject({ role: 'admin', isDisabled: false });

    await service.onApplicationBootstrap();
    const again = await ownerDoc();
    expect(again?.adminSince).toEqual(restored?.adminSince);
    expect(again?.emailVerifiedAt).toEqual(before?.emailVerifiedAt);
    owner.accessToken = (await login()).accessToken;
  });

  it('cannot be removed from the team, disabled or invited — by any admin', async () => {
    expectOwnerProtected(
      await http().delete(`/admin/team/members/${owner.userId}`).set(bearer(admin.accessToken)),
    );
    expectOwnerProtected(
      await http()
        .patch(`/admin/customers/${owner.userId}`)
        .set(bearer(admin.accessToken))
        .send({ isDisabled: true }),
    );
    expectOwnerProtected(
      await http()
        .post('/admin/team/invites')
        .set(bearer(admin.accessToken))
        .send({ email: OWNER_EMAIL, locale: 'th' }),
    );
    // Straight through the service too, as a concurrent request would.
    await expect(
      ctx.app.get(TeamService).removeAdmin(admin.userId, owner.userId),
    ).rejects.toMatchObject({ response: { code: 'OWNER_PROTECTED' } });

    // Name and phone stay editable.
    await http()
      .patch(`/admin/customers/${owner.userId}`)
      .set(bearer(admin.accessToken))
      .send({ name: 'Shop owner' })
      .expect(200);

    expect(await ownerDoc()).toMatchObject({ role: 'admin', isDisabled: false });
    const signedIn = await login();
    expect(signedIn.user.role).toBe('admin');
    await http().get('/admin/team').set(bearer(signedIn.accessToken)).expect(200);
  });

  it('is flagged in the team and the customer list', async () => {
    const team = (await http().get('/admin/team').set(bearer(admin.accessToken)).expect(200))
      .body as Team;
    expect(team.members.find((m) => m.id === owner.userId)?.isOwner).toBe(true);
    expect(team.members.find((m) => m.id === admin.userId)?.isOwner).toBe(false);

    const page = (
      await http()
        .get(`/admin/customers?q=${encodeURIComponent(OWNER_EMAIL)}`)
        .set(bearer(admin.accessToken))
        .expect(200)
    ).body as AdminCustomerPage;
    expect(page.items.map((c) => c.isOwner)).toEqual([true]);
    const detail = (
      await http()
        .get(`/admin/customers/${owner.userId}`)
        .set(bearer(admin.accessToken))
        .expect(200)
    ).body as AdminCustomer;
    expect(detail.isOwner).toBe(true);
  });

  it('two admins disabling each other at once: the owner still signs in and runs the shop', async () => {
    const [a, b] = [await createAdmin(ctx), await createAdmin(ctx)];
    await Promise.allSettled([
      http()
        .patch(`/admin/customers/${b.userId}`)
        .set(bearer(a.accessToken))
        .send({ isDisabled: true }),
      http()
        .patch(`/admin/customers/${a.userId}`)
        .set(bearer(b.accessToken))
        .send({ isDisabled: true }),
    ]);
    const signedIn = await login();
    await http().get('/admin/team').set(bearer(signedIn.accessToken)).expect(200);
    // …and can bring them back.
    for (const id of [a.userId, b.userId]) {
      await http()
        .patch(`/admin/customers/${id}`)
        .set(bearer(signedIn.accessToken))
        .send({ isDisabled: false })
        .expect(200);
    }
  });

  it('even after the role was changed in the database, signing in restores it', async () => {
    await users().updateOne(
      { _id: new Types.ObjectId(owner.userId) },
      { $set: { role: 'customer', adminSince: null } },
    );
    expect((await login()).user.role).toBe('admin');
  });
});
