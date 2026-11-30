import type { TranslationDictionary } from '../../lib/i18n';

/** Every page of the signed-in console. */
export const routes = {
  overview: '/',
  pix: '/pix',
  cards: '/cards',
  statement: '/statement',
  transfers: '/transfers',
  reconciliation: '/admin/reconciliation',
  outbox: '/admin/outbox',
} as const;

export type RouteName = keyof typeof routes;
export type RoutePath = (typeof routes)[RouteName];

export function isActiveRoute(pathname: string, href: RoutePath): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function pageTitle(pathname: string, t: TranslationDictionary): string {
  const titles: Record<RoutePath, string> = {
    '/': t.header.overviewTitle,
    '/pix': t.header.pixTitle,
    '/cards': t.header.cardsTitle,
    '/statement': t.header.statementTitle,
    '/transfers': t.header.transfersTitle,
    '/admin/reconciliation': t.header.reconciliationTitle,
    '/admin/outbox': t.header.outboxTitle,
  };
  const match = (Object.keys(titles) as RoutePath[]).find(href => isActiveRoute(pathname, href));
  return match ? titles[match] : t.header.overviewTitle;
}
