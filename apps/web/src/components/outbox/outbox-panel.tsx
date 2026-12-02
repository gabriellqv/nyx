'use client';

import React, { useId, useState } from 'react';
import type { WebhookDeliveryResponse, WebhookEndpointResponse } from '@nyx/contracts';
import { AlertIcon, CheckIcon, OutboxIcon } from '../icons';
import { StatusBadge, type ExtendedStatus } from '../status-badge';
import { useI18n } from '../../lib/i18n';
import { useNotice } from '../shell/notice';
import { ApiError, describeError } from '../../lib/api';
import {
  useDispatchWebhooks,
  useWebhookDeliveries,
  useWebhookEndpoints,
  type WebhookDispatchResponse,
} from '../../lib/queries';

const DELIVERY_BADGE: Record<WebhookDeliveryResponse['status'], ExtendedStatus> = {
  success: 'settled',
  failed: 'error',
  pending: 'pending',
  processing: 'pending',
};

function loadErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError && error.message ? `${fallback} ${error.message}` : fallback;
}

function ErrorState({ message }: { message: string }): React.JSX.Element {
  return (
    <div
      role="alert"
      className="p-3 rounded border text-xs flex items-center gap-2 bg-[#2d1622] border-[#5e223f] text-[#f87171]"
    >
      <AlertIcon size={15} />
      <span>{message}</span>
    </div>
  );
}

function EmptyState({ message }: { message: string }): React.JSX.Element {
  return (
    <div className="p-8 rounded border border-dashed border-nyx-border bg-nyx-card/30 text-center text-xs text-nyx-muted">
      {message}
    </div>
  );
}

function TableSkeleton({ rows }: { rows: number }): React.JSX.Element {
  return (
    <div
      className="rounded bg-nyx-card border border-nyx-border p-4 flex flex-col gap-3 animate-pulse"
      aria-busy="true"
    >
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="h-4 bg-nyx-sidebar rounded" />
      ))}
    </div>
  );
}

/**
 * Webhook endpoints registered with the API, their latest delivery attempts, and a button that
 * dispatches pending outbox events.
 */
export function OutboxPanel(): React.JSX.Element {
  const { t } = useI18n();
  const { showNotice } = useNotice();
  const filterSelectId = useId();
  const [endpointFilter, setEndpointFilter] = useState<string | null>(null);

  const endpointsQuery = useWebhookEndpoints();
  const deliveriesQuery = useWebhookDeliveries(endpointFilter);
  const dispatch = useDispatchWebhooks();

  const endpoints = endpointsQuery.data ?? [];

  const handleDispatch = (): void => {
    dispatch.mutate(undefined, {
      onSuccess: data => {
        const succeeded = data.results.filter(item => item.status === 'success').length;
        const failed = data.results.filter(item => item.status !== 'success').length;
        showNotice({
          type: failed > 0 ? 'warning' : 'ok',
          message: t.outbox.dispatchResult(data.processedCount, succeeded, failed),
        });
      },
      onError: error => {
        showNotice({
          type: 'error',
          message: t.outbox.dispatchFailed(describeError(error, t.notices.genericFailure)),
        });
      },
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="p-5 rounded bg-nyx-card border border-nyx-border flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-nyx-text">{t.outbox.title}</h2>
            <p className="text-xs text-nyx-muted mt-1 leading-relaxed max-w-3xl">
              {t.outbox.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDispatch}
            disabled={dispatch.isPending}
            className="h-9 px-4 rounded bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-medium transition shrink-0 disabled:opacity-50 flex items-center gap-2"
          >
            <OutboxIcon size={14} />
            <span>{dispatch.isPending ? t.outbox.dispatching : t.outbox.dispatchButton}</span>
          </button>
        </div>

        {dispatch.isError && (
          <ErrorState
            message={t.outbox.dispatchFailed(
              describeError(dispatch.error, t.notices.genericFailure),
            )}
          />
        )}
        {dispatch.isSuccess && <DispatchSummary result={dispatch.data} endpoints={endpoints} />}
      </div>

      <section className="flex flex-col gap-3" aria-labelledby="webhook-endpoints-title">
        <h2 id="webhook-endpoints-title" className="text-sm font-semibold text-nyx-text">
          {t.outbox.endpointsTitle}
        </h2>
        {endpointsQuery.isPending ? (
          <TableSkeleton rows={2} />
        ) : endpointsQuery.isError ? (
          <ErrorState
            message={loadErrorMessage(endpointsQuery.error, t.outbox.endpointsLoadFailed)}
          />
        ) : endpoints.length === 0 ? (
          <EmptyState message={t.outbox.endpointsEmpty} />
        ) : (
          <EndpointsTable endpoints={endpoints} />
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="webhook-deliveries-title">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 id="webhook-deliveries-title" className="text-sm font-semibold text-nyx-text">
              {t.outbox.deliveriesTitle}
            </h2>
            <p className="text-xs text-nyx-muted mt-0.5">{t.outbox.deliveriesSubtitle}</p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor={filterSelectId} className="text-xs text-nyx-muted whitespace-nowrap">
              {t.outbox.endpointFilterLabel}
            </label>
            <select
              id={filterSelectId}
              value={endpointFilter ?? ''}
              onChange={event => setEndpointFilter(event.target.value || null)}
              className="h-8 px-2.5 rounded bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text focus:outline-none focus:border-nyx-highlight max-w-xs"
            >
              <option value="">{t.outbox.allEndpoints}</option>
              {endpoints.map(endpoint => (
                <option key={endpoint.id} value={endpoint.id}>
                  {endpoint.url}
                </option>
              ))}
            </select>
          </div>
        </div>

        {deliveriesQuery.isPending ? (
          <TableSkeleton rows={4} />
        ) : deliveriesQuery.isError ? (
          <ErrorState
            message={loadErrorMessage(deliveriesQuery.error, t.outbox.deliveriesLoadFailed)}
          />
        ) : deliveriesQuery.data.length === 0 ? (
          <EmptyState message={t.outbox.deliveriesEmpty} />
        ) : (
          <DeliveriesTable deliveries={deliveriesQuery.data} endpoints={endpoints} />
        )}
      </section>
    </div>
  );
}

function DispatchSummary({
  result,
  endpoints,
}: {
  result: WebhookDispatchResponse;
  endpoints: WebhookEndpointResponse[];
}): React.JSX.Element {
  const { t } = useI18n();
  const succeeded = result.results.filter(item => item.status === 'success').length;
  const failed = result.results.length - succeeded;

  return (
    <div
      role="status"
      className={`p-3 rounded border text-xs flex flex-col gap-2 ${
        failed === 0
          ? 'bg-[#142328] border-[#224840] text-[#4ade80]'
          : 'bg-[#2d1622] border-[#5e223f] text-[#f87171]'
      }`}
    >
      <div className="flex items-center gap-2">
        {failed === 0 ? <CheckIcon size={15} /> : <AlertIcon size={15} />}
        <span>{t.outbox.dispatchResult(result.processedCount, succeeded, failed)}</span>
      </div>
      {result.results.length > 0 && (
        <ul className="flex flex-col gap-1 font-mono text-[11px] text-nyx-muted">
          {result.results.map(item => (
            <li key={item.deliveryId} className="flex flex-wrap gap-x-3">
              <span className={item.status === 'success' ? 'text-[#4ade80]' : 'text-[#f87171]'}>
                {t.outbox.deliveryStatus[item.status]}
              </span>
              <span>
                {endpoints.find(endpoint => endpoint.id === item.endpointId)?.url ??
                  item.endpointId}
              </span>
              <span>{item.statusCode ?? '-'}</span>
              <span>{t.outbox.durationMs(item.durationMs)}</span>
              {item.error && <span className="break-all">{item.error}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EndpointsTable({
  endpoints,
}: {
  endpoints: WebhookEndpointResponse[];
}): React.JSX.Element {
  const { t } = useI18n();
  return (
    <div className="rounded bg-nyx-card border border-nyx-border overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-nyx-border bg-nyx-sidebar/60 text-nyx-muted">
            <th className="py-2.5 px-3 font-medium">{t.outbox.thUrl}</th>
            <th className="py-2.5 px-3 font-medium">{t.outbox.thEvents}</th>
            <th className="py-2.5 px-3 font-medium">{t.outbox.thDescription}</th>
            <th className="py-2.5 px-3 font-medium text-right">{t.outbox.thCreatedAt}</th>
            <th className="py-2.5 px-3 font-medium text-right">{t.outbox.thStatus}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-nyx-border/40">
          {endpoints.map(endpoint => (
            <tr key={endpoint.id} className="hover:bg-nyx-sidebar/30 transition">
              <td className="py-2.5 px-3 font-medium text-nyx-highlight">
                <div className="break-all">{endpoint.url}</div>
                <code className="text-[11px] text-nyx-muted block">{endpoint.id}</code>
              </td>
              <td className="py-2.5 px-3 text-nyx-text">
                <div className="flex flex-wrap gap-1">
                  {endpoint.events.map(eventType => (
                    <code
                      key={eventType}
                      className="px-1.5 py-0.5 rounded bg-nyx-sidebar border border-nyx-border text-[11px]"
                    >
                      {eventType}
                    </code>
                  ))}
                </div>
              </td>
              <td className="py-2.5 px-3 text-nyx-muted">{endpoint.description || '-'}</td>
              <td className="py-2.5 px-3 text-right text-nyx-muted tabular-nums whitespace-nowrap">
                {new Date(endpoint.createdAt).toLocaleString()}
              </td>
              <td className="py-2.5 px-3 text-right">
                <StatusBadge
                  status={endpoint.status === 'active' ? 'settled' : 'pending'}
                  label={t.outbox.endpointStatus[endpoint.status]}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DeliveriesTable({
  deliveries,
  endpoints,
}: {
  deliveries: WebhookDeliveryResponse[];
  endpoints: WebhookEndpointResponse[];
}): React.JSX.Element {
  const { t } = useI18n();
  const endpointUrl = (endpointId: string): string =>
    endpoints.find(endpoint => endpoint.id === endpointId)?.url ?? t.outbox.unknownEndpoint;

  return (
    <div className="rounded bg-nyx-card border border-nyx-border overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-nyx-border bg-nyx-sidebar/60 text-nyx-muted">
            <th className="py-2.5 px-3 font-medium">{t.outbox.thDelivery}</th>
            <th className="py-2.5 px-3 font-medium">{t.outbox.thEndpoint}</th>
            <th className="py-2.5 px-3 font-medium">{t.outbox.thOutboxEvent}</th>
            <th className="py-2.5 px-3 font-medium text-right">{t.outbox.thHttpStatus}</th>
            <th className="py-2.5 px-3 font-medium text-right">{t.outbox.thAttempts}</th>
            <th className="py-2.5 px-3 font-medium text-right">{t.outbox.thDuration}</th>
            <th className="py-2.5 px-3 font-medium text-right">{t.outbox.thCreatedAt}</th>
            <th className="py-2.5 px-3 font-medium text-right">{t.outbox.thStatus}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-nyx-border/40">
          {deliveries.map(delivery => (
            <tr key={delivery.id} className="hover:bg-nyx-sidebar/30 transition align-top">
              <td className="py-2.5 px-3">
                <code className="text-[11px] text-nyx-text">{delivery.id}</code>
                {delivery.status === 'failed' && delivery.responseBody && (
                  <div className="text-[11px] text-[#f87171] mt-1 break-all max-w-xs">
                    {delivery.responseBody}
                  </div>
                )}
              </td>
              <td className="py-2.5 px-3 text-nyx-muted break-all">
                {endpointUrl(delivery.endpointId)}
              </td>
              <td className="py-2.5 px-3">
                <code className="text-[11px] text-nyx-muted">{delivery.outboxEventId}</code>
              </td>
              <td className="py-2.5 px-3 text-right text-nyx-text tabular-nums">
                {delivery.statusCode ?? '-'}
              </td>
              <td className="py-2.5 px-3 text-right text-nyx-text tabular-nums">
                {delivery.attempts}
              </td>
              <td className="py-2.5 px-3 text-right text-nyx-muted tabular-nums whitespace-nowrap">
                {delivery.durationMs == null ? '-' : t.outbox.durationMs(delivery.durationMs)}
              </td>
              <td className="py-2.5 px-3 text-right text-nyx-muted tabular-nums whitespace-nowrap">
                {new Date(delivery.createdAt).toLocaleString()}
              </td>
              <td className="py-2.5 px-3 text-right">
                <StatusBadge
                  status={DELIVERY_BADGE[delivery.status]}
                  label={t.outbox.deliveryStatus[delivery.status]}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
