import { HttpException, type HttpStatus } from '@nestjs/common';
import type { ApiError, ErrorCode } from '@bloom-builder/shared';

/** Throw this to return a `{ code, message, details? }` error with a specific status. */
export class ApiException extends HttpException {
  constructor(status: HttpStatus, code: ErrorCode, message: string, details?: unknown) {
    const body: ApiError = details === undefined ? { code, message } : { code, message, details };
    super(body, status);
  }
}
