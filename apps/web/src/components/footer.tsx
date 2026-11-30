import React from 'react';
import { useI18n } from '../lib/i18n';
import { NyxLogo } from './nyx-logo';
import { ShieldCheckIcon, ActivityIcon } from './icons';

interface FooterProps {
  className?: string;
  compact?: boolean;
}

export function Footer({ className = '', compact = false }: FooterProps): React.JSX.Element {
  const { t } = useI18n();

  if (compact) {
    return (
      <footer className={`pt-6 border-t border-nyx-border text-xs text-nyx-muted ${className}`}>
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <div className="flex items-center gap-2">
            <NyxLogo height={18} variant="wordmark" />
          </div>
          <div className="text-[11px] text-nyx-muted/80">{t.footer.copyright}</div>
        </div>
      </footer>
    );
  }

  return (
    <footer
      className={`mt-auto pt-10 pb-6 border-t border-nyx-border/80 flex flex-col gap-8 text-xs text-nyx-muted ${className}`}
    >
      {/* Upper Grid: Brand, Operational Status, Architecture and Navigation */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
        {/* Column 1: Brand & Institutional Mission */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2.5">
            <NyxLogo height={22} variant="wordmark" />
          </div>
          <p className="text-xs leading-relaxed text-nyx-muted/90 max-w-sm">{t.footer.tagline}</p>

          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-nyx-card/60 border border-nyx-border text-nyx-text font-medium">
              <ShieldCheckIcon size={12} className="text-[#4ade80]" />
              {t.footer.immutableLedgerBadge}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-nyx-card/60 border border-nyx-border text-nyx-text font-medium">
              <ActivityIcon size={12} className="text-nyx-highlight" />
              {t.footer.doubleEntryBadge}
            </span>
          </div>
        </div>

        {/* Column 2: Protocol & Architecture */}
        <div className="flex flex-col gap-2.5">
          <span className="font-semibold text-nyx-text text-xs tracking-wider uppercase">
            {t.footer.protocolCol}
          </span>
          <ul className="flex flex-col gap-2 text-xs">
            <li>
              <span className="text-nyx-muted/80 flex items-center gap-1.5">
                {t.footer.ledgerArchitecture}
              </span>
            </li>
            <li>
              <span className="text-nyx-muted/80 flex items-center gap-1.5">
                {t.footer.doubleEntryInvariants}
              </span>
            </li>
            <li>
              <a
                href={
                  process.env.NEXT_PUBLIC_API_URL
                    ? `${process.env.NEXT_PUBLIC_API_URL}/docs`
                    : '/docs'
                }
                target="_blank"
                rel="noreferrer"
                className="hover:text-nyx-highlight cursor-pointer transition-colors flex items-center gap-1.5"
              >
                {t.footer.apiDocs}
              </a>
            </li>
          </ul>
        </div>

        {/* Column 3: Compliance & Security */}
        <div className="flex flex-col gap-2.5">
          <span className="font-semibold text-nyx-text text-xs tracking-wider uppercase">
            {t.footer.complianceCol}
          </span>
          <ul className="flex flex-col gap-2 text-xs">
            <li>
              <span className="hover:text-nyx-highlight cursor-pointer transition-colors">
                {t.footer.securityPolicy}
              </span>
            </li>
            <li>
              <span className="hover:text-nyx-highlight cursor-pointer transition-colors">
                {t.footer.auditVerification}
              </span>
            </li>
            <li>
              <span className="hover:text-nyx-highlight cursor-pointer transition-colors">
                {t.footer.termsOfCustody}
              </span>
            </li>
            <li>
              <span className="hover:text-nyx-highlight cursor-pointer transition-colors">
                {t.footer.privacyNotice}
              </span>
            </li>
          </ul>
        </div>

        {/* Column 4: System Telemetry & High-Reliability Stack */}
        <div className="flex flex-col gap-3">
          <span className="font-semibold text-nyx-text text-xs tracking-wider uppercase">
            {t.footer.stackTitle}
          </span>

          {/* Engine Status Card */}
          <div className="p-3 rounded bg-nyx-card/70 border border-nyx-border flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-nyx-muted flex items-center gap-1.5">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#4ade80] opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-[#4ade80]"></span>
                </span>
                {t.footer.statusOperational}
              </span>
            </div>

            <div className="text-[11px] font-mono text-[#4ade80] bg-[#142328] px-2 py-1 rounded border border-[#224840]">
              {t.footer.balancedInvariance}
            </div>
          </div>

          {/* Institutional Compliance Ribbon */}
          <div className="flex items-center gap-2 text-[11px] font-mono text-nyx-muted bg-nyx-sidebar/80 px-2.5 py-1.5 rounded border border-nyx-border">
            <ShieldCheckIcon size={13} className="text-[#4ade80] shrink-0" />
            <span className="truncate">{t.footer.securityComplianceTag}</span>
          </div>
        </div>
      </div>

      {/* Lower Bar: Copyright & Institutional Invariance Note */}
      <div className="pt-6 border-t border-nyx-border/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
        <p className="text-[11px] text-nyx-muted">{t.footer.copyright}</p>
        <p className="text-[11px] text-nyx-muted/80 font-mono tracking-tight">
          {t.footer.missionDisclaimer}
        </p>
      </div>
    </footer>
  );
}
