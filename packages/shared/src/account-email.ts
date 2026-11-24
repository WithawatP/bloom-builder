// Email links (M5.2): confirm the email address, reset a forgotten password, back-office invitations
// and the team page. Source: docs/SPEC.md §2 (`emailTokens`, `adminInvites`, `teamEvents`), §8, §9.
//
// Every link carries a random token; only its SHA-256 is stored, each token works once and expires
// (EMAIL_VERIFY_TTL_HOURS, PASSWORD_RESET_TTL_MINUTES, ADMIN_INVITE_TTL_DAYS).
import { z } from 'zod';
import { isoDateTimeSchema, objectIdSchema, phoneSchema } from './common';
import {
  authResponseSchema,
  emailSchema,
  localeSchema,
  nextPathSchema,
  passwordSchema,
  pendingBouquetSchema,
  userNameSchema,
} from './user';

/** A token from an email link (base64url of 32 random bytes; bounded loosely). */
export const linkTokenSchema = z.string().trim().min(20).max(200);

/**
 * 201/202 of POST /auth/register, /auth/verify-email/resend and /auth/forgot-password: the address
 * the web shows on "check your email". Resend and forgot-password answer the same whether or not an
 * account exists, so nobody can probe which emails are registered.
 */
export const emailSentResponseSchema = z.object({ email: z.string() });
export type EmailSentResponse = z.infer<typeof emailSentResponseSchema>;

/** POST /auth/verify-email/resend — `next` / `bouquet` replace what the sign-up carried. */
export const resendVerificationRequestSchema = z.strictObject({
  email: emailSchema,
  next: nextPathSchema.optional(),
  bouquet: pendingBouquetSchema.optional(),
});
export type ResendVerificationRequest = z.input<typeof resendVerificationRequestSchema>;

/** POST /auth/verify-email — confirms the address and signs in (sets the refresh cookie). */
export const verifyEmailRequestSchema = z.strictObject({ token: linkTokenSchema });
export type VerifyEmailRequest = z.input<typeof verifyEmailRequestSchema>;

/** The session, plus where the sign-up wanted to carry on (`null` = home) and the guest's bouquet. */
export const verifyEmailResponseSchema = authResponseSchema.extend({
  next: nextPathSchema.nullable(),
  bouquet: pendingBouquetSchema.nullable(),
});
export type VerifyEmailResponse = z.infer<typeof verifyEmailResponseSchema>;

export const AUTH_LINK_INVALID_REASONS = ['expired', 'used', 'unknown'] as const;
export type AuthLinkInvalidReason = (typeof AUTH_LINK_INVALID_REASONS)[number];
/** `details` of 400 AUTH_LINK_INVALID. */
export interface AuthLinkInvalidDetails {
  reason: AuthLinkInvalidReason;
  /** The account's email, when a new link can be asked for. */
  email?: string;
}

/** POST /auth/forgot-password — 202 for any address (a link only goes to an existing account). */
export const forgotPasswordRequestSchema = z.strictObject({ email: emailSchema });
export type ForgotPasswordRequest = z.input<typeof forgotPasswordRequestSchema>;

/**
 * POST /auth/reset-password — sets the new password, signs out every device, counts as a
 * confirmed email, then signs in here (200 AuthResponse).
 */
export const resetPasswordRequestSchema = z.strictObject({
  token: linkTokenSchema,
  password: passwordSchema,
});
export type ResetPasswordRequest = z.input<typeof resetPasswordRequestSchema>;

// ---------- invitations (public side) ----------

export const INVITE_INVALID_REASONS = ['expired', 'used', 'revoked', 'unknown'] as const;
export type InviteInvalidReason = (typeof INVITE_INVALID_REASONS)[number];

/** POST /auth/invites/inspect — what the invitation page shows. */
export const inviteTokenRequestSchema = z.strictObject({ token: linkTokenSchema });
export type InviteTokenRequest = z.input<typeof inviteTokenRequestSchema>;

export const inviteInfoSchema = z.object({
  email: z.string(),
  invitedByName: z.string(),
  expiresAt: isoDateTimeSchema,
  /** An account with this email exists: sign in with it, then accept. Otherwise sign up here. */
  accountExists: z.boolean(),
});
export type InviteInfo = z.infer<typeof inviteInfoSchema>;

/**
 * POST /auth/invites/register — a new account for the invitation's email (locked; counts as
 * confirmed), made an admin and signed in (201 AuthResponse).
 */
export const inviteRegisterRequestSchema = z.strictObject({
  token: linkTokenSchema,
  name: userNameSchema,
  password: passwordSchema,
  phone: phoneSchema.optional(),
  locale: localeSchema.optional(),
});
export type InviteRegisterRequest = z.input<typeof inviteRegisterRequestSchema>;

// ---------- team (back office, @Auth('admin')) ----------

export const personRefSchema = z.object({ id: objectIdSchema, name: z.string() });
export type PersonRef = z.infer<typeof personRefSchema>;

export const teamMemberSchema = z.object({
  id: objectIdSchema,
  name: z.string(),
  email: z.string(),
  /** When they became an admin (sign-up date for the seeded admin). */
  adminSince: isoDateTimeSchema,
  /** Who invited them; null for the seeded admin. */
  invitedBy: personRefSchema.nullable(),
  isDisabled: z.boolean(),
  /** The owner (OWNER_EMAIL): never removed or disabled. */
  isOwner: z.boolean(),
});
export type TeamMember = z.infer<typeof teamMemberSchema>;

export const teamInviteSchema = z.object({
  id: objectIdSchema,
  email: z.string(),
  invitedBy: personRefSchema.nullable(),
  createdAt: isoDateTimeSchema,
  expiresAt: isoDateTimeSchema,
  /** Past expiresAt: the link no longer works; "send again" issues a new one. */
  expired: z.boolean(),
});
export type TeamInvite = z.infer<typeof teamInviteSchema>;

export const TEAM_EVENT_TYPES = [
  'invited',
  'invite_resent',
  'invite_revoked',
  'joined',
  'removed',
] as const;
export type TeamEventType = (typeof TEAM_EVENT_TYPES)[number];

/** The team's log: who invited, who joined, who removed whom. */
export const teamEventSchema = z.object({
  id: objectIdSchema,
  type: z.enum(TEAM_EVENT_TYPES),
  at: isoDateTimeSchema,
  /** The admin who did it; the person themselves for `joined`. */
  actor: personRefSchema.nullable(),
  /** The invited / joined / removed person's email. */
  email: z.string(),
});
export type TeamEvent = z.infer<typeof teamEventSchema>;

/** GET /admin/team */
export const teamSchema = z.object({
  members: z.array(teamMemberSchema),
  /** Not accepted and not cancelled, newest first (expired ones included, flagged). */
  invites: z.array(teamInviteSchema),
  /** Newest first, the last TEAM_EVENTS_SHOWN. */
  events: z.array(teamEventSchema),
});
export type Team = z.infer<typeof teamSchema>;

export const TEAM_EVENTS_SHOWN = 30;

/**
 * POST /admin/team/invites — emails an invitation in `locale`. Inviting an address that already
 * has an open invitation sends a new link instead (the old one stops working).
 */
export const createInviteRequestSchema = z.strictObject({
  email: emailSchema,
  locale: localeSchema,
});
export type CreateInviteRequest = z.input<typeof createInviteRequestSchema>;
