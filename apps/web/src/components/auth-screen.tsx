'use client';

import React, { useState } from 'react';
import { registerUserSchema, type AuthResponse } from '@nyx/contracts';
import { NyxLogo } from './nyx-logo';
import { LanguageSwitch } from './language-switch';
import { Footer } from './footer';
import { useI18n } from '../lib/i18n';
import { API_URL, readApiError } from '../lib/api';

interface AuthScreenProps {
  onAuthenticated: (auth: AuthResponse) => void;
}

const inputClass =
  'w-full h-10 px-3 rounded bg-nyx-sidebar border border-nyx-border text-sm focus:outline-none focus:border-nyx-highlight';

/**
 * Sign-in and self-service registration. Both start a session: the access token stays in memory
 * and the refresh token arrives in an httpOnly cookie.
 */
export function AuthScreen({ onAuthenticated }: AuthScreenProps): React.JSX.Element {
  const { t } = useI18n();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const switchMode = (next: 'login' | 'register'): void => {
    setMode(next);
    setError(null);
    setPassword('');
  };

  const performLogin = async (loginEmail: string, loginPassword: string): Promise<void> => {
    setEmail(loginEmail);
    setPassword(loginPassword);
    setError(null);
    setSubmitting(true);
    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      if (response.ok) {
        setPassword('');
        onAuthenticated((await response.json()) as AuthResponse);
        return;
      }
      if (response.status === 429) {
        throw new Error(t.auth.tooManyAttempts);
      }
      if (response.status === 401) {
        throw new Error(t.auth.invalidCredentials);
      }
      throw new Error(await readApiError(response, t.auth.invalidCredentials));
    } catch (caught) {
      setError(
        caught instanceof TypeError
          ? t.auth.apiOfflineWarning
          : caught instanceof Error
            ? caught.message
            : t.auth.invalidCredentials,
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setError(null);

    if (mode === 'login') {
      await performLogin(email, password);
      return;
    }

    const parsed = registerUserSchema.safeParse({ name, email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t.auth.registerFailed);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(`${API_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name, email, password }),
      });
      if (response.ok) {
        setPassword('');
        onAuthenticated((await response.json()) as AuthResponse);
        return;
      }
      if (response.status === 429) {
        throw new Error(t.auth.tooManyAttempts);
      }
      throw new Error(await readApiError(response, t.auth.registerFailed));
    } catch (caught) {
      setError(
        caught instanceof TypeError
          ? t.auth.apiOfflineWarning
          : caught instanceof Error
            ? caught.message
            : t.auth.registerFailed,
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isRegister = mode === 'register';

  return (
    <main className="min-h-dvh bg-nyx-background text-nyx-text flex flex-col justify-between p-4 sm:p-8">
      <div className="flex-1 flex items-center justify-center py-8">
        <section className="w-full max-w-sm rounded bg-nyx-card border border-nyx-border p-6 shadow-xl shadow-black/20">
          <div className="flex items-start justify-between gap-4 mb-6">
            <div>
              <NyxLogo height={24} />
              <h1 className="text-lg font-semibold mt-5">
                {isRegister ? t.auth.registerTitle : t.auth.title}
              </h1>
              <p className="text-xs text-nyx-muted mt-1">
                {isRegister ? t.auth.registerSubtitle : t.auth.subtitle}
              </p>
            </div>
            <LanguageSwitch />
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
            {isRegister && (
              <div>
                <label htmlFor="auth-name" className="block text-xs text-nyx-muted mb-1">
                  {t.auth.name}
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={name}
                  onChange={event => setName(event.target.value)}
                  className={inputClass}
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs text-nyx-muted mb-1">
                {t.auth.email}
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete={isRegister ? 'email' : 'username'}
                value={email}
                onChange={event => setEmail(event.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs text-nyx-muted mb-1">
                {t.auth.password}
              </label>
              <input
                id="auth-password"
                type="password"
                required
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                aria-describedby={isRegister ? 'auth-password-hint' : undefined}
                value={password}
                onChange={event => setPassword(event.target.value)}
                className={inputClass}
              />
              {isRegister && (
                <p id="auth-password-hint" className="text-[11px] text-nyx-muted mt-1">
                  {t.auth.passwordHint}
                </p>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="p-2.5 rounded bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 leading-relaxed"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="h-10 rounded bg-nyx-primary hover:bg-nyx-primary-hover text-white text-sm font-medium disabled:opacity-50 transition"
            >
              {isRegister
                ? submitting
                  ? t.auth.registering
                  : t.auth.createAccount
                : submitting
                  ? t.auth.signingIn
                  : t.auth.signIn}
            </button>

            <button
              type="button"
              onClick={() => switchMode(isRegister ? 'login' : 'register')}
              className="text-xs text-nyx-highlight hover:underline"
            >
              {isRegister ? t.auth.haveAccount : t.auth.noAccount}
            </button>
          </form>

          {!isRegister && (
            <div className="mt-6 pt-5 border-t border-nyx-border/80">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-semibold text-nyx-muted uppercase tracking-wider">
                  {t.auth.demoAccountsTitle}
                </span>
                <span className="text-[10px] text-nyx-muted/70">{t.auth.demoAccountsSubtitle}</span>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => performLogin('gabriel@nyx.app', 'Gabriel2026!#Nyx')}
                  className="w-full text-left p-3 rounded bg-nyx-sidebar hover:bg-nyx-surface border border-nyx-border hover:border-nyx-highlight/40 transition group flex items-center justify-between"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-nyx-text group-hover:text-nyx-highlight transition">
                        Gabriel Queiroz
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 font-mono font-medium">
                        Admin
                      </span>
                    </div>
                    <p className="text-[11px] text-nyx-muted mt-0.5 font-mono">gabriel@nyx.app</p>
                  </div>
                  <span className="text-xs text-nyx-muted group-hover:text-nyx-highlight font-medium transition">
                    {t.auth.demoLoginAction} &rarr;
                  </span>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => performLogin('cliente@nyx.app', 'NyxClient2026!#Secure')}
                  className="w-full text-left p-3 rounded bg-nyx-sidebar hover:bg-nyx-surface border border-nyx-border hover:border-nyx-highlight/40 transition group flex items-center justify-between"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-nyx-text group-hover:text-nyx-highlight transition">
                        Marina Costa
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono font-medium">
                        Cliente
                      </span>
                    </div>
                    <p className="text-[11px] text-nyx-muted mt-0.5 font-mono">cliente@nyx.app</p>
                  </div>
                  <span className="text-xs text-nyx-muted group-hover:text-nyx-highlight font-medium transition">
                    {t.auth.demoLoginAction} &rarr;
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      <Footer compact className="w-full max-w-5xl mx-auto" />
    </main>
  );
}
