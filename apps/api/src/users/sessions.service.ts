import { createHash, createHmac, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types } from 'mongoose';
import type { Env } from '../config/env';
import { RefreshSession } from './refresh-session.schema';

const DAY_MS = 86_400_000;

/**
 * How long the jti a refresh just replaced may be presented once more (#4). Long enough for a
 * reload to resend a cookie whose rotation response it never received; short enough that a stolen
 * old token is still caught as reuse.
 */
export const REFRESH_REUSE_GRACE_SECONDS = 10;

export function hashJti(jti: string): string {
  return createHash('sha256').update(jti).digest('hex');
}

export function newJti(): string {
  return randomBytes(32).toString('base64url');
}

export type RotateResult =
  | { ok: true; session: RefreshSession & { _id: Types.ObjectId }; jti: string }
  | { ok: false; reason: 'unknown' | 'reused' };

@Injectable()
export class SessionsService {
  constructor(
    @InjectModel(RefreshSession.name) private readonly sessions: Model<RefreshSession>,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private expiry(now: Date): Date {
    return new Date(
      now.getTime() + this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true }) * DAY_MS,
    );
  }

  async create(
    userId: Types.ObjectId,
    userAgent: string | null,
  ): Promise<{ sessionId: Types.ObjectId; jti: string; expiresAt: Date }> {
    const jti = newJti();
    const expiresAt = this.expiry(new Date());
    const session = await this.sessions.create({
      userId,
      tokenHash: hashJti(jti),
      expiresAt,
      userAgent,
    });
    return { sessionId: session._id, jti, expiresAt };
  }

  /**
   * The jti that replaces `jti`. Derived (HMAC with the refresh secret) rather than random, so a
   * grace-window reuse answers with the very token the first rotation issued: two answers racing
   * to the browser carry the same cookie, whichever lands last.
   */
  private nextJti(sessionId: string, jti: string): string {
    return createHmac('sha256', this.config.get('JWT_REFRESH_SECRET', { infer: true }))
      .update(`${sessionId}:${jti}`)
      .digest('base64url');
  }

  /**
   * Atomically swaps the session's jti if `jti` is the current one. The jti just replaced is
   * accepted once more within REFRESH_REUSE_GRACE_SECONDS and gets the same new token back. Any
   * other valid signature with a stale jti is a replayed token: the session is deleted so neither
   * copy can be used again.
   */
  async rotate(sessionId: string, userId: string, jti: string): Promise<RotateResult> {
    if (!Types.ObjectId.isValid(sessionId) || !Types.ObjectId.isValid(userId)) {
      return { ok: false, reason: 'unknown' };
    }
    const now = new Date();
    const id = new Types.ObjectId(sessionId);
    const owner = new Types.ObjectId(userId);
    const presented = hashJti(jti);
    const next = this.nextJti(sessionId, jti);
    const session = await this.sessions
      .findOneAndUpdate(
        { _id: id, userId: owner, tokenHash: presented, expiresAt: { $gt: now } },
        {
          $set: {
            tokenHash: hashJti(next),
            expiresAt: this.expiry(now),
            previousTokenHash: presented,
            previousUntil: new Date(now.getTime() + REFRESH_REUSE_GRACE_SECONDS * 1000),
          },
        },
        { returnDocument: 'after' },
      )
      .lean();
    if (session) return { ok: true, session, jti: next };

    const graced = await this.sessions
      .findOneAndUpdate(
        {
          _id: id,
          userId: owner,
          previousTokenHash: presented,
          previousUntil: { $gt: now },
          expiresAt: { $gt: now },
        },
        { $set: { previousTokenHash: null, previousUntil: null } },
        { returnDocument: 'after' },
      )
      .lean();
    if (graced && graced.tokenHash === hashJti(next))
      return { ok: true, session: graced, jti: next };

    const deleted = await this.sessions.deleteOne({ _id: id });
    return { ok: false, reason: deleted.deletedCount > 0 ? 'reused' : 'unknown' };
  }

  /** Whether the session is still signed in (not logged out, revoked or expired). */
  async isActive(sessionId: string, userId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(sessionId) || !Types.ObjectId.isValid(userId)) return false;
    const found = await this.sessions.exists({
      _id: new Types.ObjectId(sessionId),
      userId: new Types.ObjectId(userId),
      expiresAt: { $gt: new Date() },
    });
    return found !== null;
  }

  async revoke(sessionId: string): Promise<void> {
    if (!Types.ObjectId.isValid(sessionId)) return;
    await this.sessions.deleteOne({ _id: new Types.ObjectId(sessionId) });
  }

  /** Signs out every device of a user, optionally keeping one session. */
  async revokeAllForUser(userId: Types.ObjectId, exceptSessionId?: string): Promise<void> {
    const filter: Record<string, unknown> = { userId };
    if (exceptSessionId && Types.ObjectId.isValid(exceptSessionId)) {
      filter._id = { $ne: new Types.ObjectId(exceptSessionId) };
    }
    await this.sessions.deleteMany(filter);
  }
}
