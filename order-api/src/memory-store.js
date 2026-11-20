// Keeps orders in memory, keyed by id. They are lost when the process stops.
// Used when DATABASE_URL is not set, as in Chapter-5.
const orders = new Map();

export async function connect() {
  console.log('order store: in memory (set DATABASE_URL to use PostgreSQL)');
}

export async function isReady() {
  return true;
}

// Events need the outbox table in PostgreSQL (Chapter-17), so they are dropped here
export async function saveOrder(order, events = []) {
  orders.set(order.id, order);
  return order;
}

export async function getOrder(id) {
  return orders.get(id);
}

export async function listOrders(customerId) {
  return [...orders.values()].filter((order) => order.customerId === customerId);
}

// No outbox in memory
export const hasOutbox = false;
export async function publishPendingEvents() {
  return { claimed: 0, published: 0 };
}
export async function outboxStatus() {
  return undefined;
}

export async function close() {}
