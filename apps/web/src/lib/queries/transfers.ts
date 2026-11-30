'use client';

import {
  useMutation,
  useQuery,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { CreateTransferRequest, TransferPageResponse, TransferResponse } from '@nyx/contracts';
import { requestJson, sendJson } from '../api';
import { useSession } from '../session/session-provider';
import { useInvalidateBalances } from './accounts';
import { queryKeys } from './keys';

const TRANSFER_LIMIT = 100;

export function useTransfers(): UseQueryResult<TransferResponse[]> {
  const { apiFetch } = useSession();
  return useQuery({
    queryKey: queryKeys.transfers(),
    queryFn: async () => {
      const page = await requestJson<TransferPageResponse>(
        apiFetch,
        `/transfers?limit=${TRANSFER_LIMIT}`,
      );
      return page.items;
    },
  });
}

export function useCreateTransfer(): UseMutationResult<
  TransferResponse,
  Error,
  CreateTransferRequest
> {
  const { apiFetch } = useSession();
  const invalidateBalances = useInvalidateBalances();
  return useMutation({
    mutationFn: (request: CreateTransferRequest) =>
      sendJson<TransferResponse>(apiFetch, '/transfers', 'POST', request),
    onSuccess: () => invalidateBalances(),
  });
}
