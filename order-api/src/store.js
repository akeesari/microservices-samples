// Where the orders are kept: in the Order API's own PostgreSQL database when
// DATABASE_URL is set (Chapter-12), otherwise in memory (Chapter-5).
// Both stores offer the same functions, so the routes don't care which one runs.
const store = process.env.DATABASE_URL
  ? await import('./pg-store.js')
  : await import('./memory-store.js');

export const {
  connect, isReady, saveOrder, getOrder, listOrders, close,
  hasOutbox, publishPendingEvents, outboxStatus,
} = store;
