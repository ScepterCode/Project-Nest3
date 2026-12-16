// "Sign in as": a platform admin uses the app as one of a school's admins or
// tutors, to see what they see and help them. See
// app/api/platform/impersonate/route.ts (start) and stop/route.ts (return).
//
// While it lasts, two cookies exist:
// - STASH_COOKIE holds the platform admin's own refresh token, so they can
//   return without signing in and entering a two-factor code again.
//   httpOnly (page scripts can't read it) and only sent to the impersonation
//   routes. Anyone holding it can resume the admin's session, so it is
//   short-lived and thrown away on sign-out or idle timeout.
// - BANNER_COOKIE says who is being impersonated, for the banner. Readable
//   by the page; it grants nothing.

export const STASH_COOKIE = 'pn_impersonator';
export const STASH_PATH = '/api/platform/impersonate';
export const BANNER_COOKIE = 'pn_impersonating';

/** How long a "sign in as" can last before the way back expires. */
export const IMPERSONATION_SECONDS = 2 * 60 * 60;

/** Only these roles can be signed in as. */
export const IMPERSONATABLE_ROLES = ['teacher', 'institution_admin'] as const;

export interface Stash {
  /** The platform admin's user id. */
  admin: string;
  /** The platform admin's refresh token. */
  rt: string;
  /** Who they signed in as. */
  target: string;
}

export interface Banner {
  name: string;
  role: string;
}

const secure = process.env.NODE_ENV === 'production';

export const stashCookie = (value: string, maxAge = IMPERSONATION_SECONDS) => ({
  name: STASH_COOKIE,
  value,
  httpOnly: true,
  secure,
  sameSite: 'strict' as const,
  path: STASH_PATH,
  maxAge,
});

export const bannerCookie = (
  value: string,
  maxAge = IMPERSONATION_SECONDS
) => ({
  name: BANNER_COOKIE,
  value,
  httpOnly: false,
  secure,
  sameSite: 'lax' as const,
  path: '/',
  maxAge,
});

/** Reads the banner cookie in the browser; null when not impersonating. */
export function readBanner(): Banner | null {
  if (typeof document === 'undefined') return null;
  const raw = document.cookie
    .split('; ')
    .find(c => c.startsWith(`${BANNER_COOKIE}=`))
    ?.slice(BANNER_COOKIE.length + 1);
  if (!raw) return null;
  try {
    return JSON.parse(decodeURIComponent(raw)) as Banner;
  } catch {
    return null;
  }
}
