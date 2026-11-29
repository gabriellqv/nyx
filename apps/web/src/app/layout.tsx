import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { I18nProvider } from '../lib/i18n';

// Fonts are bundled from npm packages instead of downloaded from Google Fonts during the build,
// so builds do not depend on an external service.
const plusJakartaSans = localFont({
  src: '../../node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2',
  variable: '--font-sans',
  display: 'swap',
  weight: '200 800',
});

const spaceMono = localFont({
  src: [
    {
      path: '../../node_modules/@fontsource/space-mono/files/space-mono-latin-400-normal.woff2',
      weight: '400',
      style: 'normal',
    },
    {
      path: '../../node_modules/@fontsource/space-mono/files/space-mono-latin-700-normal.woff2',
      weight: '700',
      style: 'normal',
    },
  ],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Nyx',
  description:
    'Institutional financial infrastructure platform with immutable double-entry ledger, atomic transfers, and automated reconciliation.',
  icons: {
    icon: '/favicon.svg',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>): React.JSX.Element {
  return (
    <html lang="en" className={`${plusJakartaSans.variable} ${spaceMono.variable}`}>
      <body className="font-sans antialiased">
        <I18nProvider>{children}</I18nProvider>
      </body>
    </html>
  );
}
