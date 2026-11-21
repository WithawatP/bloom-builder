import { type ApiError, isApiError } from '@bloom-builder/shared';

/** Web-only code used when the api can't be reached at all (no `{ code }` body). */
export const NETWORK_ERROR = 'NETWORK_ERROR';
/** Web-only code for a non-2xx response without an `{ code, message }` body. */
export const UNKNOWN_ERROR = 'UNKNOWN';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
/**
 * `pnpm dev:lan` only: the api runs on this port of whatever host the page was opened on
 * (localhost on the computer, the LAN address on a phone), so the refresh cookie stays same-site.
 */
const SAME_HOST_PORT = process.env.NEXT_PUBLIC_API_SAME_HOST_PORT;

/** Base URL of the api for this page: NEXT_PUBLIC_API_URL, or the page's host under dev:lan. */
export function apiBaseUrl(): string {
  if (SAME_HOST_PORT && typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:${SAME_HOST_PORT}`;
  }
  return API_URL;
}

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

export interface ApiFetchInit extends Omit<RequestInit, 'body'> {
  /** Serialised as JSON with the matching Content-Type. */
  json?: unknown;
  body?: RequestInit['body'];
}

/**
 * Unauthenticated request to the api. Always sends cookies (`credentials: 'include'`) so the
 * httpOnly refresh cookie reaches /auth/*. Returns `undefined` for 204 responses.
 */
export async function apiFetch<T>(path: string, init: ApiFetchInit = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  const requestHeaders = new Headers(headers);
  if (json !== undefined) requestHeaders.set('Content-Type', 'application/json');

  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl()}${path}`, {
      credentials: 'include',
      ...rest,
      headers: requestHeaders,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch (err) {
    throw new ApiRequestError(
      NETWORK_ERROR,
      err instanceof Error ? err.message : 'fetch failed',
      null,
    );
  }

  if (res.status === 204) return undefined as T;
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    if (isApiError(body)) throw ApiRequestError.fromBody(body, res.status);
    throw new ApiRequestError(UNKNOWN_ERROR, `HTTP ${res.status}`, res.status);
  }
  return body as T;
}

export function isApiRequestError(error: unknown, code?: string): error is ApiRequestError {
  return error instanceof ApiRequestError && (code === undefined || error.code === code);
}
