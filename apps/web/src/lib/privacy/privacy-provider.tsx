'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const STORAGE_KEY = 'nyx.privacy.hideSensitive';

interface PrivacyContextValue {
  hideSensitiveData: boolean;
  setHideSensitiveData: (value: boolean) => void;
  toggleSensitiveData: () => void;
}

const PrivacyContext = createContext<PrivacyContextValue | null>(null);

export function PrivacyProvider({
  children,
}: Readonly<{ children: React.ReactNode }>): React.JSX.Element {
  const [hideSensitiveData, setHideSensitiveDataState] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'true') {
        setHideSensitiveDataState(true);
      }
    } catch {
      // Ignore storage access errors in restricted browser contexts.
    }
  }, []);

  const setHideSensitiveData = useCallback((value: boolean) => {
    setHideSensitiveDataState(value);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(value));
    } catch {
      // Ignore storage write errors.
    }
  }, []);

  const toggleSensitiveData = useCallback(() => {
    setHideSensitiveDataState(prev => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // Ignore storage write errors.
      }
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({
      hideSensitiveData,
      setHideSensitiveData,
      toggleSensitiveData,
    }),
    [hideSensitiveData, setHideSensitiveData, toggleSensitiveData],
  );

  return <PrivacyContext.Provider value={value}>{children}</PrivacyContext.Provider>;
}

export function usePrivacy(): PrivacyContextValue {
  const context = useContext(PrivacyContext);
  if (!context) {
    throw new Error('usePrivacy must be used inside PrivacyProvider');
  }
  return context;
}
