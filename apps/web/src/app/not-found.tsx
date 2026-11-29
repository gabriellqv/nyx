'use client';

import React from 'react';
import Link from 'next/link';
import { NyxLogo } from '../components/nyx-logo';
import { LanguageSwitch } from '../components/language-switch';
import { Footer } from '../components/footer';
import { useI18n } from '../lib/i18n';

export default function NotFound(): React.JSX.Element {
  const { t } = useI18n();

  return (
    <main className="min-h-dvh flex flex-col justify-between items-center p-6 bg-nyx-background text-nyx-text relative">
      <div className="absolute top-6 right-6">
        <LanguageSwitch />
      </div>
      <div className="flex-1 flex flex-col items-center justify-center text-center max-w-md my-auto">
        <NyxLogo height={30} className="mb-6" />
        <h1 className="text-4xl font-semibold tracking-tight text-nyx-highlight">
          {t.notFound.code}
        </h1>
        <h2 className="text-lg font-medium text-nyx-text mt-2">{t.notFound.title}</h2>
        <p className="text-xs text-nyx-muted mt-2">{t.notFound.description}</p>
        <Link
          href="/"
          className="inline-flex items-center justify-center h-9 px-4 mt-6 rounded bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-medium transition"
        >
          {t.notFound.returnButton}
        </Link>
      </div>

      <Footer compact className="w-full max-w-4xl" />
    </main>
  );
}
