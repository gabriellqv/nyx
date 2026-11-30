'use client';

import { useCallback } from 'react';
import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  AccountPageResponse,
  AccountResponse,
  LedgerReconciliationResponse,
} from '@nyx/contracts';
import { requestJson, sendJson } from '../api';
import { useSession } from '../session/session-provider';
import { mutationKeys, queryKeys } from './keys';

/** The console shows up to this many accounts, as before. */
const ACCOUNT_LIMIT = 100;

export function useAccounts(): UseQueryResult<AccountResponse[]> {
  const { apiFetch } = useSession();
  return useQuery({
    queryKey: queryKeys.accounts(),
    queryFn: async () => {
      const page = await requestJson<AccountPageResponse>(
        apiFetch,
        `/accounts?limit=${ACCOUNT_LIMIT}`,
      );
      return page.items;
    },
  });
}

/**
 * Returns a callback that refetches everything a ledger posting can change: balances, the
 * transfer list, and account statements.
 */
export function useInvalidateBalances(): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.accounts() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.transfers() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.statements() }),
    ]);
  }, [queryClient]);
}

export interface DepositVariables {
  accountId: string;
  amount: string;
  idempotencyKey: string;
  description: string;
}

export function useDeposit(): UseMutationResult<AccountResponse, Error, DepositVariables> {
  const { apiFetch } = useSession();
  const invalidateBalances = useInvalidateBalances();
  return useMutation({
    mutationFn: ({ accountId, ...body }: DepositVariables) =>
      sendJson<AccountResponse>(apiFetch, `/accounts/${accountId}/deposit`, 'POST', body),
    onSuccess: () => invalidateBalances(),
  });
}

/**
 * Compares an account's stored balance with the balance derived from its ledger entries. It is a
 * mutation because each run is an explicit audit the user asks for, not cached data.
 */
export function useReconcileAccount(): UseMutationResult<
  LedgerReconciliationResponse,
  Error,
  string
> {
  const { apiFetch } = useSession();
  return useMutation({
    mutationKey: mutationKeys.reconcile,
    // Keep the result until the session ends so the reconciliation page can show the last run.
    gcTime: Infinity,
    mutationFn: (accountId: string) =>
      requestJson<LedgerReconciliationResponse>(apiFetch, `/accounts/${accountId}/reconcile`),
  });
}

/**
 * The most recent successful reconciliation in this session, wherever it was started from.
 */
export function useLatestReconciliation(): LedgerReconciliationResponse | null {
  const results = useMutationState({
    filters: { mutationKey: mutationKeys.reconcile, status: 'success' },
    select: mutation => mutation.state.data as LedgerReconciliationResponse | undefined,
  });
  return results.at(-1) ?? null;
}
