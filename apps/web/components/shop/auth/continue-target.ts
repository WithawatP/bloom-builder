import { routes } from '@/lib/routes';

export type ContinueKind = 'order' | 'save' | 'presets' | 'builder' | 'other' | 'home';

/** What "continue" means after confirming the email, from the sign-up's `next` path (M5.2). */
export function continueKind(next: string | null | undefined): ContinueKind {
  if (!next) return 'home';
  let url: URL;
  try {
    url = new URL(next, 'http://local.invalid');
  } catch {
    return 'other';
  }
  if (url.pathname !== routes.builder) return url.pathname === routes.home ? 'home' : 'other';
  const resume = url.searchParams.get('resume');
  if (resume === 'order' || resume === 'save' || resume === 'presets') return resume;
  return 'builder';
}
