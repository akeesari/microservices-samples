// Publishes the events in the outbox table to RabbitMQ (Chapter-17).
//
// POST /orders only writes the event into the outbox, in the same transaction
// as the order. This loop runs next to the API: every second it takes up to 20
// unpublished events, publishes them to the exchange store.events, waits until
// RabbitMQ confirms it has them, and only then marks them as published. If
// RabbitMQ is down, orders still succeed and the events wait in the outbox.
import amqp from 'amqplib';
import { hasOutbox, publishPendingEvents } from './store.js';

// amqp://store:<password>@rabbitmq:5672 in compose; never logged, it has a password
const url = process.env.RABBITMQ_URL;

export const EXCHANGE = 'store.events';
const ROUTING_KEYS = { OrderPlaced: 'order.placed' };

const BATCH_SIZE = 20;
const INTERVAL_MS = 1000;
const MAX_RETRY_DELAY_MS = 10_000;
const CONFIRM_TIMEOUT_MS = 10_000;

export const outboxEnabled = Boolean(url) && hasOutbox;

export function outboxDescription() {
  if (!hasOutbox) return 'OFF, orders in memory have no outbox (set DATABASE_URL)';
  if (!url) return 'OFF, events stay in the outbox table (set RABBITMQ_URL to publish them)';
  return `outbox to RabbitMQ at ${new URL(url).host}, exchange ${EXCHANGE}`;
}

let connection;
let channel;
let stopping = false;
let wakeUp = () => {};
let running;
// Ids of messages RabbitMQ sent back because no queue was bound to receive them
const returned = new Set();

// Opens the connection and a confirm channel, if they aren't open already.
async function ensureChannel() {
  if (!connection) {
    // timeout: give up on a connection attempt after 5 seconds
    const conn = await amqp.connect(url, {
      timeout: 5000,
      clientProperties: { connection_name: 'order-api outbox' },
    });
    // Without an error listener a lost connection would crash the process;
    // the close event that follows makes the loop reconnect.
    conn.on('error', (err) => console.warn(`outbox: RabbitMQ connection error: ${err.message}`));
    conn.on('close', () => {
      connection = undefined;
      channel = undefined;
    });
    connection = conn;
    console.log(`outbox: connected to RabbitMQ at ${new URL(url).host}`);
  }
  if (!channel) {
    // A confirm channel: RabbitMQ acknowledges every message once it has
    // taken responsibility for it (written to disk for a persistent message
    // in a durable queue), so we know when it's safe to mark it as published.
    const ch = await connection.createConfirmChannel();
    ch.on('error', (err) => console.warn(`outbox: RabbitMQ channel error: ${err.message}`));
    ch.on('close', () => {
      if (channel === ch) channel = undefined;
    });
    // A mandatory message that reaches no queue comes back as a "return",
    // just before its confirm. It isn't lost, but nobody received it either.
    ch.on('return', (message) => returned.add(message.properties.messageId));
    // Declaring is idempotent: it creates the exchange only if it doesn't exist
    await ch.assertExchange(EXCHANGE, 'topic', { durable: true });
    channel = ch;
  }
  return channel;
}

// Publishes the claimed outbox rows and returns the ids RabbitMQ confirmed
// and routed to at least one queue.
async function publish(rows) {
  const ch = channel;
  returned.clear();
  for (const row of rows) {
    ch.publish(EXCHANGE, ROUTING_KEYS[row.type], Buffer.from(JSON.stringify(row.payload)), {
      persistent: true,       // written to disk in a durable queue, survives a broker restart
      mandatory: true,        // send it back if no queue is bound for it
      contentType: 'application/json',
      type: row.type,
      messageId: row.id,      // the eventId, so consumers can spot duplicates
      appId: 'order-api',
    });
  }
  // Resolves when RabbitMQ has confirmed every message on the channel, rejects
  // if it refused one (nack) or the channel closed first.
  let timer;
  try {
    await Promise.race([
      ch.waitForConfirms(),
      new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('no confirm from RabbitMQ within 10 s')), CONFIRM_TIMEOUT_MS);
      }),
    ]);
  } catch (err) {
    err.fromRabbitMq = true;
    throw err;
  } finally {
    clearTimeout(timer);
  }

  const published = rows.filter((row) => !returned.has(row.id));
  for (const row of published) {
    console.log(`outbox: published ${row.type} ${row.id} for order ${row.payload.orderId}`);
  }
  if (published.length < rows.length) {
    console.warn(`outbox: ${rows.length - published.length} event(s) reached no queue; they stay in the outbox`);
  }
  return published.map((row) => row.id);
}

// Closes a broken or stuck connection, so the next round opens a new one
async function reset() {
  const conn = connection;
  connection = undefined;
  channel = undefined;
  await conn?.close().catch(() => {});
}

function sleep(ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    wakeUp = () => {
      clearTimeout(timer);
      resolve();
    };
  });
}

// The loop: publish, wait a second, repeat. After a failure, wait longer each
// time (1, 2, 4, 8, then every 10 seconds) so a broker that is down isn't
// flooded with connection attempts, and start again at 1 second once it works.
async function run() {
  let retryDelay = INTERVAL_MS;
  while (!stopping) {
    let wait = INTERVAL_MS;
    try {
      await ensureChannel();
      const { claimed, published } = await publishPendingEvents(BATCH_SIZE, publish);
      if (published < claimed) {
        wait = retryDelay;
        retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY_MS);
      } else {
        retryDelay = INTERVAL_MS;
        // A full batch: there may be more, so go again straight away
        if (claimed === BATCH_SIZE) wait = 0;
      }
    } catch (err) {
      const reason = err.code && !err.message.includes(err.code) ? `${err.code} ${err.message}` : err.message;
      console.warn(`outbox: publishing failed (${reason}); next try in ${retryDelay / 1000}s`);
      if (err.fromRabbitMq || !channel) await reset();
      wait = retryDelay;
      retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY_MS);
    }
    if (!stopping && wait > 0) await sleep(wait);
  }
}

export function startOutboxPublisher() {
  if (!outboxEnabled) return;
  running = run();
}

// On shutdown: finish the current round, then close the connection
export async function stopOutboxPublisher() {
  stopping = true;
  wakeUp();
  await running;
  await reset();
}
