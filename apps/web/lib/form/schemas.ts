// Form schemas = the shared request schemas (packages/shared) plus what only a form needs:
// confirmation fields and "empty input means not provided". Submit handlers convert the
// parsed form output back to the request type, so the api still gets exactly its contract.
import {
  changePasswordRequestSchema,
  type ChangePasswordRequest,
  createAddressRequestSchema,
  type CreateAddressRequest,
  forgotPasswordRequestSchema,
  inviteRegisterRequestSchema,
  type InviteRegisterRequest,
  passwordSchema,
  type Locale,
  localeSchema,
  loginRequestSchema,
  phoneSchema,
  registerRequestSchema,
  type RegisterRequest,
  type UpdateMeRequest,
  userNameSchema,
} from '@bloom-builder/shared';
import { z } from 'zod';
import type { ValidationKeyParams } from './field-messages';

const mismatch: ValidationKeyParams = { validationKey: 'passwordMismatch' };

/** Text input where an empty (or blank) value means "not provided". */
function optionalText<T extends z.ZodType<unknown, string>>(schema: T) {
  return z
    .string()
    .transform((value) => (value.trim() === '' ? undefined : value))
    .pipe(schema.optional());
}

// ---------- auth ----------

export const loginFormSchema = loginRequestSchema;
export type LoginFormValues = z.input<typeof loginFormSchema>;

export const registerFormSchema = registerRequestSchema
  .omit({ locale: true, next: true, bouquet: true })
  .extend({
    phone: optionalText(phoneSchema),
    confirmPassword: z.string().min(1),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    params: mismatch,
    // Check the match even while other fields are still invalid.
    when: () => true,
  });
export type RegisterFormValues = z.input<typeof registerFormSchema>;

export function toRegisterRequest(
  values: z.output<typeof registerFormSchema>,
  locale: Locale,
): RegisterRequest {
  const { confirmPassword: _confirm, ...request } = values;
  return { ...request, locale };
}

// ---------- email links (M5.2) ----------

export const forgotPasswordFormSchema = forgotPasswordRequestSchema;
export type ForgotPasswordFormValues = z.input<typeof forgotPasswordFormSchema>;

/** /reset-password: the new password twice (the token comes from the link). */
export const resetPasswordFormSchema = z
  .strictObject({ password: passwordSchema, confirmPassword: z.string().min(1) })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    params: mismatch,
    when: () => true,
  });
export type ResetPasswordFormValues = z.input<typeof resetPasswordFormSchema>;

/** /invite for a new account: the email is the invitation's (not a field). */
export const inviteRegisterFormSchema = inviteRegisterRequestSchema
  .omit({ token: true, locale: true })
  .extend({
    phone: optionalText(phoneSchema),
    confirmPassword: z.string().min(1),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    params: mismatch,
    when: () => true,
  });
export type InviteRegisterFormValues = z.input<typeof inviteRegisterFormSchema>;

export function toInviteRegisterRequest(
  values: z.output<typeof inviteRegisterFormSchema>,
  token: string,
  locale: Locale,
): InviteRegisterRequest {
  const { confirmPassword: _confirm, ...rest } = values;
  return { ...rest, token, locale };
}

// ---------- profile ----------

export const profileFormSchema = z.strictObject({
  name: userNameSchema,
  /** Empty clears the phone (`phone: null`). */
  phone: z
    .string()
    .transform((value) => (value.trim() === '' ? null : value))
    .pipe(phoneSchema.nullable()),
  locale: localeSchema,
});
export type ProfileFormValues = z.input<typeof profileFormSchema>;
export type ProfileFormOutput = z.output<typeof profileFormSchema> & UpdateMeRequest;

export const changePasswordFormSchema = changePasswordRequestSchema
  .safeExtend({ confirmNewPassword: z.string().min(1) })
  .refine((v) => v.newPassword === v.confirmNewPassword, {
    path: ['confirmNewPassword'],
    params: mismatch,
    when: () => true,
  });
export type ChangePasswordFormValues = z.input<typeof changePasswordFormSchema>;

export function toChangePasswordRequest(
  values: z.output<typeof changePasswordFormSchema>,
): ChangePasswordRequest {
  return { currentPassword: values.currentPassword, newPassword: values.newPassword };
}

// ---------- addresses ----------

export const addressFormSchema = createAddressRequestSchema.extend({
  note: optionalText(createAddressRequestSchema.shape.note.unwrap()),
});
export type AddressFormValues = z.input<typeof addressFormSchema>;
export type AddressFormOutput = z.output<typeof addressFormSchema>;

export function toAddressRequest(values: AddressFormOutput): CreateAddressRequest {
  return values;
}
