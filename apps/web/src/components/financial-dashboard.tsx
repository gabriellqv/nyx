'use client';

import React, { useState, useEffect, useId, useCallback, useRef } from 'react';
import type {
  AccountResponse,
  CustomerResponse,
  TransferResponse,
  LedgerReconciliationResponse,
  AuthResponse,
  UserProfile,
} from '@nyx/contracts';
import {
  LedgerIcon,
  TransferIcon,
  AuditIcon,
  OutboxIcon,
  RefreshIcon,
  PlusIcon,
  CheckIcon,
  AlertIcon,
  CloseIcon,
  CreditCardIcon,
  SettingsIcon,
  PixIcon,
  ReceiptIcon,
  HomeIcon,
} from './icons';
import { NyxLogo } from './nyx-logo';
import { LanguageSwitch } from './language-switch';
import { StatusBadge } from './status-badge';
import { Footer } from './footer';
import { CardsManager } from './cards-manager';
import { PixManager } from './pix-manager';
import { StatementManager } from './statement-manager';
import { useI18n } from '../lib/i18n';
import { API_URL, newIdempotencyKey, readApiError } from '../lib/api';
import { parseMajorAmountToMinorUnits, totalsByCurrency } from '../lib/money';

type TabView =
  'overview' | 'pix' | 'cards' | 'statement' | 'transfers' | 'reconciliation' | 'outbox';

interface WebhookSimEvent {
  id: string;
  topic: string;
  timestamp: string;
  payloadSummary: string;
  signature: string;
  status: 'dispatched' | 'pending';
}

export function FinancialDashboard(): React.JSX.Element {
  const { t, formatMoney } = useI18n();

  const [activeTab, setActiveTab] = useState<TabView>('overview');
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [authenticating, setAuthenticating] = useState(false);

  const [_customers, setCustomers] = useState<CustomerResponse[]>([]);
  const [accounts, setAccounts] = useState<AccountResponse[]>([]);
  const [transfers, setTransfers] = useState<TransferResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionNotice, setActionNotice] = useState<{
    type: 'ok' | 'error';
    message: string;
  } | null>(null);
  const [reconciliationResult, setReconciliationResult] =
    useState<LedgerReconciliationResponse | null>(null);

  // Form states
  const [sourceAccountId, setSourceAccountId] = useState('');
  const [destAccountId, setDestAccountId] = useState('');
  const [transferAmount, setTransferAmount] = useState('50.00');
  const [transferDescription, setTransferDescription] = useState('Operating liquidity rebalance');
  const [depositAmount, setDepositAmount] = useState('100.00');
  const [depositAccountId, setDepositAccountId] = useState('');
  const [auditAccountId, setAuditAccountId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Accessible element IDs
  const sourceSelectId = useId();
  const destSelectId = useId();
  const transferAmountId = useId();
  const transferDescId = useId();
  const depositSelectId = useId();
  const depositAmountId = useId();
  const auditSelectId = useId();

  // Outbox simulated events
  const [webhookEvents] = useState<WebhookSimEvent[]>([
    {
      id: 'evt-9042b1',
      topic: 'transfer.posted',
      timestamp: '2026-11-24T12:45:10Z',
      payloadSummary: '{"transferId":"tr-8821","amount":5000,"currency":"USD"}',
      signature: 'sha256=9b72cf91a382e7d801ba6f2e',
      status: 'dispatched',
    },
    {
      id: 'evt-9041a9',
      topic: 'account.credited',
      timestamp: '2026-11-24T12:40:02Z',
      payloadSummary: '{"accountId":"acc-aur-01","amount":100000,"currency":"USD"}',
      signature: 'sha256=17df8a01c441b802e9a74421',
      status: 'dispatched',
    },
  ]);

  // One idempotency key per user intent: retrying the same form reuses it, so a request that
  // timed out but succeeded on the server is not executed a second time.
  const [transferNonce, setTransferNonce] = useState(0);
  const [depositNonce, setDepositNonce] = useState(0);
  const transferIdempotencyKey = React.useMemo(
    () => newIdempotencyKey('tx'),
    [sourceAccountId, destAccountId, transferAmount, transferDescription, transferNonce],
  );
  const depositIdempotencyKey = React.useMemo(
    () => newIdempotencyKey('dep'),
    [depositAccountId, depositAmount, depositNonce],
  );

  // The access token lives only in memory. The refresh token is an httpOnly cookie that scripts
  // cannot read; it is exchanged for a new access token when the current one expires.
  const accessTokenRef = useRef<string | null>(null);
  const refreshInFlight = useRef<Promise<string | null> | null>(null);
  const [restoringSession, setRestoringSession] = useState(true);

  const applySession = useCallback((auth: AuthResponse): void => {
    accessTokenRef.current = auth.accessToken;
    setAccessToken(auth.accessToken);
    setCurrentUser(auth.user);
  }, []);

  const clearSessionState = useCallback((): void => {
    accessTokenRef.current = null;
    setAccessToken(null);
    setCurrentUser(null);
    setAccounts([]);
    setTransfers([]);
    setCustomers([]);
    setReconciliationResult(null);
    setActionNotice(null);
    setSourceAccountId('');
    setDestAccountId('');
    setDepositAccountId('');
    setAuditAccountId('');
    setActiveTab('overview');
    setIsSettingsModalOpen(false);
    setLoading(true);
  }, []);

  /**
   * Exchanges the refresh cookie for a new access token. Concurrent callers share one request,
   * because presenting the same refresh token twice is treated as token theft by the API.
   */
  const refreshSession = useCallback((): Promise<string | null> => {
    refreshInFlight.current ??= (async () => {
      try {
        const response = await fetch(`${API_URL}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
        });
        if (!response.ok) {
          return null;
        }
        const auth: AuthResponse = await response.json();
        applySession(auth);
        return auth.accessToken;
      } catch {
        return null;
      } finally {
        refreshInFlight.current = null;
      }
    })();
    return refreshInFlight.current;
  }, [applySession]);

  const apiFetch = useCallback(
    async (url: string, init?: RequestInit): Promise<Response> => {
      const fullUrl = url.startsWith('http')
        ? url
        : `${API_URL}${url.startsWith('/') ? '' : '/'}${url}`;
      const send = (token: string | null): Promise<Response> => {
        const headers = new Headers(init?.headers);
        if (token) {
          headers.set('Authorization', `Bearer ${token}`);
        }
        return fetch(fullUrl, { ...init, headers });
      };

      const response = await send(accessTokenRef.current);
      if (response.status !== 401) {
        return response;
      }
      const renewedToken = await refreshSession();
      if (!renewedToken) {
        clearSessionState();
        return response;
      }
      return send(renewedToken);
    },
    [refreshSession, clearSessionState],
  );

  const resetSession = (): void => {
    void fetch(`${API_URL}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(
      () => undefined,
    );
    clearSessionState();
  };

  useEffect(() => {
    void refreshSession().finally(() => setRestoringSession(false));
  }, [refreshSession]);

  const fetchData = async (): Promise<void> => {
    try {
      const [accRes, custRes, transRes] = await Promise.all([
        apiFetch(`${API_URL}/accounts?limit=100`).then(r => (r.ok ? r.json() : { items: [] })),
        currentUser?.role === 'user'
          ? Promise.resolve([])
          : apiFetch(`${API_URL}/customers`).then(r => (r.ok ? r.json() : [])),
        apiFetch(`${API_URL}/transfers?limit=100`).then(r => (r.ok ? r.json() : { items: [] })),
      ]);

      const accountItems: AccountResponse[] = Array.isArray(accRes?.items) ? accRes.items : [];
      const transferItems: TransferResponse[] = Array.isArray(transRes?.items)
        ? transRes.items
        : [];
      const customerItems: CustomerResponse[] = Array.isArray(custRes) ? custRes : [];

      setAccounts(accountItems);
      setTransfers(transferItems);
      setCustomers(customerItems);

      const [first, second] = accountItems;
      if (first) {
        setSourceAccountId(current => current || first.id);
        setDepositAccountId(current => current || first.id);
        setAuditAccountId(current => current || first.id);
      }
      if (second) {
        setDestAccountId(current => current || second.id);
      }
    } catch {
      setActionNotice({ type: 'error', message: t.auth.apiOfflineWarning });
    } finally {
      setLoading(false);
    }
  };

  // Load data when a user signs in, not on every access token renewal.
  const currentUserId = currentUser?.id;
  useEffect(() => {
    if (currentUserId) {
      void fetchData();
    }
  }, [currentUserId]);

  const handleLogin = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setAuthenticating(true);
    setLoginError(null);

    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      if (response.ok) {
        applySession((await response.json()) as AuthResponse);
        setLoginPassword('');
        return;
      }
      throw new Error(response.status === 429 ? t.auth.tooManyAttempts : t.auth.invalidCredentials);
    } catch (error) {
      const isConnectionError =
        error instanceof TypeError ||
        (error instanceof Error && error.message.toLowerCase().includes('fetch'));
      setLoginError(
        isConnectionError
          ? t.auth.apiOfflineWarning
          : error instanceof Error
            ? error.message
            : t.auth.invalidCredentials,
      );
    } finally {
      setAuthenticating(false);
    }
  };

  if (!accessToken && restoringSession) {
    return (
      <main
        className="min-h-dvh bg-nyx-background flex items-center justify-center"
        aria-busy="true"
      >
        <NyxLogo height={28} />
      </main>
    );
  }

  if (!accessToken) {
    return (
      <main className="min-h-dvh bg-nyx-background text-nyx-text flex flex-col justify-between p-4 sm:p-8">
        <div className="flex-1 flex items-center justify-center py-8">
          <section className="w-full max-w-sm rounded bg-nyx-card border border-nyx-border p-6 shadow-xl shadow-black/20">
            <div className="flex items-start justify-between gap-4 mb-6">
              <div>
                <NyxLogo height={24} />
                <h1 className="text-lg font-semibold mt-5">{t.auth.title}</h1>
                <p className="text-xs text-nyx-muted mt-1">{t.auth.subtitle}</p>
              </div>
              <LanguageSwitch />
            </div>

            <form onSubmit={handleLogin} className="flex flex-col gap-4">
              <div>
                <label htmlFor="login-email" className="block text-xs text-nyx-muted mb-1">
                  {t.auth.email}
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="username"
                  value={loginEmail}
                  onChange={event => setLoginEmail(event.target.value)}
                  className="w-full h-10 px-3 rounded bg-nyx-sidebar border border-nyx-border text-sm focus:outline-none focus:border-nyx-highlight"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs text-nyx-muted mb-1">
                  {t.auth.password}
                </label>
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={event => setLoginPassword(event.target.value)}
                  className="w-full h-10 px-3 rounded bg-nyx-sidebar border border-nyx-border text-sm focus:outline-none focus:border-nyx-highlight"
                />
              </div>

              {loginError && (
                <div className="p-2.5 rounded bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 leading-relaxed">
                  {loginError}
                </div>
              )}

              <button
                type="submit"
                disabled={authenticating}
                className="h-10 rounded bg-nyx-primary hover:bg-nyx-primary-hover text-white text-sm font-medium disabled:opacity-50 transition"
              >
                {authenticating ? t.auth.signingIn : t.auth.signIn}
              </button>
            </form>
          </section>
        </div>

        <Footer compact className="w-full max-w-5xl mx-auto" />
      </main>
    );
  }

  // Balances in different currencies are shown side by side, never summed together.
  const totalBalanceLabel =
    totalsByCurrency(accounts)
      .map(({ total, currency }) => formatMoney(total, currency))
      .join(' · ') || formatMoney('0', 'BRL');
  const isAdmin = currentUser?.role === 'admin';
  const transferStatusLabel = (status: TransferResponse['status']): string =>
    status === 'reversed'
      ? t.status.reversed
      : status === 'posted'
        ? t.status.settled
        : status === 'failed'
          ? t.status.failed
          : t.status.pending;

  const handleSeedInitialData = async (): Promise<void> => {
    setSubmitting(true);
    setActionNotice(null);
    try {
      // 1. Create Corporate Customer
      const custRes = await apiFetch(`${API_URL}/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Aura Treasury Corporation',
          email: `treasury-${Date.now()}@aura.finance`,
          documentNumber: `CORP-${Date.now().toString().slice(-6)}`,
        }),
      });

      if (!custRes.ok) throw new Error('Customer provisioning rejected');
      const customer: CustomerResponse = await custRes.json();

      // 2. Create Primary Treasury Operating Account ($1,000.00 USD)
      const acc1Res = await apiFetch(`${API_URL}/accounts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: customer.id,
          currency: 'USD',
          type: 'checking',
          initialDeposit: '100000',
        }),
      });
      if (!acc1Res.ok) throw new Error('Primary account provisioning rejected');
      const acc1: AccountResponse = await acc1Res.json();

      // 3. Create Liquidity Clearing Account ($500.00 USD)
      const acc2Res = await apiFetch(`${API_URL}/accounts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: customer.id,
          currency: 'USD',
          type: 'savings',
          initialDeposit: '50000',
        }),
      });
      if (!acc2Res.ok) throw new Error('Clearing account provisioning rejected');
      const acc2: AccountResponse = await acc2Res.json();

      // 4. Execute Demonstration Atomic Transfer ($150.00 USD)
      await apiFetch(`${API_URL}/transfers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceAccountId: acc1.id,
          destinationAccountId: acc2.id,
          amount: '15000',
          currency: 'USD',
          description: 'Automated treasury rebalance',
          idempotencyKey: `seed-transfer-${Date.now()}`,
        }),
      });

      await fetchData();
      setSourceAccountId(acc1.id);
      setDestAccountId(acc2.id);
      setActionNotice({
        type: 'ok',
        message: t.notices.seedSuccess,
      });
    } catch (err) {
      setActionNotice({
        type: 'error',
        message: t.notices.seedFailed((err as Error).message),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleExecuteTransfer = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!sourceAccountId || !destAccountId) return;
    if (sourceAccountId === destAccountId) {
      setActionNotice({
        type: 'error',
        message: t.transfers.sameAccountError,
      });
      return;
    }

    const currency = accounts.find(account => account.id === sourceAccountId)?.currency ?? 'BRL';
    const amountMinor = parseMajorAmountToMinorUnits(transferAmount, currency);
    if (!amountMinor) {
      setActionNotice({ type: 'error', message: t.notices.invalidAmount });
      return;
    }

    setSubmitting(true);
    setActionNotice(null);

    try {
      const res = await apiFetch(`${API_URL}/transfers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceAccountId,
          destinationAccountId: destAccountId,
          amount: amountMinor,
          currency,
          description: transferDescription,
          idempotencyKey: transferIdempotencyKey,
        }),
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, t.notices.genericFailure));
      }

      setTransferNonce(nonce => nonce + 1);
      await fetchData();
      const srcAcc = accounts.find(a => a.id === sourceAccountId);
      const dstAcc = accounts.find(a => a.id === destAccountId);
      setActionNotice({
        type: 'ok',
        message: t.notices.transferSuccess(
          srcAcc?.accountNumber ?? sourceAccountId.slice(0, 8),
          dstAcc?.accountNumber ?? destAccountId.slice(0, 8),
          formatMoney(amountMinor, currency),
        ),
      });
    } catch (err) {
      setActionNotice({
        type: 'error',
        message: t.notices.transferFailed((err as Error).message),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDepositFunds = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!depositAccountId) return;

    const currency = accounts.find(account => account.id === depositAccountId)?.currency ?? 'BRL';
    const amountMinor = parseMajorAmountToMinorUnits(depositAmount, currency);
    if (!amountMinor) {
      setActionNotice({ type: 'error', message: t.notices.invalidAmount });
      return;
    }

    setSubmitting(true);
    setActionNotice(null);

    try {
      const res = await apiFetch(`${API_URL}/accounts/${depositAccountId}/deposit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: amountMinor,
          idempotencyKey: depositIdempotencyKey,
          description: 'Institutional treasury deposit',
        }),
      });

      if (!res.ok) {
        throw new Error(await readApiError(res, t.notices.genericFailure));
      }

      setDepositNonce(nonce => nonce + 1);
      await fetchData();
      const targetAcc = accounts.find(a => a.id === depositAccountId);
      setActionNotice({
        type: 'ok',
        message: t.notices.depositSuccess(
          targetAcc?.accountNumber ?? depositAccountId.slice(0, 8),
          formatMoney(amountMinor, currency),
        ),
      });
    } catch (err) {
      setActionNotice({
        type: 'error',
        message: t.notices.depositFailed((err as Error).message),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReconcile = async (accountId: string): Promise<void> => {
    try {
      const res = await apiFetch(`${API_URL}/accounts/${accountId}/reconcile`);
      if (res.ok) {
        const data: LedgerReconciliationResponse = await res.json();
        setReconciliationResult(data);
        const targetAcc = accounts.find(a => a.id === accountId);
        const accNumber = targetAcc ? targetAcc.accountNumber : accountId.slice(0, 8);
        setActionNotice({
          type: data.isReconciled ? 'ok' : 'error',
          message: data.isReconciled
            ? t.notices.reconciliationSuccess(accNumber)
            : t.notices.reconciliationDiscrepancy(accNumber),
        });
      }
    } catch (err) {
      setActionNotice({
        type: 'error',
        message: t.notices.reconciliationError((err as Error).message),
      });
    }
  };

  const activeSourceAccount = accounts.find(a => a.id === sourceAccountId);
  const activeDestAccount = accounts.find(a => a.id === destAccountId);
  const targetReconciledAccount = reconciliationResult
    ? accounts.find(a => a.id === reconciliationResult.accountId)
    : null;
  const transferCurrency = activeSourceAccount?.currency ?? 'USD';
  const transferMinorUnits = parseMajorAmountToMinorUnits(transferAmount, transferCurrency) ?? '0';

  return (
    <div className="min-h-dvh bg-nyx-background text-nyx-text flex flex-col">
      {/* Unified Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-nyx-sidebar/95 backdrop-blur-md border-b border-nyx-border">
        {/* Primary Navbar Row */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          {/* Left: Brand Logo + Horizontal Nav Tabs */}
          <div className="flex items-center gap-4 lg:gap-8">
            {/* Brand Logo */}
            <div className="flex items-center shrink-0">
              <NyxLogo height={24} />
            </div>

            {/* Navigation Tabs (Underline indicator, zero background boxes) */}
            <nav className="hidden md:flex items-center gap-1 lg:gap-3 h-16">
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className={`h-full px-2.5 text-xs font-medium transition whitespace-nowrap flex items-center gap-2 shrink-0 border-b-2 active:scale-[0.98] ${
                  activeTab === 'overview'
                    ? 'border-nyx-highlight text-nyx-highlight font-semibold'
                    : 'border-transparent text-nyx-muted hover:text-nyx-text'
                }`}
              >
                <LedgerIcon size={15} className="shrink-0" />
                <span>{t.nav.overview}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('pix')}
                className={`h-full px-2.5 text-xs font-medium transition whitespace-nowrap flex items-center gap-2 shrink-0 border-b-2 active:scale-[0.98] ${
                  activeTab === 'pix'
                    ? 'border-nyx-highlight text-nyx-highlight font-semibold'
                    : 'border-transparent text-nyx-muted hover:text-nyx-text'
                }`}
              >
                <PixIcon size={15} className="shrink-0" />
                <span>{t.nav.pix}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('cards')}
                className={`h-full px-2.5 text-xs font-medium transition whitespace-nowrap flex items-center gap-2 shrink-0 border-b-2 active:scale-[0.98] ${
                  activeTab === 'cards'
                    ? 'border-nyx-highlight text-nyx-highlight font-semibold'
                    : 'border-transparent text-nyx-muted hover:text-nyx-text'
                }`}
              >
                <CreditCardIcon size={15} className="shrink-0" />
                <span>{t.nav.cards}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('statement')}
                className={`h-full px-2.5 text-xs font-medium transition whitespace-nowrap flex items-center gap-2 shrink-0 border-b-2 active:scale-[0.98] ${
                  activeTab === 'statement'
                    ? 'border-nyx-highlight text-nyx-highlight font-semibold'
                    : 'border-transparent text-nyx-muted hover:text-nyx-text'
                }`}
              >
                <ReceiptIcon size={15} className="shrink-0" />
                <span>{t.nav.statement}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('transfers')}
                className={`h-full px-2.5 text-xs font-medium transition whitespace-nowrap flex items-center gap-2 shrink-0 border-b-2 active:scale-[0.98] ${
                  activeTab === 'transfers'
                    ? 'border-nyx-highlight text-nyx-highlight font-semibold'
                    : 'border-transparent text-nyx-muted hover:text-nyx-text'
                }`}
              >
                <TransferIcon size={15} className="shrink-0" />
                <span>{t.nav.transfers}</span>
              </button>
            </nav>
          </div>

          {/* Right Action Bar */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsSettingsModalOpen(true)}
              className="p-1.5 rounded-lg bg-nyx-card border border-nyx-border text-nyx-muted hover:text-nyx-text transition active:scale-[0.98]"
              title={t.settings.title}
              aria-label={t.settings.title}
            >
              <SettingsIcon size={14} />
            </button>

            <button
              type="button"
              onClick={() => void fetchData()}
              disabled={loading}
              className="p-1.5 rounded-lg bg-nyx-card border border-nyx-border text-nyx-muted hover:text-nyx-text transition active:scale-[0.98]"
              title={t.header.refreshTitle}
            >
              <RefreshIcon size={14} className={loading ? 'animate-spin' : ''} />
            </button>

            {/* User Profile Pill & Sign Out */}
            <div className="flex items-center gap-2 pl-2 border-l border-nyx-border">
              <div
                className="w-7 h-7 rounded-full bg-nyx-card border border-nyx-border flex items-center justify-center font-mono text-xs font-bold text-nyx-highlight"
                title={currentUser?.email ?? 'User'}
              >
                {currentUser?.email ? currentUser.email.charAt(0).toUpperCase() : 'N'}
              </div>
              <button
                type="button"
                onClick={resetSession}
                className="hidden sm:inline-block px-2.5 py-1 rounded-lg text-xs border border-nyx-border text-nyx-muted hover:text-nyx-text active:scale-[0.98] transition"
              >
                {t.auth.signOut}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Workspace Canvas (Centered, generous max-width) */}
      <main className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 pb-36 md:pb-8 flex flex-col gap-6 flex-1">
        {/* Mobile Operator Identity & Status Bar */}
        <div className="md:hidden flex items-center justify-between p-3.5 rounded-2xl bg-nyx-card border border-nyx-border shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-nyx-sidebar border border-nyx-border flex items-center justify-center font-mono text-sm font-bold text-nyx-highlight">
              {currentUser?.email ? currentUser.email.charAt(0).toUpperCase() : 'N'}
            </div>
            <div>
              <div className="text-xs font-semibold text-nyx-text">
                {t.mobile.greeting(
                  currentUser?.email ? currentUser.email.split('@')[0] : t.settings.defaultOperator,
                )}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-nyx-muted font-mono mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>{t.settings.activeSession}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsSettingsModalOpen(true)}
              className="p-2 rounded-xl bg-nyx-sidebar border border-nyx-border text-nyx-muted hover:text-nyx-text active:scale-95 transition"
              title={t.settings.title}
              aria-label={t.settings.title}
            >
              <SettingsIcon size={15} />
            </button>
            <button
              type="button"
              onClick={resetSession}
              className="px-2.5 py-1.5 rounded-xl bg-nyx-sidebar border border-nyx-border text-[11px] text-nyx-muted hover:text-nyx-text active:scale-95 transition"
            >
              {t.auth.signOut}
            </button>
          </div>
        </div>

        {/* Page Heading & Context Ribbon */}
        <div className="hidden md:flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-nyx-border/60">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-nyx-text font-sans">
              {activeTab === 'overview' && t.header.overviewTitle}
              {activeTab === 'pix' && t.header.pixTitle}
              {activeTab === 'cards' && t.header.cardsTitle}
              {activeTab === 'statement' && t.header.statementTitle}
              {activeTab === 'transfers' && t.header.transfersTitle}
              {activeTab === 'reconciliation' && t.header.reconciliationTitle}
              {activeTab === 'outbox' && t.header.outboxTitle}
            </h1>
            <p className="text-xs text-nyx-muted mt-0.5">{t.header.subtitle}</p>
          </div>
        </div>

        {/* Global Feedback Banner */}
        {actionNotice && (
          <div
            className={`p-3 rounded border text-xs flex items-center justify-between gap-3 ${
              actionNotice.type === 'ok'
                ? 'bg-[#142328] border-[#224840] text-[#4ade80]'
                : 'bg-[#2d1622] border-[#5e223f] text-[#f87171]'
            }`}
          >
            <div className="flex items-center gap-2">
              {actionNotice.type === 'ok' ? <CheckIcon size={15} /> : <AlertIcon size={15} />}
              <span>{actionNotice.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="hover:opacity-75"
              aria-label="Dismiss notice"
            >
              <CloseIcon size={14} />
            </button>
          </div>
        )}

        {/* High-Level Financial Metrics Ribbon (Desktop) */}
        <section className="hidden md:grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-4 rounded bg-nyx-card border border-nyx-border">
            <div className="text-[13px] text-nyx-muted">{t.metrics.totalLiquidity}</div>
            <div className="text-xl sm:text-2xl font-semibold text-nyx-text mt-1 tabular-nums">
              {totalBalanceLabel}
            </div>
            <div className="text-xs text-[#4ade80] mt-1">{t.metrics.auditedInCents}</div>
          </div>

          <div className="p-4 rounded bg-nyx-card border border-nyx-border">
            <div className="text-[13px] text-nyx-muted">{t.metrics.activeAccounts}</div>
            <div className="text-xl sm:text-2xl font-semibold text-nyx-text mt-1 tabular-nums">
              {accounts.length}
            </div>
            <div className="text-xs text-nyx-muted mt-1">{t.metrics.operatingSettlement}</div>
          </div>

          <div className="p-4 rounded bg-nyx-card border border-nyx-border">
            <div className="text-[13px] text-nyx-muted">{t.metrics.settledTransfers}</div>
            <div className="text-xl sm:text-2xl font-semibold text-nyx-text mt-1 tabular-nums">
              {transfers.length}
            </div>
            <div className="text-xs text-[#4ade80] mt-1">{t.metrics.zeroVariance}</div>
          </div>

          <div className="p-4 rounded bg-nyx-card border border-nyx-border">
            <div className="text-[13px] text-nyx-muted">{t.metrics.ledgerEquilibrium}</div>
            <div className="text-xl sm:text-2xl font-semibold text-nyx-highlight mt-1 tabular-nums">
              {t.metrics.equilibriumValue}
            </div>
            <div className="text-xs text-nyx-muted mt-1">{t.metrics.mathematicalGuarantee}</div>
          </div>
        </section>

        {/* TAB 1: LEDGER & ACCOUNTS */}
        {activeTab === 'overview' && (
          <div className="flex flex-col gap-6">
            {/* Mobile Hero Balance & Quick Action Tiles (Inspired by native banking UI) */}
            <div className="md:hidden flex flex-col gap-4 p-5 rounded-2xl bg-gradient-to-b from-[#151527] to-[#100F1D] border border-nyx-border shadow-xl">
              <div>
                <span className="text-[11px] text-nyx-muted uppercase tracking-wider font-mono">
                  {t.metrics.totalLiquidity}
                </span>
                <div className="text-3xl font-bold text-nyx-text tracking-tight tabular-nums mt-1 font-mono">
                  {totalBalanceLabel}
                </div>
                <div className="mt-2 text-[11px] text-nyx-muted">{t.metrics.auditedInCents}</div>
              </div>

              {/* 4 Quick Action Tiles (Single Squircle Card Architecture) */}
              <div className="grid grid-cols-4 gap-2 pt-3 border-t border-nyx-border/60">
                <button
                  type="button"
                  onClick={() => setActiveTab('pix')}
                  className="rounded-2xl bg-[#16172a] hover:bg-[#1d1f36] border border-white/[0.04] py-3 px-1.5 flex flex-col items-center justify-center gap-2 transition-all duration-200 active:scale-95 group shadow-sm"
                >
                  <div className="text-[#32BCAD] group-hover:scale-110 transition-transform duration-200">
                    <PixIcon size={20} />
                  </div>
                  <span className="text-[11px] font-medium text-[#d4ceee] group-hover:text-white transition-colors truncate max-w-full tracking-tight">
                    {t.mobile.quickActions.pix}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!isAdmin) {
                      setActiveTab('transfers');
                      return;
                    }
                    const depositEl = document.getElementById(depositAmountId);
                    depositEl?.focus();
                    depositEl?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="rounded-2xl bg-[#16172a] hover:bg-[#1d1f36] border border-white/[0.04] py-3 px-1.5 flex flex-col items-center justify-center gap-2 transition-all duration-200 active:scale-95 group shadow-sm"
                >
                  <div className="text-[#a78bfa] group-hover:scale-110 transition-transform duration-200">
                    {isAdmin ? <PlusIcon size={20} /> : <TransferIcon size={20} />}
                  </div>
                  <span className="text-[11px] font-medium text-[#d4ceee] group-hover:text-white transition-colors truncate max-w-full tracking-tight">
                    {isAdmin ? t.mobile.quickActions.deposit : t.mobile.quickActions.transfer}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('cards')}
                  className="rounded-2xl bg-[#16172a] hover:bg-[#1d1f36] border border-white/[0.04] py-3 px-1.5 flex flex-col items-center justify-center gap-2 transition-all duration-200 active:scale-95 group shadow-sm"
                >
                  <div className="text-[#a78bfa] group-hover:scale-110 transition-transform duration-200">
                    <CreditCardIcon size={20} />
                  </div>
                  <span className="text-[11px] font-medium text-[#d4ceee] group-hover:text-white transition-colors truncate max-w-full tracking-tight">
                    {t.mobile.quickActions.cards}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('statement')}
                  className="rounded-2xl bg-[#16172a] hover:bg-[#1d1f36] border border-white/[0.04] py-3 px-1.5 flex flex-col items-center justify-center gap-2 transition-all duration-200 active:scale-95 group shadow-sm"
                >
                  <div className="text-[#a78bfa] group-hover:scale-110 transition-transform duration-200">
                    <ReceiptIcon size={20} />
                  </div>
                  <span className="text-[11px] font-medium text-[#d4ceee] group-hover:text-white transition-colors truncate max-w-full tracking-tight">
                    {t.mobile.quickActions.statement}
                  </span>
                </button>
              </div>
            </div>

            {/* Accounts Registry Grid */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-nyx-text">{t.accounts.registryTitle}</h2>
                <span className="text-xs text-nyx-muted tabular-nums">
                  {t.accounts.registryCount(accounts.length)}
                </span>
              </div>

              {loading && accounts.length === 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {[1, 2, 3].map(n => (
                    <div
                      key={n}
                      className="p-4 rounded-xl bg-nyx-card border border-nyx-border flex flex-col justify-between gap-4 animate-pulse"
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex flex-col gap-1.5">
                          <div className="h-3 w-20 bg-nyx-sidebar rounded" />
                          <div className="h-4 w-28 bg-nyx-sidebar rounded" />
                        </div>
                        <div className="h-5 w-16 bg-nyx-sidebar rounded-full" />
                      </div>
                      <div className="flex flex-col gap-1.5 pt-1">
                        <div className="h-3 w-24 bg-nyx-sidebar rounded" />
                        <div className="h-7 w-36 bg-nyx-sidebar rounded" />
                        <div className="h-3 w-28 bg-nyx-sidebar rounded" />
                      </div>
                      <div className="pt-3 border-t border-nyx-border/60 flex items-center justify-between">
                        <div className="h-3 w-20 bg-nyx-sidebar rounded" />
                        <div className="h-3 w-24 bg-nyx-sidebar rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : accounts.length === 0 ? (
                <div className="p-10 rounded-xl border border-dashed border-nyx-border bg-nyx-card/40 text-center flex flex-col items-center justify-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-nyx-sidebar border border-nyx-border flex items-center justify-center text-nyx-highlight">
                    <LedgerIcon size={22} />
                  </div>
                  <div className="flex flex-col gap-1 max-w-sm">
                    <span className="text-sm font-semibold text-nyx-text">
                      {t.accounts.emptyTitle}
                    </span>
                    <p className="text-xs text-nyx-muted leading-relaxed">{t.accounts.emptyText}</p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => void handleSeedInitialData()}
                      disabled={submitting}
                      className="px-4 py-2 rounded-lg text-xs font-medium bg-nyx-primary hover:bg-nyx-primary-hover text-white transition active:scale-[0.98] flex items-center gap-2"
                    >
                      <PlusIcon size={14} />
                      <span>{t.accounts.seedButton}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {accounts.map(account => (
                    <div
                      key={account.id}
                      className="p-4 rounded-xl bg-nyx-card border border-nyx-border flex flex-col justify-between gap-3 hover:border-nyx-highlight/30 transition"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="text-[13px] text-nyx-muted">
                            {t.accounts.accountNumber}
                          </div>
                          <div className="text-sm font-semibold text-nyx-text mt-0.5">
                            {account.accountNumber}
                          </div>
                        </div>
                        <StatusBadge
                          status={account.status === 'active' ? 'settled' : 'pending'}
                          label={account.status === 'active' ? t.status.active : t.status.pending}
                        />
                      </div>

                      <div className="pt-1">
                        <div className="text-[13px] text-nyx-muted">
                          {t.accounts.availableBalance}
                        </div>
                        <div className="text-2xl font-semibold text-nyx-text tabular-nums mt-0.5">
                          {formatMoney(account.balance, account.currency)}
                        </div>
                        <div className="text-xs text-nyx-muted mt-1">
                          {t.accounts.currencyType(account.currency, account.type)}
                        </div>
                      </div>

                      <div className="pt-3 border-t border-nyx-border/60 flex items-center justify-between text-xs">
                        <button
                          type="button"
                          onClick={() => void handleReconcile(account.id)}
                          className="text-nyx-highlight hover:underline font-medium text-[13px] active:scale-[0.98] transition"
                        >
                          {t.accounts.auditLedger}
                        </button>
                        <code className="text-nyx-muted text-[11px] font-mono">
                          {account.id.slice(0, 13)}...
                        </code>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {isAdmin && (
              <section className="p-5 rounded bg-nyx-card border border-nyx-border">
                <h2 className="text-sm font-semibold text-nyx-text mb-3">
                  {t.accounts.depositSectionTitle}
                </h2>
                <form
                  onSubmit={handleDepositFunds}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
                >
                  <div>
                    <label htmlFor={depositSelectId} className="block text-xs text-nyx-muted mb-1">
                      {t.accounts.targetAccountLabel}
                    </label>
                    <select
                      id={depositSelectId}
                      value={depositAccountId}
                      onChange={e => setDepositAccountId(e.target.value)}
                      className="w-full h-9 px-2.5 rounded bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text focus:outline-none focus:border-nyx-highlight"
                    >
                      {accounts.map(acc => (
                        <option key={acc.id} value={acc.id}>
                          {acc.accountNumber} ({formatMoney(acc.balance, acc.currency)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor={depositAmountId} className="block text-xs text-nyx-muted mb-1">
                      {t.accounts.depositAmountLabel}
                    </label>
                    <input
                      id={depositAmountId}
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={depositAmount}
                      onChange={e => setDepositAmount(e.target.value)}
                      className="w-full h-9 px-2.5 rounded bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text tabular-nums focus:outline-none focus:border-nyx-highlight"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || accounts.length === 0}
                    className="h-9 px-4 rounded bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-medium transition disabled:opacity-50"
                  >
                    {submitting ? t.accounts.depositing : t.accounts.depositButton}
                  </button>
                </form>
              </section>
            )}

            {/* Recent Double-Entry Transfers Stream */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-nyx-text">{t.transfers.recentTitle}</h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('statement')}
                  className="md:hidden text-xs text-nyx-highlight font-medium hover:underline"
                >
                  {t.mobile.viewAll}
                </button>
              </div>

              {/* Mobile Transaction Cards (Native Banking Style) */}
              <div className="md:hidden flex flex-col gap-2.5">
                {loading && transfers.length === 0 ? (
                  <div className="flex flex-col gap-2.5 animate-pulse">
                    {[1, 2, 3].map(n => (
                      <div
                        key={n}
                        className="h-16 rounded-2xl bg-nyx-card border border-nyx-border"
                      />
                    ))}
                  </div>
                ) : transfers.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-nyx-card border border-nyx-border text-center text-xs text-nyx-muted">
                    {t.transfers.emptyText}
                  </div>
                ) : (
                  transfers.slice(0, 5).map(tr => (
                    <div
                      key={tr.id}
                      className="p-3.5 rounded-2xl bg-nyx-card border border-nyx-border flex items-center justify-between gap-3 hover:border-nyx-highlight/30 transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-nyx-sidebar border border-nyx-border flex items-center justify-center shrink-0 text-nyx-highlight">
                          <TransferIcon size={16} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-nyx-text truncate">
                            {tr.description || t.statement.atomicTransferFallback}
                          </div>
                          <div className="text-[11px] text-nyx-muted mt-0.5 truncate font-mono">
                            {new Date(tr.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            • {t.statement.accountPrefix} {tr.sourceAccountId.slice(0, 6)}...
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-xs font-semibold text-nyx-text font-mono tabular-nums">
                          {formatMoney(tr.amount, tr.currency)}
                        </div>
                        <div className="mt-0.5">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                              tr.status === 'posted'
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                : 'bg-amber-500/10 text-amber-300 border-amber-500/20'
                            }`}
                          >
                            {transferStatusLabel(tr.status)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block rounded-xl bg-nyx-card border border-nyx-border overflow-x-auto">
                {loading && transfers.length === 0 ? (
                  <div className="p-4 flex flex-col gap-3 animate-pulse">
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
                          <th className="py-2.5 px-3 font-medium text-right">
                            {t.transfers.thAmount}
                          </th>
                          <th className="py-2.5 px-3 font-medium text-center">
                            {t.transfers.thFee}
                          </th>
                          <th className="py-2.5 px-3 font-medium text-right">
                            {t.transfers.thStatus}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-nyx-border/40">
                        {transfers.slice(0, 5).map(tr => (
                          <tr key={tr.id} className="hover:bg-nyx-sidebar/30 transition">
                            <td className="py-2.5 px-3 font-medium text-nyx-text">
                              <div>{tr.description || 'Atomic Transfer'}</div>
                              <code className="text-[11px] text-nyx-muted block">
                                {tr.id.slice(0, 16)}...
                              </code>
                            </td>
                            <td className="py-2.5 px-3 text-nyx-muted">
                              <span className="text-[#f87171] mr-1">-</span>
                              <span>{tr.sourceAccountId.slice(0, 12)}...</span>
                            </td>
                            <td className="py-2.5 px-3 text-nyx-muted">
                              <span className="text-[#4ade80] mr-1">+</span>
                              <span>{tr.destinationAccountId.slice(0, 12)}...</span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold text-nyx-text tabular-nums">
                              {formatMoney(tr.amount, tr.currency)}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className="px-1.5 py-0.5 rounded text-[11px] bg-[#142328] text-[#4ade80] border border-[#224840]">
                                {t.transfers.feeFree}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <StatusBadge
                                status={tr.status === 'posted' ? 'settled' : 'pending'}
                                label={transferStatusLabel(tr.status)}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {transfers.length > 5 && (
                      <div className="p-2.5 bg-nyx-sidebar/40 border-t border-nyx-border/40 text-center">
                        <button
                          type="button"
                          onClick={() => setActiveTab('statement')}
                          className="text-xs text-nyx-highlight hover:underline font-medium"
                        >
                          {t.mobile.viewAll}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          </div>
        )}

        {/* TAB: PIX HUB */}
        {activeTab === 'pix' && (
          <PixManager
            accounts={accounts}
            onTransferSuccess={() => void fetchData()}
            apiFetch={apiFetch}
            {...(currentUser?.name ? { holderName: currentUser.name } : {})}
          />
        )}

        {/* TAB: CORPORATE CARDS */}
        {activeTab === 'cards' && (
          <CardsManager accounts={accounts} apiFetch={apiFetch} isAdmin={isAdmin} />
        )}

        {/* TAB: STATEMENT & RECEIPTS */}
        {activeTab === 'statement' && (
          <StatementManager accounts={accounts} transfers={transfers} />
        )}

        {/* TAB 2: ATOMIC TRANSFERS */}
        {activeTab === 'transfers' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Transfer Terminal Input */}
            <div className="p-5 rounded bg-nyx-card border border-nyx-border flex flex-col gap-4">
              <div>
                <h2 className="text-base font-semibold text-nyx-text">
                  {t.transfers.terminalTitle}
                </h2>
                <p className="text-xs text-nyx-muted mt-0.5">{t.transfers.terminalSubtitle}</p>
              </div>

              <form onSubmit={handleExecuteTransfer} className="flex flex-col gap-4">
                <div>
                  <label htmlFor={sourceSelectId} className="block text-xs text-nyx-muted mb-1">
                    {t.transfers.originLabel}
                  </label>
                  <select
                    id={sourceSelectId}
                    value={sourceAccountId}
                    onChange={e => setSourceAccountId(e.target.value)}
                    className="w-full h-9 px-2.5 rounded bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text focus:outline-none focus:border-nyx-highlight"
                  >
                    {accounts.map(acc => (
                      <option key={acc.id} value={acc.id}>
                        {acc.accountNumber} ({formatMoney(acc.balance, acc.currency)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor={destSelectId} className="block text-xs text-nyx-muted mb-1">
                    {t.transfers.destinationLabel}
                  </label>
                  <select
                    id={destSelectId}
                    value={destAccountId}
                    onChange={e => setDestAccountId(e.target.value)}
                    className="w-full h-9 px-2.5 rounded bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text focus:outline-none focus:border-nyx-highlight"
                  >
                    {accounts.map(acc => (
                      <option key={acc.id} value={acc.id}>
                        {acc.accountNumber} ({formatMoney(acc.balance, acc.currency)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor={transferAmountId} className="block text-xs text-nyx-muted mb-1">
                    {t.transfers.amountLabel}
                  </label>
                  <input
                    id={transferAmountId}
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={transferAmount}
                    onChange={e => setTransferAmount(e.target.value)}
                    className="w-full h-9 px-2.5 rounded bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text tabular-nums focus:outline-none focus:border-nyx-highlight"
                  />
                  {/* Preset Buttons */}
                  <div className="flex gap-2 mt-2">
                    {['10.00', '50.00', '100.00', '250.00'].map(preset => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTransferAmount(preset)}
                        className="px-2 py-1 rounded bg-nyx-sidebar border border-nyx-border text-[11px] text-nyx-muted hover:text-nyx-text transition"
                      >
                        {formatMoney(
                          parseMajorAmountToMinorUnits(preset, transferCurrency) ?? '0',
                          transferCurrency,
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor={transferDescId} className="block text-xs text-nyx-muted mb-1">
                    {t.transfers.descriptionLabel}
                  </label>
                  <input
                    id={transferDescId}
                    type="text"
                    value={transferDescription}
                    onChange={e => setTransferDescription(e.target.value)}
                    className="w-full h-9 px-2.5 rounded bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text focus:outline-none focus:border-nyx-highlight"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting || accounts.length < 2}
                  className="w-full h-10 rounded bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-semibold transition disabled:opacity-50 mt-2"
                >
                  {submitting ? t.transfers.executing : t.transfers.executeButton}
                </button>
              </form>
            </div>

            {/* Live Double-Entry Ledger Preview */}
            <div className="p-5 rounded bg-nyx-card border border-nyx-border flex flex-col gap-4">
              <div>
                <h2 className="text-base font-semibold text-nyx-text">
                  {t.transfers.previewTitle}
                </h2>
                <p className="text-xs text-nyx-muted mt-0.5">{t.transfers.terminalSubtitle}</p>
              </div>

              <div className="flex flex-col gap-3">
                {/* Leg 1: Debit */}
                <div className="p-3.5 rounded bg-nyx-sidebar border border-nyx-border flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-[#f87171]">
                      {t.transfers.debitTitle}
                    </div>
                    <div className="text-xs text-nyx-text mt-0.5">
                      {activeSourceAccount
                        ? activeSourceAccount.accountNumber
                        : t.transfers.originLabel}
                    </div>
                    <div className="text-[11px] text-nyx-muted">{t.transfers.debitLeg}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-semibold text-[#f87171] tabular-nums">
                      - {formatMoney(transferMinorUnits, transferCurrency)}
                    </div>
                    <div className="text-[11px] text-nyx-muted">
                      {t.transfers.postedImmediately}
                    </div>
                  </div>
                </div>

                {/* Leg 2: Credit */}
                <div className="p-3.5 rounded bg-nyx-sidebar border border-nyx-border flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-[#4ade80]">
                      {t.transfers.creditTitle}
                    </div>
                    <div className="text-xs text-nyx-text mt-0.5">
                      {activeDestAccount
                        ? activeDestAccount.accountNumber
                        : t.transfers.destinationLabel}
                    </div>
                    <div className="text-[11px] text-nyx-muted">{t.transfers.creditLeg}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-semibold text-[#4ade80] tabular-nums">
                      + {formatMoney(transferMinorUnits, transferCurrency)}
                    </div>
                    <div className="text-[11px] text-nyx-muted">
                      {t.transfers.postedImmediately}
                    </div>
                  </div>
                </div>

                {/* Transfer Fee Slip */}
                <div className="p-3 rounded bg-nyx-background border border-nyx-border flex items-center justify-between text-xs">
                  <span className="text-nyx-muted">{t.transfers.feeLabel}</span>
                  <span className="text-[#4ade80] font-semibold tabular-nums">
                    {t.transfers.feeFree}
                  </span>
                </div>

                <div className="text-xs text-nyx-muted leading-relaxed">
                  {t.transfers.atomicInvariantNotice}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: RECONCILIATION */}
        {activeTab === 'reconciliation' && (
          <div className="flex flex-col gap-6">
            <div className="p-5 rounded bg-nyx-card border border-nyx-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-nyx-text">{t.reconciliation.title}</h2>
                <p className="text-xs text-nyx-muted mt-0.5">{t.reconciliation.subtitle}</p>
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto">
                <label htmlFor={auditSelectId} className="sr-only">
                  {t.reconciliation.selectLabel}
                </label>
                <select
                  id={auditSelectId}
                  value={auditAccountId || (accounts[0]?.id ?? '')}
                  onChange={e => setAuditAccountId(e.target.value)}
                  className="h-9 px-3 rounded bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text focus:outline-none focus:border-nyx-highlight"
                >
                  {accounts.map(acc => (
                    <option key={acc.id} value={acc.id}>
                      {acc.accountNumber} ({formatMoney(acc.balance, acc.currency)})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const targetId = auditAccountId || accounts[0]?.id;
                    if (targetId) void handleReconcile(targetId);
                  }}
                  className="h-9 px-4 rounded bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-medium transition shrink-0"
                >
                  {t.reconciliation.runAuditButton}
                </button>
              </div>
            </div>

            {/* Reconciliation Proof Card */}
            {reconciliationResult ? (
              <div className="p-5 rounded bg-nyx-card border border-nyx-border flex flex-col gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      status={reconciliationResult.isReconciled ? 'balanced' : 'discrepant'}
                      label={
                        reconciliationResult.isReconciled
                          ? t.reconciliation.auditPassed
                          : t.reconciliation.discrepancyFound
                      }
                    />
                    <span className="text-xs text-nyx-muted">
                      {t.reconciliation.accountPrefix}{' '}
                      {targetReconciledAccount?.accountNumber ??
                        reconciliationResult.accountId.slice(0, 8)}
                    </span>
                  </div>
                  <span className="text-xs text-nyx-muted tabular-nums">
                    {reconciliationResult.isReconciled
                      ? t.reconciliation.zeroVarianceStatus
                      : t.reconciliation.discrepancyStatus}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                  <div className="p-4 rounded bg-nyx-sidebar border border-nyx-border">
                    <div className="text-nyx-muted">{t.reconciliation.tableBalance}</div>
                    <div className="text-lg font-semibold text-nyx-text mt-1 tabular-nums">
                      {formatMoney(
                        reconciliationResult.accountBalance,
                        targetReconciledAccount?.currency,
                      )}
                    </div>
                  </div>

                  <div className="p-4 rounded bg-nyx-sidebar border border-nyx-border">
                    <div className="text-nyx-muted">{t.reconciliation.derivedBalance}</div>
                    <div className="text-lg font-semibold text-nyx-text mt-1 tabular-nums">
                      {formatMoney(
                        reconciliationResult.ledgerDerivedBalance,
                        targetReconciledAccount?.currency,
                      )}
                    </div>
                  </div>

                  <div className="p-4 rounded bg-nyx-sidebar border border-nyx-border">
                    <div className="text-nyx-muted">{t.reconciliation.postedLegs}</div>
                    <div className="text-xs font-medium text-nyx-text mt-1.5 tabular-nums flex flex-col gap-0.5">
                      <span>
                        Dr:{' '}
                        {formatMoney(
                          reconciliationResult.totalDebits,
                          targetReconciledAccount?.currency,
                        )}
                      </span>
                      <span>
                        Cr:{' '}
                        {formatMoney(
                          reconciliationResult.totalCredits,
                          targetReconciledAccount?.currency,
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="p-4 rounded bg-nyx-sidebar border border-nyx-border">
                    <div className="text-nyx-muted">{t.reconciliation.discrepancy}</div>
                    <div
                      className={`text-lg font-semibold mt-1 tabular-nums ${
                        reconciliationResult.discrepancy === '0'
                          ? 'text-[#4ade80]'
                          : 'text-[#f87171]'
                      }`}
                    >
                      {formatMoney(
                        reconciliationResult.discrepancy,
                        targetReconciledAccount?.currency,
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 rounded border border-dashed border-nyx-border bg-nyx-card/30 text-center text-xs text-nyx-muted">
                {t.reconciliation.emptyPrompt}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: OUTBOX & WEBHOOKS */}
        {activeTab === 'outbox' && (
          <div className="flex flex-col gap-6">
            <div className="p-5 rounded bg-nyx-card border border-nyx-border">
              <h2 className="text-base font-semibold text-nyx-text">{t.outbox.title}</h2>
              <p className="text-xs text-nyx-muted mt-1 leading-relaxed">{t.outbox.subtitle}</p>
            </div>

            <div className="rounded bg-nyx-card border border-nyx-border overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-nyx-border bg-nyx-sidebar/60 text-nyx-muted">
                    <th className="py-2.5 px-3 font-medium">{t.outbox.thTopic}</th>
                    <th className="py-2.5 px-3 font-medium">{t.outbox.thPayload}</th>
                    <th className="py-2.5 px-3 font-medium">{t.outbox.thSignature}</th>
                    <th className="py-2.5 px-3 font-medium text-right">{t.outbox.thTimestamp}</th>
                    <th className="py-2.5 px-3 font-medium text-right">{t.outbox.thStatus}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nyx-border/40">
                  {webhookEvents.map(evt => (
                    <tr key={evt.id} className="hover:bg-nyx-sidebar/30 transition">
                      <td className="py-2.5 px-3 font-medium text-nyx-highlight">
                        <div>{evt.topic}</div>
                        <code className="text-[11px] text-nyx-muted block">{evt.id}</code>
                      </td>
                      <td className="py-2.5 px-3 text-nyx-text text-[11px]">
                        <code>{evt.payloadSummary}</code>
                      </td>
                      <td className="py-2.5 px-3 text-nyx-muted text-[11px]">
                        <code>{evt.signature}</code>
                      </td>
                      <td className="py-2.5 px-3 text-right text-nyx-muted tabular-nums">
                        {new Date(evt.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <StatusBadge status="settled" label={t.outbox.statusDispatched} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Institutional Financial Infrastructure Footer */}
        <Footer className="mt-12" />

        {/* Settings Modal */}
        {isSettingsModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
            onClick={() => setIsSettingsModalOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-xl bg-nyx-card border border-nyx-border shadow-2xl p-6 flex flex-col gap-5 text-nyx-text"
              onClick={e => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-base font-semibold text-nyx-text flex items-center gap-2">
                    <SettingsIcon size={16} className="text-nyx-highlight" />
                    <span>{t.settings.title}</span>
                  </h3>
                  <p className="text-xs text-nyx-muted mt-1 leading-relaxed">
                    {t.settings.subtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSettingsModalOpen(false)}
                  className="p-1 rounded text-nyx-muted hover:text-nyx-text hover:bg-nyx-sidebar transition"
                  aria-label={t.settings.close}
                >
                  <CloseIcon size={16} />
                </button>
              </div>

              {/* Language Section */}
              <div className="p-4 rounded-lg bg-nyx-sidebar/60 border border-nyx-border/80 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-nyx-text">
                    {t.settings.languageSectionTitle}
                  </div>
                  <div className="text-[11px] text-nyx-muted mt-0.5">
                    {t.settings.languageSectionDescription}
                  </div>
                </div>
                <LanguageSwitch />
              </div>

              {/* Authenticated Operator Section */}
              <div className="p-4 rounded-lg bg-nyx-sidebar/60 border border-nyx-border/80 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-nyx-text">
                    {t.settings.operatorSectionTitle}
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    {t.settings.activeSession}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs pt-1 border-t border-nyx-border/40 font-mono">
                  <span className="text-nyx-muted">{t.settings.operatorEmailLabel}</span>
                  <span className="text-nyx-text font-medium">{currentUser?.email ?? '-'}</span>
                </div>
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-nyx-muted">{t.settings.operatorRoleLabel}</span>
                  <span className="text-nyx-highlight font-medium">{currentUser?.role ?? '-'}</span>
                </div>
              </div>

              {/* Administrative Control Section */}
              {isAdmin && (
                <div className="p-4 rounded-lg bg-nyx-sidebar/60 border border-nyx-border/80 flex flex-col gap-3">
                  <span className="text-xs font-semibold text-nyx-text">
                    {t.settings.adminSectionTitle}
                  </span>

                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSeedInitialData()}
                      disabled={submitting}
                      className="w-full px-3 py-2 rounded-lg text-xs font-medium bg-nyx-primary hover:bg-nyx-primary-hover text-white transition flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <PlusIcon size={14} />
                      <span>{submitting ? t.header.seeding : t.settings.adminSeedButton}</span>
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('reconciliation');
                          setIsSettingsModalOpen(false);
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-xs border border-nyx-border bg-nyx-card hover:bg-nyx-border text-nyx-text transition flex items-center justify-center gap-1.5"
                      >
                        <AuditIcon size={14} className="text-nyx-highlight" />
                        <span className="truncate">{t.settings.adminReconciliationButton}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('outbox');
                          setIsSettingsModalOpen(false);
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-xs border border-nyx-border bg-nyx-card hover:bg-nyx-border text-nyx-text transition flex items-center justify-center gap-1.5"
                      >
                        <OutboxIcon size={14} className="text-nyx-highlight" />
                        <span className="truncate">{t.settings.adminOutboxButton}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Footer */}
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setIsSettingsModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-medium bg-nyx-sidebar hover:bg-nyx-border text-nyx-text border border-nyx-border transition active:scale-[0.98]"
                >
                  {t.settings.close}
                </button>
              </div>
            </div>
          </div>
        )}
        {/* Mobile Full-Width Edge-to-Edge Bottom Navigation Bar */}
        <nav
          aria-label="Mobile Navigation Bar"
          className="md:hidden fixed bottom-0 inset-x-0 w-full z-40 bg-[#0d0e1b]/95 backdrop-blur-2xl border-t border-white/[0.08] rounded-t-3xl shadow-[0_-12px_40px_rgba(0,0,0,0.7)] pt-2 pb-5 px-3 flex flex-col items-center"
        >
          <div className="grid grid-cols-5 items-end max-w-lg w-full">
            {/* 1. Início */}
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`group flex flex-col items-center justify-center py-1 rounded-2xl transition-all duration-200 active:scale-90 ${
                activeTab === 'overview' ? 'text-[#9c84e8]' : 'text-[#6c6e88] hover:text-[#a0a2be]'
              }`}
            >
              <div
                className={`p-1.5 rounded-xl transition-all duration-200 ${
                  activeTab === 'overview'
                    ? 'bg-[#7963B5]/20 text-[#a994f5]'
                    : 'group-hover:bg-white/[0.04]'
                }`}
              >
                <HomeIcon
                  size={19}
                  className={
                    activeTab === 'overview' ? 'drop-shadow-[0_0_8px_rgba(156,132,232,0.6)]' : ''
                  }
                />
              </div>
              <span
                className={`text-[10px] tracking-tight mt-0.5 truncate max-w-full font-medium ${
                  activeTab === 'overview' ? 'text-white font-semibold' : 'text-[#7d7f99]'
                }`}
              >
                {t.mobile.nav.overview}
              </span>
              {activeTab === 'overview' ? (
                <span className="w-1.5 h-1.5 rounded-full bg-[#9c84e8] shadow-[0_0_6px_#9c84e8] mt-0.5" />
              ) : (
                <span className="w-1.5 h-1.5 mt-0.5 opacity-0" />
              )}
            </button>

            {/* 2. PIX */}
            <button
              type="button"
              onClick={() => setActiveTab('pix')}
              className={`group flex flex-col items-center justify-center py-1 rounded-2xl transition-all duration-200 active:scale-90 ${
                activeTab === 'pix' ? 'text-[#32BCAD]' : 'text-[#6c6e88] hover:text-[#a0a2be]'
              }`}
            >
              <div
                className={`p-1.5 rounded-xl transition-all duration-200 ${
                  activeTab === 'pix'
                    ? 'bg-[#32BCAD]/20 text-[#32BCAD]'
                    : 'group-hover:bg-white/[0.04]'
                }`}
              >
                <PixIcon
                  size={19}
                  className={
                    activeTab === 'pix' ? 'drop-shadow-[0_0_8px_rgba(50,188,173,0.6)]' : ''
                  }
                />
              </div>
              <span
                className={`text-[10px] tracking-tight mt-0.5 truncate max-w-full font-medium ${
                  activeTab === 'pix' ? 'text-white font-semibold' : 'text-[#7d7f99]'
                }`}
              >
                {t.mobile.nav.pix}
              </span>
              {activeTab === 'pix' ? (
                <span className="w-1.5 h-1.5 rounded-full bg-[#32BCAD] shadow-[0_0_6px_#32BCAD] mt-0.5" />
              ) : (
                <span className="w-1.5 h-1.5 mt-0.5 opacity-0" />
              )}
            </button>

            {/* 3. Central Elevated Floating Action Button: Transferir */}
            <div className="flex flex-col items-center justify-center relative -mt-7">
              <button
                type="button"
                onClick={() => setActiveTab('transfers')}
                className="w-14 h-14 rounded-full p-[2.5px] bg-gradient-to-b from-[#a78bfa] via-[#7963B5] to-[#483582] shadow-[0_8px_24px_rgba(121,99,181,0.55),0_0_12px_rgba(121,99,181,0.35)] ring-4 ring-[#0d0e1b] active:scale-90 transition-all duration-200 flex items-center justify-center group"
                title={t.mobile.nav.transfer}
                aria-label={t.mobile.nav.transfer}
              >
                <div className="w-full h-full rounded-full bg-gradient-to-br from-[#8a72e8] via-[#7158c9] to-[#5a42b0] flex items-center justify-center text-white group-hover:brightness-110 transition shadow-inner">
                  <TransferIcon
                    size={20}
                    className="transition-transform group-hover:rotate-180 duration-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]"
                  />
                </div>
              </button>
              <span
                className={`text-[10px] tracking-tight mt-1 font-medium truncate ${
                  activeTab === 'transfers' ? 'text-[#9c84e8] font-semibold' : 'text-[#7d7f99]'
                }`}
              >
                {t.mobile.nav.transfer}
              </span>
              {activeTab === 'transfers' ? (
                <span className="w-1.5 h-1.5 rounded-full bg-[#9c84e8] shadow-[0_0_6px_#9c84e8] mt-0.5" />
              ) : (
                <span className="w-1.5 h-1.5 mt-0.5 opacity-0" />
              )}
            </div>

            {/* 4. Cartões */}
            <button
              type="button"
              onClick={() => setActiveTab('cards')}
              className={`group flex flex-col items-center justify-center py-1 rounded-2xl transition-all duration-200 active:scale-90 ${
                activeTab === 'cards' ? 'text-[#9c84e8]' : 'text-[#6c6e88] hover:text-[#a0a2be]'
              }`}
            >
              <div
                className={`p-1.5 rounded-xl transition-all duration-200 ${
                  activeTab === 'cards'
                    ? 'bg-[#7963B5]/20 text-[#a994f5]'
                    : 'group-hover:bg-white/[0.04]'
                }`}
              >
                <CreditCardIcon
                  size={19}
                  className={
                    activeTab === 'cards' ? 'drop-shadow-[0_0_8px_rgba(156,132,232,0.6)]' : ''
                  }
                />
              </div>
              <span
                className={`text-[10px] tracking-tight mt-0.5 truncate max-w-full font-medium ${
                  activeTab === 'cards' ? 'text-white font-semibold' : 'text-[#7d7f99]'
                }`}
              >
                {t.mobile.nav.cards}
              </span>
              {activeTab === 'cards' ? (
                <span className="w-1.5 h-1.5 rounded-full bg-[#9c84e8] shadow-[0_0_6px_#9c84e8] mt-0.5" />
              ) : (
                <span className="w-1.5 h-1.5 mt-0.5 opacity-0" />
              )}
            </button>

            {/* 5. Extrato */}
            <button
              type="button"
              onClick={() => setActiveTab('statement')}
              className={`group flex flex-col items-center justify-center py-1 rounded-2xl transition-all duration-200 active:scale-90 ${
                activeTab === 'statement' ? 'text-[#38bdf8]' : 'text-[#6c6e88] hover:text-[#a0a2be]'
              }`}
            >
              <div
                className={`p-1.5 rounded-xl transition-all duration-200 ${
                  activeTab === 'statement'
                    ? 'bg-sky-500/20 text-[#38bdf8]'
                    : 'group-hover:bg-white/[0.04]'
                }`}
              >
                <ReceiptIcon
                  size={19}
                  className={
                    activeTab === 'statement' ? 'drop-shadow-[0_0_8px_rgba(56,189,248,0.6)]' : ''
                  }
                />
              </div>
              <span
                className={`text-[10px] tracking-tight mt-0.5 truncate max-w-full font-medium ${
                  activeTab === 'statement' ? 'text-white font-semibold' : 'text-[#7d7f99]'
                }`}
              >
                {t.mobile.nav.statement}
              </span>
              {activeTab === 'statement' ? (
                <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8] shadow-[0_0_6px_#38bdf8] mt-0.5" />
              ) : (
                <span className="w-1.5 h-1.5 mt-0.5 opacity-0" />
              )}
            </button>
          </div>

          {/* System Safe Area Home Indicator */}
          <div className="w-32 h-1 bg-white/20 rounded-full mx-auto mt-2.5" aria-hidden="true" />
        </nav>
      </main>
    </div>
  );
}
