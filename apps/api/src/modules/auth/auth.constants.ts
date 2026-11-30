export const JWT_ISSUER = 'nyx-api';
export const JWT_AUDIENCE = 'nyx-console';
export const JWT_ALGORITHM = 'HS256';

/** Access tokens are short-lived; sessions continue through refresh token rotation. */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
/** Lifetime of a single refresh token before it must be rotated. */
export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Absolute lifetime of a session, regardless of how often it is refreshed. */
export const SESSION_MAX_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

export const REFRESH_TOKEN_COOKIE = 'nyx_refresh_token';
export const REFRESH_TOKEN_COOKIE_PATH =
  process.env.REFRESH_COOKIE_PATH ||
  (process.env.API_PREFIX || process.env.VERCEL ? '/api/auth' : '/auth');

export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;
export const PASSWORD_HASH_ROUNDS = 12;

export interface AccessTokenPayload {
  sub: string;
  ver: number;
}
