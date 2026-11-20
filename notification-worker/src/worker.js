// The notification worker (Chapter-17): receives every OrderPlaced event from
// RabbitMQ and sends the customer an order confirmation. It has no HTTP API and
// no database; its only input is the queue notifications.order-placed.
import { createServer } from 'node:http';
import amqp from 'amqplib';
import { log } from './log.js';
import {
  alreadyProcessed, InvalidMessageError, parseOrderPlaced, rememberProcessed, sendConfirmation,
} from './order-placed.js';

// amqp://store:<password>@rabbitmq:5672 in compose; never logged, it has a password
const url = process.env.RABBITMQ_URL;
const healthPort = Number(process.env.HEALTH_PORT ?? 3001);

// The names every service of the store agrees on (Chapter-17)
const EXCHANGE = 'store.events';                       // topic exchange, owned by the Order API
const ROUTING_KEY = 'order.placed';
const QUEUE = 'notifications.order-placed';            // this worker's queue
const DEAD_LETTER_EXCHANGE = 'notifications.dlx';      // where rejected messages go...
const DEAD_LETTER_QUEUE = 'notifications.order-placed.dlq'; // ...and where they stay

const PREFETCH = 10;          // at most 10 unacknowledged messages at a time
const RETRIES = 3;            // after the first attempt; waits 1, 2 and 4 seconds
const MAX_RECONNECT_DELAY_MS = 10_000;

let connection;
let consuming = false;
let stopping = false;

if (!url) {
  log('error', 'RABBITMQ_URL is not set, so there is nothing to consume');
  process.exit(1);
}

// Creates the exchanges, queues and bindings if they don't exist yet. Declaring
// is idempotent, so every start of the worker can do it, and the topology can
// be read right here in the code.
async function declareTopology(channel) {
  await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
  await channel.assertExchange(DEAD_LETTER_EXCHANGE, 'fanout', { durable: true });
  await channel.assertQueue(DEAD_LETTER_QUEUE, { durable: true });
  await channel.bindQueue(DEAD_LETTER_QUEUE, DEAD_LETTER_EXCHANGE, '');
  await channel.assertQueue(QUEUE, {
    durable: true,                             // the queue survives a broker restart
    deadLetterExchange: DEAD_LETTER_EXCHANGE,  // x-dead-letter-exchange: rejected messages go here
  });
  await channel.bindQueue(QUEUE, EXCHANGE, ROUTING_KEY);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Handles one message. Ack only after the work is done: if the worker dies
// before that, RabbitMQ delivers the message again (at-least-once delivery).
async function handle(channel, message) {
  const ack = () => settle(() => channel.ack(message));
  const reject = () => settle(() => channel.nack(message, false, false)); // requeue false: dead-letter it

  let event;
  try {
    event = parseOrderPlaced(message.content);
  } catch (err) {
    if (!(err instanceof InvalidMessageError)) throw err;
    log('error', `rejected a message: ${err.message}; moved to ${DEAD_LETTER_QUEUE}`,
      { messageId: message.properties.messageId ?? null });
    return reject();
  }

  const fields = { eventId: event.eventId, orderId: event.orderId };
  if (alreadyProcessed(event.eventId)) {
    log('info', `duplicate event skipped for order ${event.orderId}`, fields);
    return ack();
  }

  for (let attempt = 1; ; attempt++) {
    try {
      await sendConfirmation(event);
      rememberProcessed(event.eventId);
      return ack();
    } catch (err) {
      if (attempt > RETRIES) {
        log('error', `giving up after ${attempt} attempts: ${err.message}; moved to ${DEAD_LETTER_QUEUE}`, fields);
        return reject();
      }
      const delay = 1000 * 2 ** (attempt - 1);
      log('warn', `attempt ${attempt} failed: ${err.message}; retry in ${delay / 1000}s`, fields);
      await sleep(delay);
    }
  }
}

// ack and nack throw if the channel closed in the meantime. RabbitMQ then
// delivers the message again on the next connection, so there's nothing to do.
function settle(action) {
  try {
    action();
  } catch (err) {
    log('warn', `could not acknowledge a message (${err.message}); RabbitMQ will deliver it again`);
  }
}

async function connectAndConsume() {
  const conn = await amqp.connect(url, {
    timeout: 5000,
    clientProperties: { connection_name: 'notification-worker' },
  });
  connection = conn;
  conn.on('error', (err) => log('warn', `RabbitMQ connection error: ${err.message}`));
  const closed = new Promise((resolve) => conn.on('close', resolve));

  const channel = await conn.createChannel();
  channel.on('error', (err) => log('warn', `RabbitMQ channel error: ${err.message}`));
  channel.on('close', () => conn.close().catch(() => {}));
  await declareTopology(channel);
  // Without a limit RabbitMQ would push the whole queue into this process at once
  await channel.prefetch(PREFETCH);
  log('info', `consuming ${QUEUE} from ${new URL(url).host}`, { prefetch: PREFETCH });
  await channel.consume(QUEUE, (message) => {
    if (message === null) {
      // The queue was deleted: reconnect, which declares it again
      log('warn', 'RabbitMQ cancelled the consumer');
      conn.close().catch(() => {});
      return;
    }
    handle(channel, message).catch((err) => {
      log('error', `unexpected error: ${err.message}`);
      settle(() => channel.nack(message, false, false));
    });
  }, { noAck: false }); // manual acknowledgements

  consuming = true;
  await closed;
  consuming = false;
  connection = undefined;
}

// Keeps the worker connected: when the connection fails or is lost, wait
// (1, 2, 4, 8, then every 10 seconds) and connect again.
async function run() {
  let delay = 1000;
  while (!stopping) {
    const started = Date.now();
    try {
      await connectAndConsume();
      if (stopping) return;
      log('warn', 'lost the connection to RabbitMQ');
    } catch (err) {
      log('warn', `connecting to RabbitMQ failed: ${err.message}`);
    }
    // A connection that lasted a while starts the backoff from the beginning
    if (Date.now() - started > 30_000) delay = 1000;
    log('info', `reconnecting in ${delay / 1000}s`);
    await sleep(delay);
    delay = Math.min(delay * 2, MAX_RECONNECT_DELAY_MS);
  }
}

// Health: live = the process is up; ready = connected and consuming.
const health = createServer((req, res) => {
  if (req.url === '/health/live') {
    res.writeHead(200, { 'Content-Type': 'text/plain' }).end('Healthy');
  } else if (req.url === '/health/ready') {
    res.writeHead(consuming ? 200 : 503, { 'Content-Type': 'text/plain' })
      .end(consuming ? 'Healthy' : 'Unhealthy');
  } else {
    res.writeHead(404).end();
  }
});
health.listen(healthPort, () => log('info', `health endpoints on port ${healthPort}`));

// docker stop: close the connection. Messages that were delivered but not
// acknowledged yet go back to the queue, and another worker (or this one,
// after a restart) gets them.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, async () => {
    log('info', `${signal} received, shutting down`);
    stopping = true;
    await connection?.close().catch(() => {});
    health.close();
    process.exit(0);
  });
}

await run();
