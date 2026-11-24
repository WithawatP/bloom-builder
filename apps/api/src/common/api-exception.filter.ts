import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { type ApiError, ErrorCode, isApiError } from '@bloom-builder/shared';
import type { Response } from 'express';

function codeForStatus(status: number): ErrorCode {
  if (status === 401) return ErrorCode.AUTH_UNAUTHORIZED;
  if (status === 403) return ErrorCode.FORBIDDEN;
  if (status === 404) return ErrorCode.NOT_FOUND;
  if (status === 400 || status === 413 || status === 422) return ErrorCode.VALIDATION_ERROR;
  return ErrorCode.INTERNAL_ERROR;
}

/** Normalises every error response to `{ code, message, details? }` (CLAUDE.md rule 7). */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();

      if (isApiError(payload)) {
        const retryAfter = (payload.details as { retryAfterSeconds?: unknown } | undefined)
          ?.retryAfterSeconds;
        if (payload.code === ErrorCode.RATE_LIMITED && typeof retryAfter === 'number') {
          res.setHeader('Retry-After', String(retryAfter));
        }
        res.status(status).json(payload);
        return;
      }

      // Built-in Nest exceptions: { statusCode, message, error } or a plain string.
      const message =
        typeof payload === 'string'
          ? payload
          : Array.isArray((payload as { message?: unknown }).message)
            ? 'Validation failed'
            : String((payload as { message?: unknown }).message ?? exception.message);
      const details =
        typeof payload === 'object' && Array.isArray((payload as { message?: unknown }).message)
          ? (payload as { message: unknown[] }).message
          : undefined;

      const body: ApiError = { code: codeForStatus(status), message };
      if (details !== undefined) body.details = details;
      res.status(status).json(body);
      return;
    }

    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    const body: ApiError = { code: ErrorCode.INTERNAL_ERROR, message: 'Internal server error' };
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json(body);
  }
}
