import { ForbiddenException } from '@nestjs/common';
import type { UserProfile } from '@nyx/contracts';

/**
 * Which customer records a caller may see.
 * Users that are not linked to a customer can see nothing, never everything.
 */
export type CustomerScope =
  { kind: 'all' } | { kind: 'customer'; customerId: string } | { kind: 'none' };

export function resolveCustomerScope(user: UserProfile): CustomerScope {
  if (user.role === 'admin' || user.role === 'auditor') {
    return { kind: 'all' };
  }
  if (user.role === 'user' && user.customerId) {
    return { kind: 'customer', customerId: user.customerId };
  }
  return { kind: 'none' };
}

export function assertCanReadCustomer(user: UserProfile, customerId: string): void {
  if (user.role === 'admin' || user.role === 'auditor') {
    return;
  }

  if (!user.customerId || user.customerId !== customerId) {
    throw new ForbiddenException('User is not authorized to access this customer resource');
  }
}

export function assertCanOperateAccount(user: UserProfile, customerId: string): void {
  if (user.role === 'admin') {
    return;
  }

  if (user.role !== 'user' || !user.customerId || user.customerId !== customerId) {
    throw new ForbiddenException('User is not authorized to operate this account');
  }
}
