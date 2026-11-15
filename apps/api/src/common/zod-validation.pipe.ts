import { HttpStatus, type PipeTransform } from '@nestjs/common';
import { ErrorCode, isErrorCode, type ValidationIssue } from '@bloom-builder/shared';
import type { z } from 'zod';
import { ApiException } from './api-exception';

function issueCode(issue: z.core.$ZodIssue): ErrorCode | undefined {
  if (issue.code !== 'custom') return undefined;
  const code: unknown = issue.params?.code;
  return isErrorCode(code) ? code : undefined;
}

/** Converts zod issues into the `details` of an API error. */
export function toValidationIssues(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((issue) => {
    const code = issueCode(issue);
    const entry: ValidationIssue = {
      path: issue.path.map(String).join('.'),
      message: issue.message,
    };
    if (code) entry.code = code;
    return entry;
  });
}

/**
 * Validates and parses a request part with a schema from `@bloom-builder/shared`.
 * Responds 400 VALIDATION_ERROR — or, when an issue carries a domain code in its params
 * (e.g. ADDRESS_PROVINCE_NOT_SERVED), 400 with that code. `details` lists every issue.
 */
export class ZodValidationPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;

    const details = toValidationIssues(result.error);
    const domain = details.find((issue) => issue.code !== undefined);
    if (domain?.code) {
      throw new ApiException(HttpStatus.BAD_REQUEST, domain.code, domain.message, details);
    }
    throw new ApiException(
      HttpStatus.BAD_REQUEST,
      ErrorCode.VALIDATION_ERROR,
      'Validation failed',
      details,
    );
  }
}
