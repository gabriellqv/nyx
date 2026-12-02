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

  const heightClass = size === 'sm' ? 'h-8 px-2.5 text-xs' : 'h-10 px-3 text-xs';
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
        className={`w-full rounded-xl bg-[#121324] border transition-all duration-150 flex items-center justify-between gap-2.5 text-left font-sans select-none ${heightClass} ${
          isOpen
            ? 'border-nyx-highlight ring-1 ring-nyx-highlight/30 text-white'
            : 'border-white/[0.08] hover:border-nyx-highlight/40 text-nyx-text'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer active:scale-[0.99]'}`}
      >
        {selectedAccount ? (
          <div className="flex items-center gap-2 min-w-0 flex-1 truncate">
            {selectedCategory && (
              <span className={`text-[11px] font-medium shrink-0 ${selectedCategory.color}`}>
                {selectedCategory.label}
              </span>
            )}
            <span className="text-nyx-muted text-[10px] select-none">·</span>
            <span className="font-mono text-white text-xs truncate">
              {hideSensitiveData
                ? `••••${selectedAccount.accountNumber.slice(-4)}`
                : selectedAccount.accountNumber}
            </span>
            <span className="text-nyx-muted text-[11px] font-sans tabular-nums ml-auto shrink-0 font-medium">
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

        <ChevronDownIcon
          size={14}
          className={`text-nyx-muted transition-transform duration-200 shrink-0 ${
            isOpen ? 'rotate-180 text-nyx-highlight' : ''
          }`}
        />
      </button>

      {/* Styled Custom Dropdown Menu */}
      {isOpen && (
        <div
          role="listbox"
          tabIndex={-1}
          className="absolute z-50 left-0 right-0 mt-1.5 rounded-xl bg-[#131428]/95 backdrop-blur-md border border-white/[0.12] shadow-2xl p-1.5 flex flex-col gap-1 max-h-60 overflow-y-auto animate-in fade-in-0 zoom-in-95 duration-100"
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
                className={`w-full px-3 py-2 rounded-lg flex items-center justify-between gap-3 text-left transition-colors duration-100 ${
                  isSelected
                    ? 'bg-nyx-highlight/15 text-white border border-nyx-highlight/30'
                    : 'text-nyx-text hover:bg-white/[0.06] hover:text-white border border-transparent'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`text-[11px] font-medium shrink-0 ${category.color}`}>
                    {category.label}
                  </span>
                  <span className="text-nyx-muted text-[10px] select-none">·</span>
                  <span className="font-mono text-xs text-white truncate">
                    {hideSensitiveData
                      ? `••••${account.accountNumber.slice(-4)}`
                      : account.accountNumber}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-semibold font-sans tabular-nums text-white/90">
                    {hideSensitiveData ? '••••••' : formatMoney(account.balance, account.currency)}
                  </span>
                  {isSelected && <CheckIcon size={14} className="text-nyx-highlight" />}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
