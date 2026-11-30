'use client';

import React, { useState } from 'react';
import {
  MINIMUM_CUSTOMER_AGE,
  ageOn,
  onboardingRequestSchema,
  type OnboardingResponse,
  type UserProfile,
} from '@nyx/contracts';
import { NyxLogo } from './nyx-logo';
import { LanguageSwitch } from './language-switch';
import { useI18n } from '../lib/i18n';
import { readApiError, type ApiFetch } from '../lib/api';

interface OnboardingScreenProps {
  user: UserProfile;
  apiFetch: ApiFetch;
  onCompleted: (result: OnboardingResponse) => void;
  onSignOut: () => void;
}

const inputClass =
  'w-full h-10 px-3 rounded bg-nyx-sidebar border border-nyx-border text-sm focus:outline-none focus:border-nyx-highlight';

function formatCpf(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  return digits
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
}

/**
 * Collects the data needed to open a checking account for a registered user.
 */
export function OnboardingScreen({
  user,
  apiFetch,
  onCompleted,
  onSignOut,
}: OnboardingScreenProps): React.JSX.Element {
  const { t } = useI18n();
  const [fullName, setFullName] = useState(user.name);
  const [documentNumber, setDocumentNumber] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setError(null);

    const parsed = onboardingRequestSchema.safeParse({ fullName, documentNumber, birthDate });
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      setError(
        field === 'documentNumber'
          ? t.onboarding.invalidCpf
          : field === 'birthDate'
            ? t.onboarding.invalidBirthDate
            : t.onboarding.invalidName,
      );
      return;
    }
    if (ageOn(parsed.data.birthDate, new Date()) < MINIMUM_CUSTOMER_AGE) {
      setError(t.onboarding.underage(MINIMUM_CUSTOMER_AGE));
      return;
    }

    setSubmitting(true);
    try {
      const response = await apiFetch('/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, documentNumber, birthDate }),
      });
      if (!response.ok) {
        throw new Error(await readApiError(response, t.onboarding.failed));
      }
      onCompleted((await response.json()) as OnboardingResponse);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t.onboarding.failed);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-dvh bg-nyx-background text-nyx-text flex items-center justify-center p-4 sm:p-8">
      <section className="w-full max-w-md rounded bg-nyx-card border border-nyx-border p-6 shadow-xl shadow-black/20">
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <NyxLogo height={24} />
            <h1 className="text-lg font-semibold mt-5">{t.onboarding.title}</h1>
            <p className="text-xs text-nyx-muted mt-1">{t.onboarding.subtitle}</p>
          </div>
          <LanguageSwitch />
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <div>
            <label htmlFor="onboarding-name" className="block text-xs text-nyx-muted mb-1">
              {t.onboarding.fullName}
            </label>
            <input
              id="onboarding-name"
              type="text"
              required
              autoComplete="name"
              value={fullName}
              onChange={event => setFullName(event.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="onboarding-cpf" className="block text-xs text-nyx-muted mb-1">
              {t.onboarding.cpf}
            </label>
            <input
              id="onboarding-cpf"
              type="text"
              inputMode="numeric"
              required
              placeholder="000.000.000-00"
              value={documentNumber}
              onChange={event => setDocumentNumber(formatCpf(event.target.value))}
              className={`${inputClass} font-mono`}
            />
          </div>

          <div>
            <label htmlFor="onboarding-birth" className="block text-xs text-nyx-muted mb-1">
              {t.onboarding.birthDate}
            </label>
            <input
              id="onboarding-birth"
              type="date"
              required
              value={birthDate}
              onChange={event => setBirthDate(event.target.value)}
              className={inputClass}
            />
          </div>

          <p className="text-[11px] text-nyx-muted leading-relaxed">{t.onboarding.privacyNote}</p>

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
            {submitting ? t.onboarding.submitting : t.onboarding.submit}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="text-xs text-nyx-muted hover:text-nyx-text"
          >
            {t.auth.signOut}
          </button>
        </form>
      </section>
    </main>
  );
}
