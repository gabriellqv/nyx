'use client';

import React from 'react';
import Link from 'next/link';
import type { TransferResponse } from '@nyx/contracts';
import { TransferIcon } from '../icons';
import { StatusBadge } from '../status-badge';
import { useI18n, type TranslationDictionary } from '../../lib/i18n';
import { routes } from '../shell/routes';

interface RecentTransfersProps {
  transfers: TransferResponse[];
  loading: boolean;
}

const VISIBLE_TRANSFERS = 5;

function transferStatusLabel(status: TransferResponse['status'], t: TranslationDictionary): string {
  if (status === 'reversed') return t.status.reversed;
  if (status === 'posted') return t.status.settled;
  if (status === 'failed') return t.status.failed;
  return t.status.pending;
}

/**
 * The latest transfers: cards on small screens, a table on larger ones.
 */
export function RecentTransfers({ transfers, loading }: RecentTransfersProps): React.JSX.Element {
  const { t, formatMoney } = useI18n();
  const visible = transfers.slice(0, VISIBLE_TRANSFERS);

  return (
    <section className="flex flex-col gap-3" aria-labelledby="recent-transfers-title">
      <div className="flex items-center justify-between">
        <h2 id="recent-transfers-title" className="text-sm font-semibold text-nyx-text">
          {t.transfers.recentTitle}
        </h2>
        <Link
          href={routes.statement}
          className="md:hidden text-xs text-nyx-highlight font-medium hover:underline"
        >
          {t.mobile.viewAll}
        </Link>
      </div>

      <div className="md:hidden flex flex-col gap-2.5">
        {loading && transfers.length === 0 ? (
          <div className="flex flex-col gap-2.5 animate-pulse" aria-busy="true">
            {[1, 2, 3].map(n => (
              <div key={n} className="h-16 rounded-2xl bg-nyx-card border border-nyx-border" />
            ))}
          </div>
        ) : transfers.length === 0 ? (
          <div className="p-6 rounded-2xl bg-nyx-card border border-nyx-border text-center text-xs text-nyx-muted">
            {t.transfers.emptyText}
          </div>
        ) : (
          visible.map(transfer => (
            <div
              key={transfer.id}
              className="p-3.5 rounded-2xl bg-nyx-card border border-nyx-border flex items-center justify-between gap-3 hover:border-nyx-highlight/30 transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-nyx-sidebar border border-nyx-border flex items-center justify-center shrink-0 text-nyx-highlight">
                  <TransferIcon size={16} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-nyx-text truncate">
                    {transfer.description || t.statement.atomicTransferFallback}
                  </div>
                  <div className="text-[11px] text-nyx-muted mt-0.5 truncate font-mono">
                    {new Date(transfer.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    • {t.statement.accountPrefix} {transfer.sourceAccountId.slice(0, 6)}...
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="text-xs font-semibold text-nyx-text font-mono tabular-nums">
                  {formatMoney(transfer.amount, transfer.currency)}
                </div>
                <div className="mt-0.5">
                  <span
                    className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                      transfer.status === 'posted'
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                        : 'bg-amber-500/10 text-amber-300 border-amber-500/20'
                    }`}
                  >
                    {transferStatusLabel(transfer.status, t)}
                  </span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="hidden md:block rounded-xl bg-nyx-card border border-nyx-border overflow-x-auto">
        {loading && transfers.length === 0 ? (
          <div className="p-4 flex flex-col gap-3 animate-pulse" aria-busy="true">
            {[1, 2, 3, 4].map(n => (
              <div
                key={n}
                className="flex items-center justify-between py-2 border-b border-nyx-border/30 last:border-0"
              >
                <div className="flex flex-col gap-1">
                  <div className="h-3.5 w-36 bg-nyx-sidebar rounded" />
                  <div className="h-2.5 w-24 bg-nyx-sidebar rounded" />
                </div>
                <div className="h-3 w-28 bg-nyx-sidebar rounded" />
                <div className="h-3 w-28 bg-nyx-sidebar rounded" />
                <div className="h-4 w-20 bg-nyx-sidebar rounded" />
                <div className="h-5 w-16 bg-nyx-sidebar rounded-full" />
              </div>
            ))}
          </div>
        ) : transfers.length === 0 ? (
          <div className="p-8 text-center text-xs text-nyx-muted flex flex-col items-center justify-center gap-2">
            <TransferIcon size={20} className="text-nyx-muted opacity-50" />
            <span>{t.transfers.emptyText}</span>
          </div>
        ) : (
          <>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-nyx-border bg-nyx-sidebar/60 text-nyx-muted">
                  <th className="py-2.5 px-3 font-medium">{t.transfers.thTransaction}</th>
                  <th className="py-2.5 px-3 font-medium">{t.transfers.thDebit}</th>
                  <th className="py-2.5 px-3 font-medium">{t.transfers.thCredit}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.transfers.thAmount}</th>
                  <th className="py-2.5 px-3 font-medium text-center">{t.transfers.thFee}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{t.transfers.thStatus}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nyx-border/40">
                {visible.map(transfer => (
                  <tr key={transfer.id} className="hover:bg-nyx-sidebar/30 transition">
                    <td className="py-2.5 px-3 font-medium text-nyx-text">
                      <div>{transfer.description || t.statement.atomicTransferFallback}</div>
                      <code className="text-[11px] text-nyx-muted block">
                        {transfer.id.slice(0, 16)}...
                      </code>
                    </td>
                    <td className="py-2.5 px-3 text-nyx-muted">
                      <span className="text-[#f87171] mr-1">-</span>
                      <span>{transfer.sourceAccountId.slice(0, 12)}...</span>
                    </td>
                    <td className="py-2.5 px-3 text-nyx-muted">
                      <span className="text-[#4ade80] mr-1">+</span>
                      <span>{transfer.destinationAccountId.slice(0, 12)}...</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-nyx-text tabular-nums">
                      {formatMoney(transfer.amount, transfer.currency)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className="px-1.5 py-0.5 rounded text-[11px] bg-[#142328] text-[#4ade80] border border-[#224840]">
                        {t.transfers.feeFree}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <StatusBadge
                        status={transfer.status === 'posted' ? 'settled' : 'pending'}
                        label={transferStatusLabel(transfer.status, t)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {transfers.length > VISIBLE_TRANSFERS && (
              <div className="p-2.5 bg-nyx-sidebar/40 border-t border-nyx-border/40 text-center">
                <Link
                  href={routes.statement}
                  className="text-xs text-nyx-highlight hover:underline font-medium"
                >
                  {t.mobile.viewAll}
                </Link>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
