'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { CardResponse, CardTransactionResponse } from '@nyx/contracts';
import { requestJson } from '../api';
import { useSession } from '../session/session-provider';
import { queryKeys } from './keys';

export function useCards(): UseQueryResult<CardResponse[]> {
  const { apiFetch } = useSession();
  return useQuery({
    queryKey: queryKeys.cards(),
    queryFn: () => requestJson<CardResponse[]>(apiFetch, '/cards'),
  });
}

export function useCardTransactions(
  cardId: string | undefined,
): UseQueryResult<CardTransactionResponse[]> {
  const { apiFetch } = useSession();
  return useQuery({
    queryKey: queryKeys.cardTransactions(cardId ?? ''),
    queryFn: () =>
      requestJson<CardTransactionResponse[]>(apiFetch, `/cards/${cardId}/transactions`),
    enabled: Boolean(cardId),
  });
}
