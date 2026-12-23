/**
 * avatar-dev-tools-flag — Explicit opt-in gate for internal avatar diagnostics in dev builds.
 * Location: src/app/character/avatar/avatar-dev-tools-flag.ts
 *
 * Only active when running a dev build (`import.meta.env.DEV`) AND the URL query
 * includes `?devAvatarTools=1`. Production and normal end-user sessions always return false.
 */
export function isAvatarDevToolsEnabled(
  search: string = typeof window !== 'undefined' ? window.location.search : '',
  isDev: boolean = Boolean(import.meta.env.DEV),
): boolean {
  if (!isDev) return false;
  try {
    return new URLSearchParams(search).get('devAvatarTools') === '1';
  } catch {
    return false;
  }
}
