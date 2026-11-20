import { randomUUID } from 'node:crypto';

// The events the Order API publishes (Chapter-17). An event says that something
// has happened; any service may react to it, and the Order API doesn't wait.

// OrderPlaced, version 1. New fields may be added without a new version;
// removing or renaming a field, or changing its meaning, needs version 2.
export function orderPlaced(order, customerEmail) {
  return {
    type: 'OrderPlaced',
    payload: {
      eventId: randomUUID(),
      version: 1,
      occurredAt: order.createdAt,
      orderId: order.id,
      customerId: order.customerId,
      // From the access token (Chapter-16); null when sign-in is off
      customerEmail: customerEmail ?? null,
      total: order.total,
      items: order.items.map(({ productId, name, quantity }) => ({ productId, name, quantity })),
    },
  };
}
