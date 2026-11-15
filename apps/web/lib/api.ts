import { type ApiError, isApiError } from '@bloom-builder/shared';

/** Web-only code used when the api can't be reached at all (no `{ code }` body). */
export const NETWORK_ERROR = 'NETWORK_ERROR';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** Thrown by `apiFetch` for any non-2xx response or network failure. */
export class ApiRequestError extends Error {
  readonly code: string;
  readonly status: number | null;
  readonly details: unknown;

  constructor(code: string, message: string, status: number | null, details?: unknown) {
    super(message);
    this.name = 'ApiRequestError';
    this.code = code;
    this.status = status;
    this.details = details;
  }

  static fromBody(body: ApiError, status: number): ApiRequestError {
    return new ApiRequestError(body.code, body.message, status, body.details);
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { credentials: 'include', ...init });
  } catch (err) {
    throw new ApiRequestError(
      NETWORK_ERROR,
      err instanceof Error ? err.message : 'fetch failed',
      null,
    );
  }

  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    if (isApiError(body)) throw ApiRequestError.fromBody(body, res.status);
    throw new ApiRequestError('UNKNOWN', `HTTP ${res.status}`, res.status);
  }
  return body as T;
}
