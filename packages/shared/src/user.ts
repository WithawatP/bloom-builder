// Users + auth. Source: docs/SPEC.md §2 `users`, §9.
import { z } from 'zod';
import { phoneSchema, isoDateTimeSchema, objectIdSchema } from './common';
import {
  AUTH_PROVIDERS,
  LOCALES,
  MAX_STEMS_PER_BOUQUET,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  USER_ROLES,
} from './constants';
import { presetStemSchema } from './preset';

export const emailSchema = z.string().trim().toLowerCase().max(254).email();
export const passwordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);
export const userNameSchema = z.string().trim().min(1).max(100);

export const userRoleSchema = z.enum(USER_ROLES);
export const localeSchema = z.enum(LOCALES);

// ---------- responses ----------

/** The signed-in user as returned by the api (never includes passwordHash). */
export const userProfileSchema = z.object({
  id: objectIdSchema,
  email: z.string(),
  role: userRoleSchema,
  name: z.string(),
  phone: z.string().nullable(),
  locale: localeSchema,
  /** Linked sign-in methods. Only `local` exists today; `line` is reserved. */
  authProviders: z.array(z.enum(AUTH_PROVIDERS)),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type UserProfile = z.infer<typeof userProfileSchema>;

/**
 * Body of POST /auth/register, /auth/login and /auth/refresh.
 * The refresh token is never in the body — it is set as an httpOnly cookie.
 * Send the access token as `Authorization: Bearer <accessToken>`.
 */
export const authResponseSchema = z.object({
  accessToken: z.string(),
  tokenType: z.literal('Bearer'),
  /** Access token lifetime in seconds. */
  expiresIn: z.int().positive(),
  user: userProfileSchema,
});
export type AuthResponse = z.infer<typeof authResponseSchema>;

// ---------- where to carry on after an email link (M5.2) ----------

/**
 * A same-site path to open after confirming the email (`/builder?resume=order`): starts with one
 * `/`, no backslash, no locale prefix needed. The web validates it again before navigating.
 */
export const nextPathSchema = z
  .string()
  .max(512)
  .regex(/^\/(?![/\\])[^\\\s]*$/, 'Expected a same-site path');

/**
 * The guest's bouquet (M5.1 builder), carried through sign-up so the email link — often opened in
 * another tab or browser — comes back to it. Same shape as a preset's bouquet; 0 stems allowed.
 */
export const pendingBouquetSchema = z.strictObject({
  stems: z.array(presetStemSchema).max(MAX_STEMS_PER_BOUQUET),
  paperId: objectIdSchema.nullable(),
  ribbonId: objectIdSchema.nullable(),
});
export type PendingBouquet = z.output<typeof pendingBouquetSchema>;

// ---------- requests ----------

/**
 * POST /auth/register (M5.2): creates the account and emails a confirmation link; no session
 * until the link is opened (201 `emailSentResponseSchema`). Signing up again with an address that
 * was never confirmed replaces that sign-up and sends a new link. `next` / `bouquet` come back from
 * POST /auth/verify-email.
 */
export const registerRequestSchema = z.strictObject({
  email: emailSchema,
  password: passwordSchema,
  name: userNameSchema,
  phone: phoneSchema.optional(),
  locale: localeSchema.optional(),
  next: nextPathSchema.optional(),
  bouquet: pendingBouquetSchema.optional(),
});
export type RegisterRequest = z.input<typeof registerRequestSchema>;

/**
 * POST /auth/login — format is not re-validated here, a mismatch is just bad credentials.
 * `inviteToken` (M5.2): an unused back-office invitation for this email also confirms the address,
 * so an invited account that never confirmed its email can still sign in to accept.
 */
export const loginRequestSchema = z.strictObject({
  email: z.string().trim().toLowerCase().min(1).max(254),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  inviteToken: z.string().min(1).max(200).optional(),
});
export type LoginRequest = z.input<typeof loginRequestSchema>;

/** PATCH /me — omitted fields are unchanged; `phone: null` clears the phone. */
export const updateMeRequestSchema = z.strictObject({
  name: userNameSchema.optional(),
  phone: phoneSchema.nullable().optional(),
  locale: localeSchema.optional(),
});
export type UpdateMeRequest = z.input<typeof updateMeRequestSchema>;

/** PATCH /me/password — 204 on success; other sessions are signed out. */
export const changePasswordRequestSchema = z
  .strictObject({
    currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
    newPassword: passwordSchema,
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    message: 'The new password must differ from the current one',
    path: ['newPassword'],
  });
export type ChangePasswordRequest = z.input<typeof changePasswordRequestSchema>;
