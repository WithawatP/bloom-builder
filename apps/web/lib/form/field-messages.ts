import { isErrorCode, type ValidationIssue } from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import type { FieldError, FieldValues, Path, Resolver, UseFormSetError } from 'react-hook-form';
import type { z } from 'zod';
import { ApiRequestError } from '../api';
import { type MessageCode, messageForCode } from '../errors';
import type en from '@/messages/en.json';

// zod issues carry English messages; forms need th/en. A zod issue becomes a FieldMessage —
// a `Validation.*` key or an `Errors.*` code plus ICU values — serialised into the
// react-hook-form error message and translated where it is shown.

export type ValidationKey = keyof (typeof en)['Validation'];

export type FieldMessage =
  | { ns: 'Validation'; key: ValidationKey; values?: Record<string, number> }
  | { ns: 'Errors'; key: MessageCode; values?: Record<string, string | number> };

/** Set as `params` on a custom zod issue to pick the Validation key directly. */
export interface ValidationKeyParams {
  validationKey: ValidationKey;
}

const PHONE_FIELDS = new Set(['phone', 'recipientPhone']);

type Issue = z.core.$ZodIssue;

function isBlank(issue: Issue): boolean {
  const input = (issue as { input?: unknown }).input;
  return (
    input === undefined || input === null || (typeof input === 'string' && input.trim() === '')
  );
}

export function issueToFieldMessage(issue: Issue): FieldMessage {
  const field = String(issue.path.at(-1) ?? '');
  const params = (issue as { params?: Record<string, unknown> }).params;

  // Domain code attached by a shared schema (e.g. ADDRESS_PROVINCE_NOT_SERVED) — unless the
  // field is simply empty, which reads better as "required".
  if (params && isErrorCode(params.code) && !isBlank(issue)) {
    const { code, values } = messageForCode(params.code);
    return { ns: 'Errors', key: code, values };
  }
  if (params && typeof params.validationKey === 'string') {
    return { ns: 'Validation', key: params.validationKey as ValidationKey };
  }

  switch (issue.code) {
    case 'too_small':
      if (isBlank(issue) || Number(issue.minimum) <= 1)
        return { ns: 'Validation', key: 'required' };
      return { ns: 'Validation', key: 'tooShort', values: { min: Number(issue.minimum) } };
    case 'too_big':
      return { ns: 'Validation', key: 'tooLong', values: { max: Number(issue.maximum) } };
    case 'invalid_format':
      if (isBlank(issue)) return { ns: 'Validation', key: 'required' };
      if (issue.format === 'email') return { ns: 'Validation', key: 'email' };
      if (PHONE_FIELDS.has(field)) return { ns: 'Validation', key: 'phone' };
      if (field === 'postcode') return { ns: 'Validation', key: 'postcode' };
      return { ns: 'Validation', key: 'invalid' };
    case 'invalid_type':
      return { ns: 'Validation', key: isBlank(issue) ? 'required' : 'invalid' };
    case 'custom':
      if (isBlank(issue)) return { ns: 'Validation', key: 'required' };
      // The shared change-password schema refines newPassword !== currentPassword.
      if (field === 'newPassword') return { ns: 'Validation', key: 'passwordSameAsCurrent' };
      return { ns: 'Validation', key: 'invalid' };
    default:
      return { ns: 'Validation', key: 'invalid' };
  }
}

export function encodeFieldMessage(message: FieldMessage): string {
  return JSON.stringify(message);
}

export function decodeFieldMessage(raw: string | undefined): FieldMessage | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as FieldMessage;
    return parsed && (parsed.ns === 'Validation' || parsed.ns === 'Errors') ? parsed : null;
  } catch {
    return null;
  }
}

/** Sets a nested error (`a.b`) on a plain errors object. */
function setPath(target: Record<string, unknown>, path: PropertyKey[], value: FieldError) {
  let node = target;
  path.forEach((segment, index) => {
    const key = String(segment);
    if (index === path.length - 1) {
      if (!(key in node)) node[key] = value; // keep the first issue per field
      return;
    }
    node[key] = (node[key] as Record<string, unknown> | undefined) ?? {};
    node = node[key] as Record<string, unknown>;
  });
}

/**
 * react-hook-form resolver for a shared zod schema. Unlike @hookform/resolvers/zod it keeps the
 * issue code/params (as a FieldMessage) so errors can be shown in Thai or English.
 */
export function zodFormResolver<Input extends FieldValues, Output extends FieldValues>(
  schema: z.ZodType<Output, Input>,
): Resolver<Input, unknown, Output> {
  return async (values) => {
    const result = await schema.safeParseAsync(values, { reportInput: true });
    if (result.success) return { values: result.data, errors: {} };
    const errors: Record<string, unknown> = {};
    for (const issue of result.error.issues) {
      const path = issue.path.length > 0 ? issue.path : ['root'];
      setPath(errors, path, {
        type: issue.code,
        message: encodeFieldMessage(issueToFieldMessage(issue)),
      });
    }
    return { values: {}, errors: errors as Awaited<ReturnType<Resolver<Input>>>['errors'] };
  };
}

/** `(error) => translated text` for a react-hook-form field error. */
export function useFieldErrorText(): (error: FieldError | undefined) => string | undefined {
  const tValidation = useTranslations('Validation');
  const tErrors = useTranslations('Errors');
  return useCallback(
    (error) => {
      const message = decodeFieldMessage(error?.message);
      if (!message) return error?.message || undefined;
      return message.ns === 'Validation'
        ? tValidation(message.key, message.values)
        : tErrors(message.key, message.values);
    },
    [tValidation, tErrors],
  );
}

/**
 * Puts an api error next to the field it is about. Returns false when the error is not about
 * a field, so the caller shows it as a form-level message instead.
 *
 * @param fieldForCode e.g. `{ EMAIL_TAKEN: 'email' }`
 */
export function applyServerFieldError<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fieldForCode: Partial<Record<MessageCode, Path<T>>> = {},
): boolean {
  if (!(error instanceof ApiRequestError)) return false;
  const { code, values } = messageForCode(error.code);

  const field = fieldForCode[code];
  if (field) {
    setError(
      field,
      { type: 'server', message: encodeFieldMessage({ ns: 'Errors', key: code, values }) },
      { shouldFocus: true },
    );
    return true;
  }

  // Field-level issues from the api's zod pipe (VALIDATION_ERROR or a domain code).
  if (Array.isArray(error.details)) {
    const issues = (error.details as ValidationIssue[]).filter((issue) => issue.path);
    issues.forEach((issue, index) => {
      const message: FieldMessage = issue.code
        ? { ns: 'Errors', key: messageForCode(issue.code).code }
        : { ns: 'Validation', key: 'invalid' };
      setError(
        issue.path as Path<T>,
        { type: 'server', message: encodeFieldMessage(message) },
        { shouldFocus: index === 0 },
      );
    });
    return issues.length > 0;
  }
  return false;
}
