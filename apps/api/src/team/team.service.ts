import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import {
  ADMIN_INVITE_TTL_DAYS,
  type createInviteRequestSchema,
  ErrorCode,
  type InviteInfo,
  type InviteInvalidReason,
  type inviteRegisterRequestSchema,
  type PersonRef,
  type Team,
  TEAM_EVENTS_SHOWN,
  type TeamEventType,
  type TeamInvite,
  type UserProfile,
} from '@bloom-builder/shared';
import type { Request } from 'express';
import { type ClientSession, type Connection, type Model, Types } from 'mongoose';
import type { z } from 'zod';
import { emailSendChecks } from '../auth/account-email.service';
import { type AuthResult, AuthService } from '../auth/auth.service';
import { hashLinkToken, newLinkToken } from '../auth/link-token';
import { ApiException } from '../common/api-exception';
import { isDuplicateKeyError, notFound } from '../common/errors';
import { EmailService } from '../email/email.service';
import { clientIp } from '../rate-limit/client-ip';
import { RateLimitService } from '../rate-limit/rate-limit.service';
import { OwnerService } from '../users/owner.service';
import { PasswordService } from '../users/password.service';
import { toUserProfile } from '../users/user.mapper';
import { User } from '../users/user.schema';
import type { LeanUser } from '../users/users.service';
import { AdminInvite, OPEN_INVITE } from './admin-invite.schema';
import { TeamEventEntry } from './team-event.schema';

const DAY_MS = 86_400_000;
/**
 * Every removal bumps this document inside its transaction, so two admins removing each other at
 * the same moment conflict (one retries and finds it is no longer an admin) instead of both
 * passing the "at least one admin left" check — the write skew a plain count would allow.
 */
export const TEAM_LOCK_ID = 'lock:adminTeam';

type LeanInvite = AdminInvite & { _id: Types.ObjectId };
type LeanEvent = TeamEventEntry & { _id: Types.ObjectId };

function inviteInvalid(reason: InviteInvalidReason): ApiException {
  return new ApiException(
    HttpStatus.BAD_REQUEST,
    ErrorCode.INVITE_INVALID,
    'This invitation cannot be used',
    { reason },
  );
}

function forbidden(): ApiException {
  return new ApiException(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, 'Admins only');
}

/** Why an invitation cannot be used now, or null when it can. */
export function inviteProblem(
  invite: LeanInvite | null,
  now = new Date(),
): InviteInvalidReason | null {
  if (!invite) return 'unknown';
  if (invite.revokedAt) return 'revoked';
  if (invite.acceptedAt) return 'used';
  if (invite.expiresAt.getTime() <= now.getTime()) return 'expired';
  return null;
}

/**
 * The back-office team (M5.2): admins, invitations by email (ADMIN_INVITE_TTL_DAYS, once), accepting
 * them (an existing account signs in with that email; a new one signs up through the link) and
 * removing an admin (never yourself, never the last active admin). Every step is logged in
 * `teamEvents`. Roles are re-read on every request (JwtStrategy), so changes apply at once.
 */
@Injectable()
export class TeamService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(AdminInvite.name) private readonly invites: Model<AdminInvite>,
    @InjectModel(TeamEventEntry.name) private readonly events: Model<TeamEventEntry>,
    private readonly email: EmailService,
    private readonly limits: RateLimitService,
    private readonly passwords: PasswordService,
    private readonly auth: AuthService,
    private readonly owner: OwnerService,
  ) {}

  // ---------- back office ----------

  async getTeam(now = new Date()): Promise<Team> {
    const [members, invites, events] = await Promise.all([
      this.users.find({ role: 'admin' }).sort({ adminSince: 1, createdAt: 1 }).lean<LeanUser[]>(),
      this.invites.find(OPEN_INVITE).sort({ createdAt: -1 }).lean<LeanInvite[]>(),
      this.events.find().sort({ at: -1, _id: -1 }).limit(TEAM_EVENTS_SHOWN).lean<LeanEvent[]>(),
    ]);
    const people = await this.people([
      ...members.map((m) => m.adminInvitedBy),
      ...invites.map((i) => i.invitedBy),
      ...events.map((e) => e.actorId),
    ]);
    const ref = (id: Types.ObjectId | null | undefined): PersonRef | null =>
      id ? (people.get(id.toHexString()) ?? null) : null;
    return {
      members: members.map((m) => ({
        id: m._id.toHexString(),
        name: m.name,
        email: m.email,
        adminSince: (m.adminSince ?? m.createdAt).toISOString(),
        invitedBy: ref(m.adminInvitedBy),
        isDisabled: m.isDisabled,
        isOwner: this.owner.isOwnerEmail(m.email),
      })),
      invites: invites.map((i) => this.toInvite(i, people, now)),
      events: events.map((e) => ({
        id: e._id.toHexString(),
        type: e.type,
        at: e.at.toISOString(),
        actor: ref(e.actorId),
        email: e.email,
      })),
    };
  }

  /**
   * Emails an invitation. An address with an open invitation gets a fresh link instead (the old
   * one is cancelled). 409 INVITE_ALREADY_ADMIN for a current admin; 403 OWNER_PROTECTED for the
   * owner, whose role an invitation must never rewrite.
   */
  async invite(
    actorId: string,
    input: z.output<typeof createInviteRequestSchema>,
    req: Request,
  ): Promise<TeamInvite> {
    const actor = await this.activeAdmin(actorId);
    this.owner.assertNotOwner(input);
    await this.limits.consume(emailSendChecks(input.email, clientIp(req)));
    const existing = await this.users.findOne({ email: input.email }).lean<LeanUser>();
    if (existing?.role === 'admin') {
      throw new ApiException(
        HttpStatus.CONFLICT,
        ErrorCode.INVITE_ALREADY_ADMIN,
        'That person is already an admin',
      );
    }
    const { token, hash } = newLinkToken();
    const now = new Date();
    await this.sendInvite(input.email, input.locale, token, actor, existing, req);

    const previous = await this.invites.updateMany(
      { email: input.email, ...OPEN_INVITE },
      { $set: { revokedAt: now, revokedBy: actor._id } },
    );
    const created = await this.invites.create({
      email: input.email,
      tokenHash: hash,
      locale: input.locale,
      invitedBy: actor._id,
      expiresAt: new Date(now.getTime() + ADMIN_INVITE_TTL_DAYS * DAY_MS),
    });
    await this.log(
      previous.modifiedCount > 0 ? 'invite_resent' : 'invited',
      actor._id,
      input.email,
    );
    const people = await this.people([actor._id]);
    return this.toInvite(created.toObject<LeanInvite>(), people, now);
  }

  /** A new link and a new expiry for an open invitation (the old link stops working). */
  async resendInvite(actorId: string, inviteId: string, req: Request): Promise<TeamInvite> {
    const actor = await this.activeAdmin(actorId);
    const invite = await this.invites.findOne({ _id: inviteId, ...OPEN_INVITE }).lean<LeanInvite>();
    if (!invite) throw notFound('Invitation');
    await this.limits.consume(emailSendChecks(invite.email, clientIp(req)));
    const existing = await this.users.findOne({ email: invite.email }).lean<LeanUser>();
    const { token, hash } = newLinkToken();
    await this.sendInvite(invite.email, invite.locale, token, actor, existing, req);
    const now = new Date();
    const updated = await this.invites
      .findOneAndUpdate(
        { _id: invite._id, ...OPEN_INVITE },
        {
          $set: {
            tokenHash: hash,
            expiresAt: new Date(now.getTime() + ADMIN_INVITE_TTL_DAYS * DAY_MS),
          },
        },
        { returnDocument: 'after' },
      )
      .lean<LeanInvite>();
    if (!updated) throw notFound('Invitation');
    await this.log('invite_resent', actor._id, invite.email);
    const people = await this.people([updated.invitedBy]);
    return this.toInvite(updated, people, now);
  }

  async revokeInvite(actorId: string, inviteId: string): Promise<void> {
    const actor = await this.activeAdmin(actorId);
    const invite = await this.invites
      .findOneAndUpdate(
        { _id: inviteId, ...OPEN_INVITE },
        { $set: { revokedAt: new Date(), revokedBy: actor._id } },
      )
      .lean<LeanInvite>();
    if (!invite) throw notFound('Invitation');
    await this.log('invite_revoked', actor._id, invite.email);
  }

  /**
   * Makes an admin a customer again. Not yourself (400 ADMIN_SELF_REMOVE), not the owner (403
   * OWNER_PROTECTED); never the last active admin (409 ADMIN_LAST). Runs in a transaction that bumps TEAM_LOCK_ID, so concurrent removals
   * are serialised.
   */
  async removeAdmin(actorId: string, targetId: string): Promise<void> {
    if (actorId === targetId) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.ADMIN_SELF_REMOVE,
        'You cannot remove your own admin role',
      );
    }
    const counters = this.connection.collection<{ _id: string; seq: number }>('counters');
    await counters.updateOne({ _id: TEAM_LOCK_ID }, { $setOnInsert: { seq: 0 } }, { upsert: true });
    await this.connection.transaction(async (session: ClientSession) => {
      await counters.updateOne({ _id: TEAM_LOCK_ID }, { $inc: { seq: 1 } }, { session });
      const actor = await this.users
        .findOne({ _id: actorId, role: 'admin', isDisabled: false })
        .session(session)
        .lean<LeanUser>();
      if (!actor) throw forbidden();
      const target = await this.users
        .findOne({ _id: targetId, role: 'admin' })
        .session(session)
        .lean<LeanUser>();
      if (!target) throw notFound('Admin');
      this.owner.assertNotOwner(target);
      const othersActive = await this.users
        .countDocuments({ role: 'admin', isDisabled: false, _id: { $ne: target._id } })
        .session(session);
      if (othersActive < 1) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.ADMIN_LAST,
          'The shop needs at least one admin',
        );
      }
      await this.users.updateOne(
        { _id: target._id, role: 'admin' },
        { $set: { role: 'customer', adminSince: null, adminInvitedBy: null } },
        { session },
      );
      await this.events.create(
        [{ type: 'removed', actorId: actor._id, email: target.email, userId: target._id }],
        { session },
      );
    });
  }

  // ---------- the invitation link (public / signed in) ----------

  async inspect(rawToken: string): Promise<InviteInfo> {
    const invite = await this.findByToken(rawToken);
    const problem = inviteProblem(invite);
    if (problem || !invite) throw inviteInvalid(problem ?? 'unknown');
    const [inviter, account] = await Promise.all([
      this.users.findById(invite.invitedBy).lean<LeanUser>(),
      this.users.exists({ email: invite.email }),
    ]);
    return {
      email: invite.email,
      invitedByName: inviter?.name ?? '',
      expiresAt: invite.expiresAt.toISOString(),
      accountExists: account !== null,
    };
  }

  /**
   * The signed-in account takes the invitation: same email only (403 INVITE_EMAIL_MISMATCH).
   * Becomes admin; the email counts as confirmed.
   */
  async accept(userId: string, rawToken: string): Promise<UserProfile> {
    const invite = await this.findByToken(rawToken);
    const problem = inviteProblem(invite);
    if (problem || !invite) throw inviteInvalid(problem ?? 'unknown');
    const user = await this.users.findById(userId).lean<LeanUser>();
    if (!user) throw notFound('User');
    if (user.email !== invite.email) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        ErrorCode.INVITE_EMAIL_MISMATCH,
        'Sign in with the invited email address',
        { email: invite.email },
      );
    }
    const now = new Date();
    let updated: LeanUser | null = null;
    await this.connection.transaction(async (session: ClientSession) => {
      await this.claim(invite._id, user._id, now, session);
      updated = await this.users
        .findOneAndUpdate(
          { _id: user._id },
          {
            $set: {
              role: 'admin',
              adminSince: user.role === 'admin' ? (user.adminSince ?? now) : now,
              adminInvitedBy: user.role === 'admin' ? user.adminInvitedBy : invite.invitedBy,
              emailVerifiedAt: user.emailVerifiedAt ?? now,
            },
            $unset: { unverifiedExpiresAt: 1 },
          },
          { returnDocument: 'after', session },
        )
        .lean<LeanUser>();
      await this.events.create(
        [{ type: 'joined', actorId: user._id, email: user.email, userId: user._id }],
        { session },
      );
    });
    if (!updated) throw notFound('User');
    return toUserProfile(updated);
  }

  /** A new account for the invitation's email, already an admin and confirmed; signs in. */
  async registerByInvite(
    input: z.output<typeof inviteRegisterRequestSchema>,
    userAgent: string | null,
  ): Promise<AuthResult> {
    const invite = await this.findByToken(input.token);
    const problem = inviteProblem(invite);
    if (problem || !invite) throw inviteInvalid(problem ?? 'unknown');
    const passwordHash = await this.passwords.hash(input.password);
    const now = new Date();
    const userId = new Types.ObjectId();
    try {
      await this.connection.transaction(async (session: ClientSession) => {
        await this.claim(invite._id, userId, now, session);
        await this.users.create(
          [
            {
              _id: userId,
              email: invite.email,
              passwordHash,
              name: input.name,
              phone: input.phone ?? null,
              locale: input.locale ?? invite.locale,
              role: 'admin',
              authProviders: [{ provider: 'local' }],
              emailVerifiedAt: now,
              adminSince: now,
              adminInvitedBy: invite.invitedBy,
            },
          ],
          { session },
        );
        await this.events.create(
          [{ type: 'joined', actorId: userId, email: invite.email, userId }],
          { session },
        );
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          ErrorCode.EMAIL_TAKEN,
          'An account with this email exists; sign in to accept',
        );
      }
      throw err;
    }
    const user = await this.users.findById(userId).lean<LeanUser>();
    if (!user) throw notFound('User');
    return this.auth.signIn(user, userAgent);
  }

  // ---------- helpers ----------

  private findByToken(rawToken: string): Promise<LeanInvite | null> {
    return this.invites.findOne({ tokenHash: hashLinkToken(rawToken) }).lean<LeanInvite>();
  }

  /** Marks the invitation accepted only if it is still open and unexpired (one use). */
  private async claim(
    inviteId: Types.ObjectId,
    userId: Types.ObjectId,
    now: Date,
    session: ClientSession,
  ): Promise<void> {
    const res = await this.invites.updateOne(
      { _id: inviteId, ...OPEN_INVITE, expiresAt: { $gt: now } },
      { $set: { acceptedAt: now, acceptedBy: userId } },
      { session },
    );
    if (res.modifiedCount !== 1) throw inviteInvalid('used');
  }

  private async activeAdmin(id: string): Promise<LeanUser> {
    const actor = await this.users
      .findOne({ _id: id, role: 'admin', isDisabled: false })
      .lean<LeanUser>();
    if (!actor) throw forbidden();
    return actor;
  }

  private async sendInvite(
    email: string,
    locale: AdminInvite['locale'],
    token: string,
    actor: LeanUser,
    existing: LeanUser | null,
    req: Request,
  ): Promise<void> {
    await this.email.sendLink({
      kind: 'admin_invite',
      to: email,
      // An existing account reads the invitation in its own language.
      locale: existing?.locale ?? locale,
      name: existing?.name,
      inviterName: actor.name,
      token,
      origin: this.email.linkOrigin(req),
    });
  }

  private async log(type: TeamEventType, actorId: Types.ObjectId, email: string): Promise<void> {
    await this.events.create({ type, actorId, email });
  }

  private async people(
    ids: (Types.ObjectId | null | undefined)[],
  ): Promise<Map<string, PersonRef>> {
    const unique = [
      ...new Set(ids.filter((id): id is Types.ObjectId => !!id).map((id) => id.toHexString())),
    ];
    if (unique.length === 0) return new Map();
    const found = await this.users
      .find({ _id: { $in: unique.map((id) => new Types.ObjectId(id)) } }, { name: 1 })
      .lean<{ _id: Types.ObjectId; name: string }[]>();
    return new Map(
      found.map((u) => [u._id.toHexString(), { id: u._id.toHexString(), name: u.name }]),
    );
  }

  private toInvite(invite: LeanInvite, people: Map<string, PersonRef>, now: Date): TeamInvite {
    return {
      id: invite._id.toHexString(),
      email: invite.email,
      invitedBy: people.get(invite.invitedBy.toHexString()) ?? null,
      createdAt: invite.createdAt.toISOString(),
      expiresAt: invite.expiresAt.toISOString(),
      expired: invite.expiresAt.getTime() <= now.getTime(),
    };
  }
}
