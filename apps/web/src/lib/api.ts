/**
 * Resolves the base URL for API requests.
 * In the browser on Vercel (same-origin), requests route under the `/api` prefix.
 * In server-side executions (SSR / route handlers), requests use the Vercel service binding `process.env.API_URL`.
 * In local development, falls back to `NEXT_PUBLIC_API_URL` or `http://localhost:3001`.
 */
function resolveApiUrl(): string {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  if (typeof window !== 'undefined') {
    return process.env.NODE_ENV === 'production' || process.env.VERCEL
      ? '/api'
      : 'http://localhost:3001';
  }
  return process.env.API_URL ?? 'http://localhost:3001';
}

export const API_URL = resolveApiUrl();

export type ApiFetch = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * A non-2xx API response. The message is the one the API returned, or empty when it sent none,
 * so callers can fall back to a translated message.
 */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * Sends a request through the session-aware fetch and parses the JSON body, throwing an
 * {@link ApiError} for non-2xx responses.
 */
export async function requestJson<T>(
  apiFetch: ApiFetch,
  url: string,
  init?: RequestInit,
): Promise<T> {
  const response = await apiFetch(url, init);
  if (!response.ok) {
    throw new ApiError(response.status, await readApiError(response, ''));
  }
  return (await response.json()) as T;
}

/**
 * Sends a JSON body with the given method and parses the JSON response.
 */
export function sendJson<T>(
  apiFetch: ApiFetch,
  url: string,
  method: 'POST' | 'PATCH' | 'PUT',
  body?: unknown,
): Promise<T> {
  return requestJson<T>(apiFetch, url, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
}

/**
 * Picks a message to show for a failed request: the API message when there is one, the fallback
 * for API errors without a message, and the error's own message otherwise (e.g. network errors).
 */
export function describeError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return error.message || fallback;
  }
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Extracts a readable message from an API error response. Validation errors are returned by the
 * API as nested objects, so they are flattened instead of rendered as "[object Object]".
 */
export async function readApiError(response: Response, fallback: string): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === 'object' && 'message' in body) {
      const message = (body as { message: unknown }).message;
      if (typeof message === 'string') return message;
      if (Array.isArray(message)) return message.join('; ');
    }
    if (body && typeof body === 'object') {
      const issues = Object.values(body as Record<string, unknown>)
        .flatMap(value =>
          value && typeof value === 'object' && '_errors' in value
            ? ((value as { _errors: unknown[] })._errors as string[])
            : [],
        )
        .filter(Boolean);
      if (issues.length > 0) return issues.join('; ');
    }
  } catch {
    // The body was not JSON; fall through to the generic message.
  }
  return fallback;
}

/**
 * Creates a key that identifies one user intent. Reuse it when retrying the same operation so
 * the API can return the original result instead of executing it twice.
 */
export function newIdempotencyKey(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}
