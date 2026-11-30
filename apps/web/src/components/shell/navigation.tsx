'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CreditCardIcon, HomeIcon, LedgerIcon, PixIcon, ReceiptIcon, TransferIcon } from '../icons';
import { useI18n } from '../../lib/i18n';
import { isActiveRoute, routes, type RoutePath } from './routes';

type IconComponent = (props: { size?: number; className?: string }) => React.JSX.Element;

interface DesktopNavLinkProps {
  href: RoutePath;
  label: string;
  Icon: IconComponent;
  active: boolean;
}

function DesktopNavLink({ href, label, Icon, active }: DesktopNavLinkProps): React.JSX.Element {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`h-full px-2.5 text-xs font-medium transition whitespace-nowrap flex items-center gap-2 shrink-0 border-b-2 active:scale-[0.98] ${
        active
          ? 'border-nyx-highlight text-nyx-highlight font-semibold'
          : 'border-transparent text-nyx-muted hover:text-nyx-text'
      }`}
    >
      <Icon size={15} className="shrink-0" />
      <span>{label}</span>
    </Link>
  );
}

export function DesktopNav(): React.JSX.Element {
  const { t } = useI18n();
  const pathname = usePathname();
  const items: Array<{ href: RoutePath; label: string; Icon: IconComponent }> = [
    { href: routes.overview, label: t.nav.overview, Icon: LedgerIcon },
    { href: routes.pix, label: t.nav.pix, Icon: PixIcon },
    { href: routes.cards, label: t.nav.cards, Icon: CreditCardIcon },
    { href: routes.statement, label: t.nav.statement, Icon: ReceiptIcon },
    { href: routes.transfers, label: t.nav.transfers, Icon: TransferIcon },
  ];

  return (
    <nav aria-label={t.nav.mainLabel} className="hidden md:flex items-center gap-1 lg:gap-3 h-16">
      {items.map(item => (
        <DesktopNavLink key={item.href} {...item} active={isActiveRoute(pathname, item.href)} />
      ))}
    </nav>
  );
}

interface MobileTone {
  text: string;
  iconBackground: string;
  glow: string;
  dot: string;
}

const PURPLE: MobileTone = {
  text: 'text-[#9c84e8]',
  iconBackground: 'bg-[#7963B5]/20 text-[#a994f5]',
  glow: 'drop-shadow-[0_0_8px_rgba(156,132,232,0.6)]',
  dot: 'bg-[#9c84e8] shadow-[0_0_6px_#9c84e8]',
};

const TEAL: MobileTone = {
  text: 'text-[#32BCAD]',
  iconBackground: 'bg-[#32BCAD]/20 text-[#32BCAD]',
  glow: 'drop-shadow-[0_0_8px_rgba(50,188,173,0.6)]',
  dot: 'bg-[#32BCAD] shadow-[0_0_6px_#32BCAD]',
};

const SKY: MobileTone = {
  text: 'text-[#38bdf8]',
  iconBackground: 'bg-sky-500/20 text-[#38bdf8]',
  glow: 'drop-shadow-[0_0_8px_rgba(56,189,248,0.6)]',
  dot: 'bg-[#38bdf8] shadow-[0_0_6px_#38bdf8]',
};

interface MobileNavLinkProps {
  href: RoutePath;
  label: string;
  Icon: IconComponent;
  tone: MobileTone;
  active: boolean;
}

function MobileNavLink({ href, label, Icon, tone, active }: MobileNavLinkProps): React.JSX.Element {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`group flex flex-col items-center justify-center py-1 rounded-2xl transition-all duration-200 active:scale-90 ${
        active ? tone.text : 'text-[#6c6e88] hover:text-[#a0a2be]'
      }`}
    >
      <div
        className={`p-1.5 rounded-xl transition-all duration-200 ${
          active ? tone.iconBackground : 'group-hover:bg-white/[0.04]'
        }`}
      >
        <Icon size={19} className={active ? tone.glow : ''} />
      </div>
      <span
        className={`text-[10px] tracking-tight mt-0.5 truncate max-w-full font-medium ${
          active ? 'text-white font-semibold' : 'text-[#7d7f99]'
        }`}
      >
        {label}
      </span>
      {active ? (
        <span className={`w-1.5 h-1.5 rounded-full mt-0.5 ${tone.dot}`} />
      ) : (
        <span className="w-1.5 h-1.5 mt-0.5 opacity-0" />
      )}
    </Link>
  );
}

/**
 * Edge-to-edge bottom navigation for small screens, with the transfer action raised in the middle.
 */
export function MobileNav(): React.JSX.Element {
  const { t } = useI18n();
  const pathname = usePathname();
  const transfersActive = isActiveRoute(pathname, routes.transfers);

  return (
    <nav
      aria-label={t.nav.mobileLabel}
      className="md:hidden fixed bottom-0 inset-x-0 w-full z-40 bg-[#0d0e1b]/95 backdrop-blur-2xl border-t border-white/[0.08] rounded-t-3xl shadow-[0_-12px_40px_rgba(0,0,0,0.7)] pt-2 pb-5 px-3 flex flex-col items-center"
    >
      <div className="grid grid-cols-5 items-end max-w-lg w-full">
        <MobileNavLink
          href={routes.overview}
          label={t.mobile.nav.overview}
          Icon={HomeIcon}
          tone={PURPLE}
          active={isActiveRoute(pathname, routes.overview)}
        />
        <MobileNavLink
          href={routes.pix}
          label={t.mobile.nav.pix}
          Icon={PixIcon}
          tone={TEAL}
          active={isActiveRoute(pathname, routes.pix)}
        />

        <div className="flex flex-col items-center justify-center relative -mt-7">
          <Link
            href={routes.transfers}
            aria-current={transfersActive ? 'page' : undefined}
            className="w-14 h-14 rounded-full p-[2.5px] bg-gradient-to-b from-[#a78bfa] via-[#7963B5] to-[#483582] shadow-[0_8px_24px_rgba(121,99,181,0.55),0_0_12px_rgba(121,99,181,0.35)] ring-4 ring-[#0d0e1b] active:scale-90 transition-all duration-200 flex items-center justify-center group"
            title={t.mobile.nav.transfer}
            aria-label={t.mobile.nav.transfer}
          >
            <div className="w-full h-full rounded-full bg-gradient-to-br from-[#8a72e8] via-[#7158c9] to-[#5a42b0] flex items-center justify-center text-white group-hover:brightness-110 transition shadow-inner">
              <TransferIcon
                size={20}
                className="transition-transform group-hover:rotate-180 duration-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]"
              />
            </div>
          </Link>
          <span
            aria-hidden="true"
            className={`text-[10px] tracking-tight mt-1 font-medium truncate ${
              transfersActive ? 'text-[#9c84e8] font-semibold' : 'text-[#7d7f99]'
            }`}
          >
            {t.mobile.nav.transfer}
          </span>
          {transfersActive ? (
            <span className="w-1.5 h-1.5 rounded-full bg-[#9c84e8] shadow-[0_0_6px_#9c84e8] mt-0.5" />
          ) : (
            <span className="w-1.5 h-1.5 mt-0.5 opacity-0" />
          )}
        </div>

        <MobileNavLink
          href={routes.cards}
          label={t.mobile.nav.cards}
          Icon={CreditCardIcon}
          tone={PURPLE}
          active={isActiveRoute(pathname, routes.cards)}
        />
        <MobileNavLink
          href={routes.statement}
          label={t.mobile.nav.statement}
          Icon={ReceiptIcon}
          tone={SKY}
          active={isActiveRoute(pathname, routes.statement)}
        />
      </div>

      <div className="w-32 h-1 bg-white/20 rounded-full mx-auto mt-2.5" aria-hidden="true" />
    </nav>
  );
}
