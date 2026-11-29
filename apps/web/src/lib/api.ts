export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export type ApiFetch = (url: string, init?: RequestInit) => Promise<Response>;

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
