'use client';

import React from 'react';
import Link from 'next/link';
import type { AccountResponse, TransferResponse } from '@nyx/contracts';
import { TransferIcon } from '../icons';
import { useI18n, type TranslationDictionary } from '../../lib/i18n';
import { routes } from '../shell/routes';
import { MoneyDisplay } from '../money-display';

interface RecentTransfersProps {
  transfers: TransferResponse[];
  accounts?: AccountResponse[];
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
 * The latest transfers with institutional clarity and no developer debug clutter.
 */
export function RecentTransfers({
  transfers,
  accounts,
  loading,
}: RecentTransfersProps): React.JSX.Element {
  const { t } = useI18n();
  const visible = transfers.slice(0, VISIBLE_TRANSFERS);

  const getAccountLabel = (id: string): string => {
    const match = accounts?.find(a => a.id === id);
    if (match) return match.accountNumber;
    return `Conta ••••${id.slice(-4)}`;
  };

  return (
    <section className="flex flex-col gap-3.5" aria-labelledby="recent-transfers-title">
      <div className="flex items-center justify-between">
        <h2 id="recent-transfers-title" className="text-sm font-semibold text-white tracking-tight">
          {t.transfers.recentTitle}
        </h2>
        <Link
          href={routes.statement}
          className="text-xs text-nyx-highlight hover:text-white transition font-medium"
        >
          {t.mobile.viewAll}
        </Link>
      </div>

      {/* Mobile list */}
      <div className="md:hidden flex flex-col gap-2.5">
        {loading && transfers.length === 0 ? (
          <div className="flex flex-col gap-2.5 animate-pulse" aria-busy="true">
            {[1, 2, 3].map(n => (
              <div
                key={n}
                className="h-16 rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.06]"
              />
            ))}
          </div>
        ) : transfers.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[#121324]/60 border border-dashed border-white/[0.08] text-center text-xs text-nyx-muted">
            {t.transfers.emptyText}
          </div>
        ) : (
          visible.map(transfer => (
            <div
              key={transfer.id}
              className="p-3.5 rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] flex items-center justify-between gap-3 transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-nyx-sidebar border border-white/[0.06] flex items-center justify-center shrink-0 text-nyx-highlight">
                  <TransferIcon size={16} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    {transfer.description || t.statement.atomicTransferFallback}
                  </div>
                  <div className="text-[11px] text-nyx-muted mt-0.5 truncate font-mono">
                    {getAccountLabel(transfer.sourceAccountId)}
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="text-xs font-semibold text-white tabular-nums">
                  <MoneyDisplay value={transfer.amount} currency={transfer.currency} />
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

      {/* Desktop table */}
      <div className="hidden md:block rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] overflow-hidden shadow-sm">
        {loading && transfers.length === 0 ? (
          <div className="p-4 flex flex-col gap-3 animate-pulse" aria-busy="true">
            {[1, 2, 3, 4].map(n => (
              <div
                key={n}
                className="flex items-center justify-between py-2 border-b border-white/[0.04] last:border-0"
              >
                <div className="flex flex-col gap-1">
                  <div className="h-3.5 w-36 bg-nyx-sidebar rounded" />
                  <div className="h-2.5 w-24 bg-nyx-sidebar rounded" />
                </div>
                <div className="h-3 w-28 bg-nyx-sidebar rounded" />
                <div className="h-3 w-28 bg-nyx-sidebar rounded" />
                <div className="h-4 w-20 bg-nyx-sidebar rounded" />
              </div>
            ))}
          </div>
        ) : transfers.length === 0 ? (
          <div className="p-8 text-center text-xs text-nyx-muted flex flex-col items-center justify-center gap-2">
            <TransferIcon size={20} className="text-nyx-muted opacity-50" />
            <span>{t.transfers.emptyText}</span>
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] bg-[#121324]/60 text-nyx-muted font-mono uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4 font-medium">{t.transfers.thTransaction}</th>
                <th className="py-3 px-4 font-medium">{t.transfers.thDebit}</th>
                <th className="py-3 px-4 font-medium">{t.transfers.thCredit}</th>
                <th className="py-3 px-4 font-medium text-right">{t.transfers.thAmount}</th>
                <th className="py-3 px-4 font-medium text-right">{t.transfers.thStatus}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {visible.map(transfer => (
                <tr key={transfer.id} className="hover:bg-white/[0.02] transition-colors">
                  <td className="py-3 px-4">
                    <div className="font-medium text-white">
                      {transfer.description || t.statement.atomicTransferFallback}
                    </div>
                    <div className="text-[11px] text-nyx-muted font-mono mt-0.5">
                      {new Date(transfer.createdAt).toLocaleDateString([], {
                        day: '2-digit',
                        month: 'short',
                      })}{' '}
                      •{' '}
                      {new Date(transfer.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-nyx-muted">
                    <span>{getAccountLabel(transfer.sourceAccountId)}</span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-nyx-muted">
                    <span>{getAccountLabel(transfer.destinationAccountId)}</span>
                  </td>
                  <td className="py-3 px-4 text-right font-semibold text-white tabular-nums text-xs">
                    <MoneyDisplay value={transfer.amount} currency={transfer.currency} />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                        transfer.status === 'posted'
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          : 'bg-amber-500/10 text-amber-300 border border-amber-500/20'
                      }`}
                    >
                      {transfer.status === 'posted' && (
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      )}
                      <span>{transferStatusLabel(transfer.status, t)}</span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
