import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from '@bloom-builder/shared';
import { ApiException } from './api-exception';

export function notFound(what = 'Resource'): ApiException {
  return new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, `${what} not found`);
}

export function validationError(message: string, details?: unknown): ApiException {
  return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR, message, details);
}

/** MongoDB E11000 duplicate key error. */
export function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 11000;
}

/** A user's search text as a literal, case-insensitive regex (never a pattern they control). */
export function searchRegex(text: string): RegExp {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
}
