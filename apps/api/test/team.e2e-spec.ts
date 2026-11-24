import {
  type ApiError,
  type AuthResponse,
  BRAND_NAME,
  type InviteInfo,
  type Team,
  type UserProfile,
} from '@bloom-builder/shared';
import { Types } from 'mongoose';
import request from 'supertest';
import { TeamService } from '../src/team/team.service';
import { migrateEmailVerified } from '../src/scripts/email-verified';
import {
  bearer,
  closeTestApp,
  createAdmin,
  createTestApp,
  emailToken,
  outbox,
  registerUnverified,
  registerUser,
  type SignedIn,
  type TestContext,
  uniqueEmail,
} from './utils/test-app';

// M5.2 back-office team: invitations by email (new and existing accounts), resend / cancel,
// removing an admin (not yourself, never the last one), the log, and roles applying at once.
describe('team (e2e)', () => {
  let ctx: TestContext;
  let owner: SignedIn;
  const http = () => request(ctx.app.getHttpServer());

  beforeAll(async () => {
    ctx = await createTestApp();
    owner = await createAdmin(ctx);
    await ctx.connection
      .collection('users')
      .updateOne({ _id: new Types.ObjectId(owner.userId) }, { $set: { name: 'Owner' } });
  });
  afterAll(async () => {
    await closeTestApp(ctx);
  });

  function invite(email: string, by = owner, locale = 'th') {
    return http().post('/admin/team/invites').set(bearer(by.accessToken)).send({ email, locale });
  }
  const team = async (by = owner) =>
    (await http().get('/admin/team').set(bearer(by.accessToken)).expect(200)).body as Team;

  it('is admins only', async () => {
    await http().get('/admin/team').expect(401);
    const customer = await registerUser(ctx);
    const res = await http().get('/admin/team').set(bearer(customer.accessToken)).expect(403);
    expect((res.body as ApiError).code).toBe('FORBIDDEN');
    await invite(uniqueEmail(), customer).expect(403);
  });

  it('new person: invitation email → sign up through the link → an admin, confirmed, logged', async () => {
    const email = uniqueEmail('newadmin');
    const res = await invite(email, owner, 'en').expect(201);
    expect(res.body).toMatchObject({ email, invitedBy: { id: owner.userId, name: 'Owner' } });
    const sent = outbox(ctx).last(email, 'admin_invite')!;
    expect(sent.subject).toBe(`Owner invited you to run ${BRAND_NAME}`);
    expect(sent.link).toMatch(/\/en\/invite\?token=/);
    const token = emailToken(ctx, email, 'admin_invite');

    const info = (await http().post('/auth/invites/inspect').send({ token }).expect(200))
      .body as InviteInfo;
    expect(info).toMatchObject({ email, invitedByName: 'Owner', accountExists: false });
    expect((await team()).invites.map((i) => i.email)).toContain(email);

    const joined = await http()
      .post('/auth/invites/register')
      .send({ token, name: 'New Admin', password: 'new admin password' })
      .expect(201);
    const auth = joined.body as AuthResponse;
    expect(auth.user).toMatchObject({ email, role: 'admin', locale: 'en' });
    await http().get('/admin/team').set(bearer(auth.accessToken)).expect(200);
    // Confirmed: can sign in with the password straight away.
    await http().post('/auth/login').send({ email, password: 'new admin password' }).expect(200);

    const after = await team();
    const member = after.members.find((m) => m.email === email);
    expect(member?.invitedBy).toEqual({ id: owner.userId, name: 'Owner' });
    expect(after.invites.map((i) => i.email)).not.toContain(email);
    expect(after.events.slice(0, 2).map((e) => [e.type, e.email, e.actor?.name])).toEqual([
      ['joined', email, 'New Admin'],
      ['invited', email, 'Owner'],
    ]);

    const again = await http().post('/auth/invites/inspect').send({ token }).expect(400);
    expect(again.body).toMatchObject({ code: 'INVITE_INVALID', details: { reason: 'used' } });
  });

  it('existing account: sign in with that email, then accept; another account cannot', async () => {
    const customer = await registerUser(ctx, { name: 'Somchai', locale: 'en' });
    const other = await registerUser(ctx);
    await invite(customer.email).expect(201);
    // The invitation reaches an existing account in its own language, by name.
    expect(outbox(ctx).last(customer.email, 'admin_invite')!.subject).toBe(
      `Owner invited you to run ${BRAND_NAME}`,
    );
    const token = emailToken(ctx, customer.email, 'admin_invite');
    const info = (await http().post('/auth/invites/inspect').send({ token }).expect(200))
      .body as InviteInfo;
    expect(info.accountExists).toBe(true);

    const mismatch = await http()
      .post('/auth/invites/accept')
      .set(bearer(other.accessToken))
      .send({ token })
      .expect(403);
    expect(mismatch.body).toMatchObject({
      code: 'INVITE_EMAIL_MISMATCH',
      details: { email: customer.email },
    });
    await http().post('/auth/invites/accept').send({ token }).expect(401);

    // Before: a customer. The same access token is an admin's right after accepting.
    await http().get('/admin/team').set(bearer(customer.accessToken)).expect(403);
    const accepted = await http()
      .post('/auth/invites/accept')
      .set(bearer(customer.accessToken))
      .send({ token })
      .expect(200);
    expect((accepted.body as UserProfile).role).toBe('admin');
    await http().get('/admin/team').set(bearer(customer.accessToken)).expect(200);
  });

  it('an invited account that never confirmed its email signs in with the invitation', async () => {
    const pending = await registerUnverified(ctx);
    await ctx.connection.collection('rateLimits').deleteMany({});
    await invite(pending.email).expect(201);
    const token = emailToken(ctx, pending.email, 'admin_invite');
    const blocked = await http()
      .post('/auth/login')
      .send({ email: pending.email, password: pending.password })
      .expect(403);
    expect((blocked.body as ApiError).code).toBe('EMAIL_NOT_VERIFIED');
    // A wrong invitation token does not help.
    await http()
      .post('/auth/login')
      .send({ email: pending.email, password: pending.password, inviteToken: 'x'.repeat(43) })
      .expect(403);
    const signedIn = await http()
      .post('/auth/login')
      .send({ email: pending.email, password: pending.password, inviteToken: token })
      .expect(200);
    await http()
      .post('/auth/invites/accept')
      .set(bearer((signedIn.body as AuthResponse).accessToken))
      .send({ token })
      .expect(200);
  });

  it('inviting an admin is 409; inviting again sends a new link and the old one stops working', async () => {
    const res = await invite(owner.email).expect(409);
    expect((res.body as ApiError).code).toBe('INVITE_ALREADY_ADMIN');

    const email = uniqueEmail('twice');
    await invite(email).expect(201);
    const first = emailToken(ctx, email, 'admin_invite');
    await ctx.connection.collection('rateLimits').deleteMany({});
    await invite(email).expect(201);
    const second = emailToken(ctx, email, 'admin_invite');
    const old = await http().post('/auth/invites/inspect').send({ token: first }).expect(400);
    expect((old.body as ApiError).details).toEqual({ reason: 'revoked' });
    await http().post('/auth/invites/inspect').send({ token: second }).expect(200);
    expect((await team()).invites.filter((i) => i.email === email)).toHaveLength(1);
    expect((await team()).events[0]).toMatchObject({ type: 'invite_resent', email });
  });

  it('resend renews the link and expiry; cancel closes it; an expired one is flagged', async () => {
    const email = uniqueEmail('renew');
    const created = (await invite(email).expect(201)).body as { id: string; expiresAt: string };
    const first = emailToken(ctx, email, 'admin_invite');
    await ctx.connection
      .collection('adminInvites')
      .updateOne(
        { _id: new Types.ObjectId(created.id) },
        { $set: { expiresAt: new Date(Date.now() - 1000) } },
      );
    expect((await team()).invites.find((i) => i.id === created.id)?.expired).toBe(true);
    const expired = await http().post('/auth/invites/inspect').send({ token: first }).expect(400);
    expect((expired.body as ApiError).details).toEqual({ reason: 'expired' });

    await ctx.connection.collection('rateLimits').deleteMany({});
    const renewed = await http()
      .post(`/admin/team/invites/${created.id}/resend`)
      .set(bearer(owner.accessToken))
      .expect(200);
    expect(renewed.body).toMatchObject({ id: created.id, expired: false });
    const second = emailToken(ctx, email, 'admin_invite');
    await http().post('/auth/invites/inspect').send({ token: first }).expect(400);
    await http().post('/auth/invites/inspect').send({ token: second }).expect(200);

    await http()
      .delete(`/admin/team/invites/${created.id}`)
      .set(bearer(owner.accessToken))
      .expect(204);
    const revoked = await http().post('/auth/invites/inspect').send({ token: second }).expect(400);
    expect((revoked.body as ApiError).details).toEqual({ reason: 'revoked' });
    await http()
      .delete(`/admin/team/invites/${created.id}`)
      .set(bearer(owner.accessToken))
      .expect(404);
    expect((await team()).events[0]).toMatchObject({ type: 'invite_revoked', email });
  });

  it('removing an admin: never yourself; the other loses access on the next request; logged', async () => {
    const helper = await createAdmin(ctx);
    const self = await http()
      .delete(`/admin/team/members/${owner.userId}`)
      .set(bearer(owner.accessToken))
      .expect(400);
    expect((self.body as ApiError).code).toBe('ADMIN_SELF_REMOVE');

    await http().get('/admin/team').set(bearer(helper.accessToken)).expect(200);
    await http()
      .delete(`/admin/team/members/${helper.userId}`)
      .set(bearer(owner.accessToken))
      .expect(204);
    await http().get('/admin/team').set(bearer(helper.accessToken)).expect(403);
    const me = await http().get('/me').set(bearer(helper.accessToken)).expect(200);
    expect((me.body as UserProfile).role).toBe('customer');

    const after = await team();
    expect(after.members.map((m) => m.id)).not.toContain(helper.userId);
    expect(after.events[0]).toMatchObject({
      type: 'removed',
      email: helper.email,
      actor: { id: owner.userId, name: 'Owner' },
    });
    await http()
      .delete(`/admin/team/members/${helper.userId}`)
      .set(bearer(owner.accessToken))
      .expect(404);
  });

  it('two admins removing each other at once: exactly one stays an admin', async () => {
    const service = ctx.app.get(TeamService);
    for (let round = 0; round < 3; round += 1) {
      const a = await createAdmin(ctx);
      const b = await createAdmin(ctx);
      const results = await Promise.allSettled([
        service.removeAdmin(a.userId, b.userId),
        service.removeAdmin(b.userId, a.userId),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const roles = await ctx.connection
        .collection('users')
        .find({ _id: { $in: [a.userId, b.userId].map((id) => new Types.ObjectId(id)) } })
        .map((u) => u.role as string)
        .toArray();
      expect(roles.sort()).toEqual(['admin', 'customer']);
    }
  });

  it('the shop keeps at least one active admin, even in a ring of removals', async () => {
    const service = ctx.app.get(TeamService);
    // Only these three are active admins.
    await ctx.connection
      .collection('users')
      .updateMany({ role: 'admin' }, { $set: { isDisabled: true } });
    const [a, b, c] = [await createAdmin(ctx), await createAdmin(ctx), await createAdmin(ctx)];
    await Promise.allSettled([
      service.removeAdmin(a.userId, b.userId),
      service.removeAdmin(b.userId, c.userId),
      service.removeAdmin(c.userId, a.userId),
    ]);
    expect(
      await ctx.connection.collection('users').countDocuments({ role: 'admin', isDisabled: false }),
    ).toBeGreaterThanOrEqual(1);
    await ctx.connection
      .collection('users')
      .updateMany({ role: 'admin' }, { $set: { isDisabled: false } });
  });

  it('migrate:email-verified confirms accounts from before M5.2 only', async () => {
    const users = ctx.connection.collection('users');
    const createdAt = new Date('2026-11-01T00:00:00Z');
    const old = await users.insertOne({ email: uniqueEmail('old'), role: 'admin', createdAt });
    const fresh = await registerUnverified(ctx);
    const first = await migrateEmailVerified(ctx.connection);
    expect(first.verified).toBeGreaterThanOrEqual(1);
    const migrated = await users.findOne({ _id: old.insertedId });
    expect(migrated?.emailVerifiedAt).toEqual(createdAt);
    expect(migrated?.adminSince).toEqual(createdAt);
    expect((await users.findOne({ email: fresh.email }))?.emailVerifiedAt).toBeNull();
    expect((await migrateEmailVerified(ctx.connection)).verified).toBe(0);
  });
});
