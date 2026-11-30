'use client';

import React from 'react';
import { AdminOnly } from '../../../../components/shell/admin-only';
import { ReconciliationPanel } from '../../../../components/reconciliation/reconciliation-panel';

export default function ReconciliationPage(): React.JSX.Element {
  return (
    <AdminOnly>
      <ReconciliationPanel />
    </AdminOnly>
  );
}
