'use client';

import { useCallback } from 'react';
import type { AccountResponse } from '@nyx/contracts';
import { useI18n } from '../../lib/i18n';
import { describeError } from '../../lib/api';
import { useReconcileAccount } from '../../lib/queries';
import { useNotice } from '../shell/notice';

/**
 * Runs a reconciliation for one account and reports the outcome in the feedback banner. The
 * result itself is read with `useLatestReconciliation`.
 */
export function useRunReconciliation(accounts: AccountResponse[]): {
  run: (accountId: string) => Promise<void>;
  isPending: boolean;
} {
  const { t } = useI18n();
  const { showNotice } = useNotice();
  const reconcile = useReconcileAccount();
  const { mutateAsync } = reconcile;

  const run = useCallback(
    async (accountId: string): Promise<void> => {
      try {
        const result = await mutateAsync(accountId);
        const account = accounts.find(item => item.id === accountId);
        const accountNumber = account ? account.accountNumber : accountId.slice(0, 8);
        showNotice({
          type: result.isReconciled ? 'ok' : 'error',
          message: result.isReconciled
            ? t.notices.reconciliationSuccess(accountNumber)
            : t.notices.reconciliationDiscrepancy(accountNumber),
        });
      } catch (error) {
        showNotice({
          type: 'error',
          message: t.notices.reconciliationError(describeError(error, t.notices.genericFailure)),
        });
      }
    },
    [accounts, mutateAsync, showNotice, t],
  );

  return { run, isPending: reconcile.isPending };
}
