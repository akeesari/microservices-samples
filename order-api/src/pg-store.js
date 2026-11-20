// Keeps orders in the Order API's own PostgreSQL database (Chapter-12).
// The tables come from samples/microservices/postgresql/scripts.
import pg from 'pg';

// A pool keeps a few connections open and lends them out per query,
// instead of opening a new connection for every request.
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  connectionTimeoutMillis: 3000,
});

// An idle connection can break (for example when the database restarts).
// Without this handler that error would crash the process.
pool.on('error', (err) => console.error('idle database connection failed:', err.message));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The database may still be starting when the API starts, so try a few times,
// waiting longer after each failure: 1, 2, 4, 8 and 16 seconds.
export async function connect({ attempts = 6 } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      await pool.query('SELECT 1');
      console.log('order store: PostgreSQL');
      return;
    } catch (err) {
      if (attempt === attempts) throw err;
      const delay = 1000 * 2 ** (attempt - 1);
      console.log(`database not reachable (${err.message}); retry ${attempt} in ${delay / 1000}s`);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

export async function isReady() {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

// Saves the order, its items and its events in one transaction: either all
// rows are written or none are. The events go into the outbox table, so an
// order is never saved without its OrderPlaced event, or the other way round
// (Chapter-17). Every value goes in as a parameter ($1, $2, ...), never pasted
// into the SQL text, so input can't change the query.
export async function saveOrder(order, events = []) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO orders (id, customer_id, status, total, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [order.id, order.customerId, order.status, order.total, order.createdAt]);
    for (const [index, item] of order.items.entries()) {
      await client.query(
        `INSERT INTO order_items (order_id, line_no, product_id, name, unit_price, quantity)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [order.id, index + 1, item.productId, item.name, item.unitPrice, item.quantity]);
    }
    for (const event of events) {
      await client.query(
        `INSERT INTO outbox (id, type, payload, created_at) VALUES ($1, $2, $3, $4)`,
        [event.payload.eventId, event.type, event.payload, event.payload.occurredAt]);
    }
    await client.query('COMMIT');
    return order;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// The columns of an order and its items. Only this fixed text is joined into
// the SQL below; values always travel separately as parameters.
const selectOrders = `
  SELECT o.id, o.customer_id, o.status, o.total, o.created_at,
         i.product_id, i.name, i.unit_price, i.quantity
    FROM orders o
    JOIN order_items i ON i.order_id = o.id`;

export async function getOrder(id) {
  if (!UUID.test(id)) return undefined; // not an order id, so no such order
  const { rows } = await pool.query(
    `${selectOrders} WHERE o.id = $1 ORDER BY i.line_no`, [id]);
  return toOrders(rows)[0];
}

export async function listOrders(customerId) {
  const { rows } = await pool.query(
    `${selectOrders} WHERE o.customer_id = $1 ORDER BY o.created_at, o.id, i.line_no`,
    [customerId]);
  return toOrders(rows);
}

// Hands up to `limit` unpublished events, oldest first, to publish(), and marks
// the ones whose ids it returns as published, all in one transaction (Chapter-17).
// FOR UPDATE locks the rows until COMMIT, so a second Order API instance can't
// publish them at the same time; SKIP LOCKED lets it take the next rows instead
// of waiting. If publish() throws, ROLLBACK leaves the rows for the next try.
export async function publishPendingEvents(limit, publish) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT id, type, payload
         FROM outbox
        WHERE published_at IS NULL
        ORDER BY created_at
        LIMIT $1
          FOR UPDATE SKIP LOCKED`,
      [limit]);
    const published = rows.length > 0 ? await publish(rows) : [];
    if (published.length > 0) {
      await client.query(
        'UPDATE outbox SET published_at = now() WHERE id = ANY($1::uuid[])', [published]);
    }
    await client.query('COMMIT');
    return { claimed: rows.length, published: published.length };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Orders in PostgreSQL have an outbox for their events (Chapter-17)
export const hasOutbox = true;

// How many events still wait in the outbox, and since when (GET /health/outbox)
export async function outboxStatus() {
  const { rows } = await pool.query(
    `SELECT count(*)::int AS pending, min(created_at) AS oldest
       FROM outbox
      WHERE published_at IS NULL`);
  return { pending: rows[0].pending, oldestCreatedAt: rows[0].oldest?.toISOString() ?? null };
}

export async function close() {
  await pool.end();
}

// Turns one row per order item into orders shaped like the API's JSON.
function toOrders(rows) {
  const orders = new Map();
  for (const row of rows) {
    if (!orders.has(row.id)) {
      orders.set(row.id, {
        id: row.id,
        customerId: row.customer_id,
        status: row.status,
        total: Number(row.total), // numeric columns arrive as strings, to keep every digit
        createdAt: row.created_at.toISOString(),
        items: [],
      });
    }
    orders.get(row.id).items.push({
      productId: row.product_id,
      name: row.name,
      unitPrice: Number(row.unit_price),
      quantity: row.quantity,
    });
  }
  return [...orders.values()];
}
