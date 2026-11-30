'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthResponse, UserProfile } from '@nyx/contracts';
import { API_URL, type ApiFetch } from '../api';

interface SessionContextValue {
  accessToken: string | null;
  user: UserProfile | null;
  isAdmin: boolean;
  /** True until the first attempt to restore a session from the refresh cookie finishes. */
  restoring: boolean;
  /** fetch() with the bearer token, renewing it once on 401. Accepts paths relative to the API. */
  apiFetch: ApiFetch;
  applySession: (auth: AuthResponse) => void;
  signOut: () => void;
  completeOnboarding: (customerId: string) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

/**
 * Owns the signed-in session. The access token lives only in memory. The refresh token is an
 * httpOnly cookie that scripts cannot read; it is exchanged for a new access token when the
 * current one expires. The query cache is cleared whenever the session ends or changes user, so
 * no data from one session is shown in the next.
 */
export function SessionProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const queryClient = useQueryClient();
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [restoring, setRestoring] = useState(true);

  const accessTokenRef = useRef<string | null>(null);
  const userIdRef = useRef<string | null>(null);
  const refreshInFlight = useRef<Promise<string | null> | null>(null);

  const applySession = useCallback(
    (auth: AuthResponse): void => {
      if (userIdRef.current !== auth.user.id) {
        queryClient.clear();
      }
      userIdRef.current = auth.user.id;
      accessTokenRef.current = auth.accessToken;
      setAccessToken(auth.accessToken);
      setUser(auth.user);
    },
    [queryClient],
  );

  const clearSession = useCallback((): void => {
    accessTokenRef.current = null;
    userIdRef.current = null;
    setAccessToken(null);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  /**
   * Exchanges the refresh cookie for a new access token. Concurrent callers share one request,
   * because presenting the same refresh token twice is treated as token theft by the API.
   */
  const refreshSession = useCallback((): Promise<string | null> => {
    refreshInFlight.current ??= (async () => {
      try {
        const response = await fetch(`${API_URL}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
        });
        if (!response.ok) {
          return null;
        }
        const auth: AuthResponse = await response.json();
        applySession(auth);
        return auth.accessToken;
      } catch {
        return null;
      } finally {
        refreshInFlight.current = null;
      }
    })();
    return refreshInFlight.current;
  }, [applySession]);

  const apiFetch = useCallback<ApiFetch>(
    async (url, init) => {
      const fullUrl = url.startsWith('http')
        ? url
        : `${API_URL}${url.startsWith('/') ? '' : '/'}${url}`;
      const send = (token: string | null): Promise<Response> => {
        const headers = new Headers(init?.headers);
        if (token) {
          headers.set('Authorization', `Bearer ${token}`);
        }
        return fetch(fullUrl, { ...init, headers });
      };

      const response = await send(accessTokenRef.current);
      if (response.status !== 401) {
        return response;
      }
      const renewedToken = await refreshSession();
      if (!renewedToken) {
        clearSession();
        return response;
      }
      return send(renewedToken);
    },
    [refreshSession, clearSession],
  );

  const signOut = useCallback((): void => {
    void fetch(`${API_URL}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(
      () => undefined,
    );
    clearSession();
  }, [clearSession]);

  const completeOnboarding = useCallback((customerId: string): void => {
    setUser(current => (current ? { ...current, customerId } : current));
  }, []);

  useEffect(() => {
    void refreshSession().finally(() => setRestoring(false));
  }, [refreshSession]);

  const value = useMemo<SessionContextValue>(
    () => ({
      accessToken,
      user,
      isAdmin: user?.role === 'admin',
      restoring,
      apiFetch,
      applySession,
      signOut,
      completeOnboarding,
    }),
    [accessToken, user, restoring, apiFetch, applySession, signOut, completeOnboarding],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error('useSession must be used within a SessionProvider');
  }
  return context;
}
