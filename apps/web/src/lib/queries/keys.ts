/**
 * Every query and mutation key used by the console. Keys are hierarchical so a whole group can be
 * invalidated at once, e.g. `queryKeys.statements()` matches every account statement.
 */
export interface StatementFilters {
  from: string | null;
  direction: 'credit' | 'debit' | null;
}

export const queryKeys = {
  accounts: () => ['accounts'] as const,
  cards: () => ['cards'] as const,
  cardTransactions: (cardId: string) => ['cards', cardId, 'transactions'] as const,
  transfers: () => ['transfers'] as const,
  statements: () => ['statement'] as const,
  statement: (accountId: string, filters: StatementFilters) =>
    ['statement', accountId, filters] as const,
  webhooks: () => ['webhooks'] as const,
  webhookEndpoints: () => ['webhooks', 'endpoints'] as const,
  webhookDeliveries: (endpointId: string | null) =>
    ['webhooks', 'deliveries', endpointId ?? 'all'] as const,
};

export const mutationKeys = {
  reconcile: ['reconcile'] as const,
};
