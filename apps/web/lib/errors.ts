import {
  DELIVERY_MAX_DAYS_AHEAD,
  ErrorCode,
  isErrorCode,
  MAX_ADDRESSES_PER_USER,
  MAX_PRESETS_PER_USER,
} from '@bloom-builder/shared';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { ApiRequestError, NETWORK_ERROR, UNKNOWN_ERROR } from './api';

/** Every key under `Errors` in messages: api error codes + the two web-only codes. */
export type MessageCode = ErrorCode | typeof NETWORK_ERROR | typeof UNKNOWN_ERROR;

export interface ErrorMessage {
  code: MessageCode;
  values?: Record<string, string | number>;
}

/** ICU arguments some messages need; filled from shared constants, never hardcoded. */
const MESSAGE_VALUES: Partial<Record<MessageCode, Record<string, number>>> = {
  [ErrorCode.ADDRESS_LIMIT_REACHED]: { max: MAX_ADDRESSES_PER_USER },
  [ErrorCode.PRESET_LIMIT]: { max: MAX_PRESETS_PER_USER },
  [ErrorCode.CHECKOUT_DELIVERY_DATE_INVALID]: { max: DELIVERY_MAX_DAYS_AHEAD },
};

export function messageForCode(code: string): ErrorMessage {
  const known: MessageCode =
    isErrorCode(code) || code === NETWORK_ERROR ? (code as MessageCode) : UNKNOWN_ERROR;
  const values = MESSAGE_VALUES[known];
  return values ? { code: known, values } : { code: known };
}

/** Maps anything thrown by `apiFetch`/`authFetch` (or elsewhere) to a translatable message. */
export function messageForError(error: unknown): ErrorMessage {
  if (error instanceof ApiRequestError) return messageForCode(error.code);
  return { code: UNKNOWN_ERROR };
}

/** `(error) => translated text` in the current locale. */
export function useErrorText(): (error: unknown) => string {
  const t = useTranslations('Errors');
  return useCallback(
    (error: unknown) => {
      const { code, values } = messageForError(error);
      return t(code, values);
    },
    [t],
  );
}
