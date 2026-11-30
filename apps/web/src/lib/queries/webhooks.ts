'use client';

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { WebhookDeliveryResponse, WebhookEndpointResponse } from '@nyx/contracts';
import { requestJson, sendJson } from '../api';
import { useSession } from '../session/session-provider';
import { queryKeys } from './keys';

/** One delivery attempt made by `POST /webhooks/dispatch`. */
export interface WebhookDispatchResult {
  endpointId: string;
  deliveryId: string;
  statusCode: number | null;
  status: 'success' | 'failed';
  durationMs: number;
  error?: string;
}

/** Response of `POST /webhooks/dispatch`. */
export interface WebhookDispatchResponse {
  /** Outbox events claimed in this run, including events with no subscribed endpoint. */
  processedCount: number;
  results: WebhookDispatchResult[];
}

export function useWebhookEndpoints(enabled = true): UseQueryResult<WebhookEndpointResponse[]> {
  const { apiFetch } = useSession();
  return useQuery({
    queryKey: queryKeys.webhookEndpoints(),
    queryFn: () => requestJson<WebhookEndpointResponse[]>(apiFetch, '/webhooks/endpoints'),
    enabled,
  });
}

/**
 * The latest 50 delivery attempts, optionally for a single endpoint.
 */
export function useWebhookDeliveries(
  endpointId: string | null,
  enabled = true,
): UseQueryResult<WebhookDeliveryResponse[]> {
  const { apiFetch } = useSession();
  return useQuery({
    queryKey: queryKeys.webhookDeliveries(endpointId),
    queryFn: () =>
      requestJson<WebhookDeliveryResponse[]>(
        apiFetch,
        endpointId
          ? `/webhooks/deliveries?endpointId=${encodeURIComponent(endpointId)}`
          : '/webhooks/deliveries',
      ),
    enabled,
  });
}

/**
 * Asks the API to claim pending outbox events and deliver them to the subscribed endpoints.
 */
export function useDispatchWebhooks(): UseMutationResult<WebhookDispatchResponse, Error, void> {
  const { apiFetch } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => sendJson<WebhookDispatchResponse>(apiFetch, '/webhooks/dispatch', 'POST'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.webhooks() }),
  });
}
