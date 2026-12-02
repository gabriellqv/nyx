'use client';

import React, { useState } from 'react';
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

interface MobileNavLinkProps {
  href: RoutePath;
  label: string;
  Icon: IconComponent;
  active: boolean;
  onHover: () => void;
}

function MobileNavLink({
  href,
  label,
  Icon,
  active,
  onHover,
}: MobileNavLinkProps): React.JSX.Element {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      onMouseEnter={onHover}
      onFocus={onHover}
      className={`relative z-10 group flex flex-col items-center justify-center gap-1 pt-3 pb-3 px-1 transition-all duration-200 ease-out active:scale-95 motion-reduce:transition-none ${
        active ? 'text-nyx-highlight' : 'text-nyx-muted hover:text-nyx-text'
      }`}
    >
      <Icon
        size={21}
        className={`shrink-0 transition-transform duration-200 ease-out motion-reduce:transition-none ${
          active ? '-translate-y-0.5 scale-[1.06]' : 'group-hover:-translate-y-0.5'
        }`}
      />
      <span
        className={`text-[11px] leading-none tracking-tight truncate max-w-full transition-colors duration-200 ${
          active
            ? 'text-white font-semibold'
            : 'text-nyx-muted group-hover:text-nyx-text font-medium'
        }`}
      >
        {label}
      </span>
    </Link>
  );
}

/**
 * Clean flat edge-to-edge bottom navigation bar for mobile screens with smooth sliding active
 * and hover indicators.
 */
export function MobileNav(): React.JSX.Element {
  const { t } = useI18n();
  const pathname = usePathname();
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [lastHoveredIndex, setLastHoveredIndex] = useState<number>(0);

  const items: Array<{ href: RoutePath; label: string; Icon: IconComponent }> = [
    { href: routes.overview, label: t.mobile.nav.overview, Icon: HomeIcon },
    { href: routes.pix, label: t.mobile.nav.pix, Icon: PixIcon },
    { href: routes.transfers, label: t.mobile.nav.transfer, Icon: TransferIcon },
    { href: routes.cards, label: t.mobile.nav.cards, Icon: CreditCardIcon },
    { href: routes.statement, label: t.mobile.nav.statement, Icon: ReceiptIcon },
  ];

  const activeIndex = items.findIndex(item => isActiveRoute(pathname, item.href));
  const hoverTrackIndex = hoveredIndex ?? lastHoveredIndex;

  return (
    <nav
      aria-label={t.nav.mobileLabel}
      className="md:hidden fixed bottom-0 inset-x-0 w-full z-40 bg-[#121222]/95 backdrop-blur-xl border-t border-white/[0.08]"
    >
      <div
        className="relative grid grid-cols-5 max-w-lg mx-auto w-full"
        onMouseLeave={() => setHoveredIndex(null)}
        onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setHoveredIndex(null);
          }
        }}
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-1.5 left-0 w-1/5 px-1.5 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            hoveredIndex !== null ? 'opacity-100' : 'opacity-0'
          }`}
          style={{ transform: `translateX(${hoverTrackIndex * 100}%)` }}
        >
          <div className="w-full h-full rounded-xl bg-white/[0.05]" />
        </div>

        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -top-[1px] left-0 w-1/5 flex justify-center transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            activeIndex >= 0 ? 'opacity-100' : 'opacity-0'
          }`}
          style={{ transform: `translateX(${Math.max(0, activeIndex) * 100}%)` }}
        >
          <span className="w-12 h-[3px] rounded-full bg-nyx-highlight" />
        </div>

        {items.map((item, index) => (
          <MobileNavLink
            key={item.href}
            href={item.href}
            label={item.label}
            Icon={item.Icon}
            active={index === activeIndex}
            onHover={() => {
              setHoveredIndex(index);
              setLastHoveredIndex(index);
            }}
          />
        ))}
      </div>
    </nav>
  );
}
