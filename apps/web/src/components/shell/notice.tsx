'use client';

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AlertIcon, CheckIcon, CloseIcon, InfoIcon } from '../icons';
import { useI18n } from '../../lib/i18n';

/** Variantes visuais disponíveis para as notificações flutuantes (baseadas no hydrotrack) */
export type ToastType = 'success' | 'error' | 'warning' | 'info' | 'ok';

/**
 * Representa uma notificação flutuante individual na fila de exibição.
 */
export interface Toast {
  id: string;
  message: string;
  type: ToastType;
  duration?: number;
  title?: string;
}

/**
 * Interface de aviso herdada para compatibilidade retroativa total.
 */
export interface Notice {
  type: 'ok' | 'error' | 'warning' | 'info' | 'success';
  message: string;
  title?: string;
  duration?: number;
}

interface ToastContextValue {
  toasts: Toast[];
  notice: Notice | null;
  addToast: (toast: Omit<Toast, 'id'>) => string;
  removeToast: (id: string) => void;
  showNotice: (notice: Notice) => void;
  clearNotice: () => void;
  toast: {
    success: (message: string, duration?: number) => string;
    error: (message: string, duration?: number) => string;
    warning: (message: string, duration?: number) => string;
    info: (message: string, duration?: number) => string;
  };
}

const ToastContext = createContext<ToastContextValue | null>(null);

const DEFAULT_TOAST_DURATION = 4000;

/**
 * Provedor global de notificações toast e avisos do console.
 * Gerencia a fila reativa de mensagens exibidas no canto inferior da tela.
 */
export function NoticeProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timeoutsRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const removeToast = useCallback((id: string) => {
    const existingTimeout = timeoutsRef.current.get(id);
    if (existingTimeout) {
      clearTimeout(existingTimeout);
      timeoutsRef.current.delete(id);
    }
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const addToast = useCallback(
    (toastData: Omit<Toast, 'id'>): string => {
      const id = Math.random().toString(36).substring(2, 9);
      const newToast: Toast = { ...toastData, id };

      setToasts(prev => [...prev, newToast]);

      const duration = toastData.duration ?? DEFAULT_TOAST_DURATION;
      if (duration > 0) {
        const timeout = setTimeout(() => {
          removeToast(id);
        }, duration);
        timeoutsRef.current.set(id, timeout);
      }

      return id;
    },
    [removeToast],
  );

  const showNotice = useCallback(
    (notice: Notice): void => {
      addToast({
        message: notice.message,
        type: notice.type,
        title: notice.title,
        duration: notice.duration,
      });
    },
    [addToast],
  );

  const clearNotice = useCallback((): void => {
    timeoutsRef.current.forEach(timeout => clearTimeout(timeout));
    timeoutsRef.current.clear();
    setToasts([]);
  }, []);

  const toastHelpers = useMemo(
    () => ({
      success: (message: string, duration?: number) =>
        addToast({ message, type: 'success', duration }),
      error: (message: string, duration?: number) => addToast({ message, type: 'error', duration }),
      warning: (message: string, duration?: number) =>
        addToast({ message, type: 'warning', duration }),
      info: (message: string, duration?: number) => addToast({ message, type: 'info', duration }),
    }),
    [addToast],
  );

  const recentNotice = useMemo<Notice | null>(() => {
    if (toasts.length === 0) return null;
    const latest = toasts[toasts.length - 1];
    return {
      type: latest.type,
      message: latest.message,
      title: latest.title,
      duration: latest.duration,
    };
  }, [toasts]);

  const value = useMemo<ToastContextValue>(
    () => ({
      toasts,
      notice: recentNotice,
      addToast,
      removeToast,
      showNotice,
      clearNotice,
      toast: toastHelpers,
    }),
    [toasts, recentNotice, addToast, removeToast, showNotice, clearNotice, toastHelpers],
  );

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a NoticeProvider');
  }
  return context;
}

export function useNotice(): {
  notice: Notice | null;
  showNotice: (notice: Notice) => void;
  clearNotice: () => void;
  toasts: Toast[];
  removeToast: (id: string) => void;
} {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useNotice must be used within a NoticeProvider');
  }
  return {
    notice: context.notice,
    showNotice: context.showNotice,
    clearNotice: context.clearNotice,
    toasts: context.toasts,
    removeToast: context.removeToast,
  };
}

const toastStyles: Record<
  ToastType,
  {
    container: string;
    iconColor: string;
    iconBg: string;
    borderAccent: string;
    IconComponent: typeof CheckIcon;
  }
> = {
  success: {
    container: 'bg-[#101c1c]/95 border-emerald-500/30 text-emerald-200 shadow-emerald-950/30',
    iconColor: 'text-emerald-400',
    iconBg: 'bg-emerald-500/10 border-emerald-500/20',
    borderAccent: 'border-l-2 border-l-emerald-400',
    IconComponent: CheckIcon,
  },
  ok: {
    container: 'bg-[#101c1c]/95 border-emerald-500/30 text-emerald-200 shadow-emerald-950/30',
    iconColor: 'text-emerald-400',
    iconBg: 'bg-emerald-500/10 border-emerald-500/20',
    borderAccent: 'border-l-2 border-l-emerald-400',
    IconComponent: CheckIcon,
  },
  error: {
    container: 'bg-[#24121a]/95 border-rose-500/30 text-rose-200 shadow-rose-950/30',
    iconColor: 'text-rose-400',
    iconBg: 'bg-rose-500/10 border-rose-500/20',
    borderAccent: 'border-l-2 border-l-rose-400',
    IconComponent: AlertIcon,
  },
  warning: {
    container: 'bg-[#221b10]/95 border-amber-500/30 text-amber-200 shadow-amber-950/30',
    iconColor: 'text-amber-400',
    iconBg: 'bg-amber-500/10 border-amber-500/20',
    borderAccent: 'border-l-2 border-l-amber-400',
    IconComponent: AlertIcon,
  },
  info: {
    container: 'bg-[#13152c]/95 border-indigo-500/30 text-indigo-200 shadow-indigo-950/30',
    iconColor: 'text-indigo-400',
    iconBg: 'bg-indigo-500/10 border-indigo-500/20',
    borderAccent: 'border-l-2 border-l-indigo-400',
    IconComponent: InfoIcon,
  },
};

/**
 * Container global de notificações flutuantes (Toasts).
 * Inspirado diretamente no ToastContainer do HydroTrack, renderizando no canto inferior
 * direito com suporte a toque e responsividade móvel.
 */
export function ToastContainer(): React.JSX.Element | null {
  const { t } = useI18n();
  const { toasts, removeToast } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="fixed bottom-24 lg:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-[9999] flex flex-col gap-2.5 pointer-events-none sm:max-w-sm sm:w-full"
    >
      {toasts.map(toast => {
        const style = toastStyles[toast.type] ?? toastStyles.info;
        const Icon = style.IconComponent;

        return (
          <div
            key={toast.id}
            role={toast.type === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border shadow-2xl backdrop-blur-md animate-toast-enter transition-all ${style.container} ${style.borderAccent}`}
          >
            <div
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border mt-0.5 ${style.iconBg} ${style.iconColor}`}
            >
              <Icon size={14} />
            </div>

            <div className="flex-1 min-w-0 pt-0.5">
              {toast.title && (
                <div className="text-xs font-semibold text-white tracking-tight mb-0.5">
                  {toast.title}
                </div>
              )}
              <p className="text-xs font-medium leading-relaxed break-words">{toast.message}</p>
            </div>

            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              className="shrink-0 p-1 rounded-md opacity-60 hover:opacity-100 hover:bg-white/10 transition text-current"
              title={t.settings.close}
              aria-label={t.settings.close}
            >
              <CloseIcon size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Compatibilidade com o componente NoticeBanner existente.
 * Renderiza o ToastContainer flutuante.
 */
export function NoticeBanner(): React.JSX.Element | null {
  return <ToastContainer />;
}
