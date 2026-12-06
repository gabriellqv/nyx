'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { AccountResponse } from '@nyx/contracts';
import { useI18n, type TranslationDictionary } from '../lib/i18n';
import { usePrivacy } from '../lib/privacy';
import { CheckIcon, ChevronDownIcon } from './icons';

interface AccountSelectProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (accountId: string) => void;
  accounts: AccountResponse[];
  disabled?: boolean;
  className?: string;
  size?: 'sm' | 'md';
  placeholder?: string;
  'aria-label'?: string;
}

function getCategoryInfo(
  type: AccountResponse['type'],
  t: TranslationDictionary,
): { label: string; color: string } {
  if (type === 'checking') {
    return {
      label: t.accounts.categoryChecking,
      color: 'text-indigo-400',
    };
  }
  if (type === 'savings') {
    return {
      label: t.accounts.categorySavings,
      color: 'text-cyan-400',
    };
  }
  return {
    label: t.accounts.categorySettlement,
    color: 'text-purple-400',
  };
}

export function AccountSelect({
  id,
  name,
  value,
  onChange,
  accounts,
  disabled = false,
  className = '',
  size = 'md',
  placeholder,
  'aria-label': ariaLabel,
}: AccountSelectProps): React.JSX.Element {
  const { t, formatMoney } = useI18n();
  const { hideSensitiveData } = usePrivacy();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedAccount = accounts.find(account => account.id === value) ?? accounts[0];

  // Close dropdown on click outside
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent): void => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleSelect = (accountId: string): void => {
    onChange(accountId);
    setIsOpen(false);
  };

  const heightClass = size === 'sm' ? 'h-9 px-3 text-xs' : 'h-11 px-3.5 text-xs';
  const selectedCategory = selectedAccount ? getCategoryInfo(selectedAccount.type, t) : null;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* Hidden native select keeps Playwright and screen readers 100% compatible */}
      <select
        id={id}
        name={name}
        value={value}
        onChange={event => onChange(event.target.value)}
        disabled={disabled}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      >
        {accounts.map(account => (
          <option key={account.id} value={account.id}>
            {account.accountNumber} ({formatMoney(account.balance, account.currency)})
          </option>
        ))}
      </select>

      {/* Styled Interactive Trigger */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen(prev => !prev)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel}
        className={`w-full border transition-colors duration-150 flex items-center justify-between gap-2.5 text-left font-sans select-none ${heightClass} ${
          isOpen
            ? 'rounded-t-xl rounded-b-none bg-[#15162c] border-nyx-highlight/45 border-b-white/[0.07] text-white'
            : 'rounded-xl bg-[#131426] border-white/[0.08] hover:border-white/[0.18] text-nyx-text'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
      >
        {selectedAccount ? (
          <div className="flex items-center gap-2 min-w-0 flex-1 truncate">
            {selectedCategory && (
              <span className={`text-xs font-medium shrink-0 ${selectedCategory.color}`}>
                {selectedCategory.label}
              </span>
            )}
            <span className="text-nyx-muted/50 text-[10px] select-none">•</span>
            <span className="font-mono text-white/90 text-xs truncate">
              {hideSensitiveData
                ? `••••${selectedAccount.accountNumber.slice(-4)}`
                : selectedAccount.accountNumber}
            </span>
            <span className="text-white text-xs font-sans tabular-nums ml-auto shrink-0 font-semibold">
              {hideSensitiveData
                ? '••••••'
                : formatMoney(selectedAccount.balance, selectedAccount.currency)}
            </span>
          </div>
        ) : (
          <span className="text-nyx-muted truncate">
            {placeholder ?? t.accounts.targetAccountLabel}
          </span>
        )}

        <span className="w-4 flex items-center justify-center shrink-0">
          <ChevronDownIcon
            size={14}
            className={`text-nyx-muted transition-transform duration-200 ${
              isOpen ? 'rotate-180 text-nyx-highlight' : ''
            }`}
          />
        </span>
      </button>

      {/* Seamless Connected Dropdown Menu */}
      {isOpen && (
        <div
          role="listbox"
          tabIndex={-1}
          className="absolute z-50 top-full -mt-px left-0 right-0 rounded-b-xl rounded-t-none bg-[#15162c] border border-t-0 border-nyx-highlight/45 shadow-2xl shadow-black/50 p-1 flex flex-col gap-0.5 max-h-60 overflow-y-auto"
        >
          {accounts.map(account => {
            const isSelected = account.id === (selectedAccount?.id ?? value);
            const category = getCategoryInfo(account.type, t);

            return (
              <button
                key={account.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => handleSelect(account.id)}
                className={`w-full px-2.5 py-2.5 rounded-lg flex items-center justify-between gap-2.5 text-left transition-colors duration-100 ${
                  isSelected
                    ? 'bg-white/[0.07] text-white'
                    : 'text-nyx-text hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1 truncate">
                  <span className={`text-xs font-medium shrink-0 ${category.color}`}>
                    {category.label}
                  </span>
                  <span className="text-nyx-muted/50 text-[10px] select-none">•</span>
                  <span className="font-mono text-xs text-white/90 truncate">
                    {hideSensitiveData
                      ? `••••${account.accountNumber.slice(-4)}`
                      : account.accountNumber}
                  </span>
                  <span className="text-xs font-semibold font-sans tabular-nums text-white ml-auto shrink-0">
                    {hideSensitiveData ? '••••••' : formatMoney(account.balance, account.currency)}
                  </span>
                </div>

                <span className="w-4 flex items-center justify-center shrink-0">
                  {isSelected && <CheckIcon size={14} className="text-nyx-highlight" />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
