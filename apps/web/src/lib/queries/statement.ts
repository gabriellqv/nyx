'use client';

import {
  useInfiniteQuery,
  type InfiniteData,
  type UseInfiniteQueryResult,
} from '@tanstack/react-query';
import type { StatementPage } from '@nyx/contracts';
import { requestJson } from '../api';
import { useSession } from '../session/session-provider';
import { queryKeys, type StatementFilters } from './keys';

const PAGE_SIZE = 25;

/**
 * Pages through an account statement, newest first. Each page is fetched with the cursor the
 * previous one returned.
 */
export function useStatement(
  accountId: string,
  filters: StatementFilters,
): UseInfiniteQueryResult<InfiniteData<StatementPage, string | null>> {
  const { apiFetch } = useSession();
  return useInfiniteQuery({
    queryKey: queryKeys.statement(accountId, filters),
    enabled: Boolean(accountId),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
      if (filters.from) params.set('from', filters.from);
      if (filters.direction) params.set('direction', filters.direction);
      if (pageParam) params.set('cursor', pageParam);
      return requestJson<StatementPage>(apiFetch, `/accounts/${accountId}/statement?${params}`);
    },
    getNextPageParam: lastPage => (lastPage.hasMore ? lastPage.nextCursor : null),
  });
}
