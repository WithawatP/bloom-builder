import {
  type AuthResponse,
  type EmailSentResponse,
  ErrorCode,
  type InviteRegisterRequest,
  type LoginRequest,
  type RegisterRequest,
  type ResendVerificationRequest,
  type ResetPasswordRequest,
  type UserProfile,
  type VerifyEmailResponse,
} from '@bloom-builder/shared';
import { type ApiFetchInit, ApiRequestError, apiFetch, isApiRequestError } from '../api';
import { createRefreshCoordinator, type RefreshCoordinator } from './refresh-coordinator';
import { sessionStore } from './session-store';

const CHANNEL_NAME = 'bb-auth';
/**
 * Non-secret hint that this browser has signed in before. Without it, a reload skips the
 * /auth/refresh call, so anonymous visitors don't fire a 401 on every page.
 */
const HINT_KEY = 'bb_has_session';

type LogoutMessage = { type: 'logout' };

let coordinator: RefreshCoordinator<AuthResponse> | null = null;
let channel: BroadcastChannel | null = null;

function storageHint(value?: boolean): boolean {
  try {
    if (value === true) window.localStorage.setItem(HINT_KEY, '1');
    if (value === false) window.localStorage.removeItem(HINT_KEY);
    return window.localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return true; // storage blocked: just try the refresh
  }
}

function applyAuth(result: AuthResponse) {
  sessionStore.setSession(result.accessToken, result.user);
  storageHint(true);
}

function clearLocalSession() {
  sessionStore.setAnonymous();
  storageHint(false);
}

/** Lazily wires the coordinator to navigator.locks + BroadcastChannel (browser only). */
function getCoordinator(): RefreshCoordinator<AuthResponse> {
  if (coordinator) return coordinator;
  channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL_NAME);
  channel?.addEventListener('message', (event: MessageEvent<LogoutMessage>) => {
    if (event.data?.type === 'logout') clearLocalSession();
  });
  const locks = typeof navigator !== 'undefined' && navigator.locks ? navigator.locks : null;
  coordinator = createRefreshCoordinator<AuthResponse>({
    refresh: () => apiFetch<AuthResponse>('/auth/refresh', { method: 'POST' }),
    locks,
    channel,
    onRemoteResult: applyAuth,
  });
  return coordinator;
}

/** The refresh cookie is gone/invalid or the account is disabled — the user must sign in. */
function isSessionEnded(error: unknown): boolean {
  return (
    isApiRequestError(error, ErrorCode.AUTH_REFRESH_INVALID) ||
    isApiRequestError(error, ErrorCode.AUTH_ACCOUNT_DISABLED)
  );
}

/** Single-flight refresh (see refresh-coordinator.ts). Ends the local session if it fails. */
export async function refreshSession(): Promise<AuthResponse> {
  try {
    const result = await getCoordinator().refresh();
    applyAuth(result);
    return result;
  } catch (error) {
    if (isSessionEnded(error)) clearLocalSession();
    throw error;
  }
}

/** Called once when the app opens: recover the session from the refresh cookie. */
export async function restoreSession(): Promise<void> {
  getCoordinator(); // start listening to other tabs even when anonymous
  if (!storageHint()) {
    if (sessionStore.get().status === 'loading') sessionStore.setAnonymous();
    return;
  }
  try {
    await refreshSession();
  } catch {
    // Network errors keep the hint so the next load tries again.
    sessionStore.setAnonymous();
  }
}

export async function login(body: LoginRequest): Promise<AuthResponse> {
  return signedIn(await apiFetch<AuthResponse>('/auth/login', { method: 'POST', json: body }));
}

/** Signs in this tab and tells the other tabs. */
function signedIn<T extends AuthResponse>(result: T): T {
  applyAuth(result);
  getCoordinator().publish(result);
  return result;
}

/** (M5.2) Creates the account and emails a confirmation link — no session until it is opened. */
export function register(body: RegisterRequest): Promise<EmailSentResponse> {
  return apiFetch<EmailSentResponse>('/auth/register', { method: 'POST', json: body });
}

/** (M5.2) A new confirmation link (same answer for any address). */
export function resendVerification(body: ResendVerificationRequest): Promise<EmailSentResponse> {
  return apiFetch<EmailSentResponse>('/auth/verify-email/resend', { method: 'POST', json: body });
}

/** (M5.2) Opens the confirmation link: confirms the email and signs in. */
export async function verifyEmail(token: string): Promise<VerifyEmailResponse> {
  return signedIn(
    await apiFetch<VerifyEmailResponse>('/auth/verify-email', { method: 'POST', json: { token } }),
  );
}

/** (M5.2) Emails a reset link (same answer for any address). */
export function forgotPassword(email: string): Promise<EmailSentResponse> {
  return apiFetch<EmailSentResponse>('/auth/forgot-password', { method: 'POST', json: { email } });
}

/** (M5.2) New password from the reset link; every other device is signed out, this one signed in. */
export async function resetPassword(body: ResetPasswordRequest): Promise<AuthResponse> {
  return signedIn(
    await apiFetch<AuthResponse>('/auth/reset-password', { method: 'POST', json: body }),
  );
}

/** (M5.2) A new admin account through an invitation link (signed in). */
export async function registerByInvite(body: InviteRegisterRequest): Promise<AuthResponse> {
  return signedIn(
    await apiFetch<AuthResponse>('/auth/invites/register', { method: 'POST', json: body }),
  );
}

/** (M5.2) The signed-in account takes an invitation; the session's profile becomes an admin's. */
export async function acceptInvite(token: string): Promise<UserProfile> {
  const user = await authFetch<UserProfile>('/auth/invites/accept', {
    method: 'POST',
    json: { token },
  });
  sessionStore.setUser(user);
  return user;
}

/**
 * The role may have changed since sign-in (M5.2: an admin removed from the team). After a 403
 * FORBIDDEN, re-read the profile so admin-only UI follows the server at once.
 */
let profileRefresh: Promise<void> | null = null;
function refreshProfileAfterForbidden(token: string): void {
  profileRefresh ??= apiFetch<UserProfile>('/me', {
    headers: { Authorization: `Bearer ${token}` },
  })
    .then((user) => sessionStore.setUser(user))
    .catch(() => undefined)
    .finally(() => {
      profileRefresh = null;
    });
}

export async function logout(): Promise<void> {
  try {
    await apiFetch<void>('/auth/logout', { method: 'POST' });
  } catch {
    // Always 204 when reachable; offline we still forget the session locally.
  }
  clearLocalSession();
  getCoordinator();
  const message: LogoutMessage = { type: 'logout' };
  channel?.postMessage(message);
}

function withBearer(init: ApiFetchInit, token: string): ApiFetchInit {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  return { ...init, headers };
}

/**
 * Authenticated request. Waits for session restore when needed, and on 401 AUTH_UNAUTHORIZED
 * (expired access token) refreshes once and retries.
 */
export async function authFetch<T>(path: string, init: ApiFetchInit = {}): Promise<T> {
  const current = sessionStore.get();
  let token = current.accessToken;
  if (!token) {
    if (current.status === 'anonymous') {
      throw new ApiRequestError(ErrorCode.AUTH_UNAUTHORIZED, 'Not signed in', 401);
    }
    token = (await refreshSession()).accessToken;
  }

  try {
    return await apiFetch<T>(path, withBearer(init, token));
  } catch (error) {
    if (isApiRequestError(error, ErrorCode.AUTH_ACCOUNT_DISABLED)) clearLocalSession();
    if (isApiRequestError(error, ErrorCode.FORBIDDEN)) refreshProfileAfterForbidden(token);
    if (!isApiRequestError(error, ErrorCode.AUTH_UNAUTHORIZED)) throw error;
    const refreshed = await refreshSession();
    return apiFetch<T>(path, withBearer(init, refreshed.accessToken));
  }
}
