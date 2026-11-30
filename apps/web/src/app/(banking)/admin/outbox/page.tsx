'use client';

import React from 'react';
import { AdminOnly } from '../../../../components/shell/admin-only';
import { OutboxPanel } from '../../../../components/outbox/outbox-panel';

export default function OutboxPage(): React.JSX.Element {
  return (
    <AdminOnly>
      <OutboxPanel />
    </AdminOnly>
  );
}
