'use client';

import React from 'react';
import { AlertIcon } from './icons';

interface FieldErrorProps {
  message: string | null | undefined;
}

/**
 * Dark-themed inline validation hint replacing native browser HTML5 tooltips.
 */
export function FieldError({ message }: FieldErrorProps): React.JSX.Element | null {
  if (!message) return null;

  return (
    <p
      role="alert"
      className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-rose-400 animate-in fade-in duration-150"
    >
      <AlertIcon size={13} className="shrink-0" />
      <span>{message}</span>
    </p>
  );
}
