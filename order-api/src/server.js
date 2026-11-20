import { app } from './app.js';
import { authDescription } from './auth.js';
import { productApiUrl } from './catalog.js';
import { outboxDescription, startOutboxPublisher, stopOutboxPublisher } from './outbox.js';
import { close, connect } from './store.js';

const port = Number(process.env.PORT ?? 3000);

// Orders are priced by the Product API (Chapter-14). Without its address,
// the API still starts, but POST /orders answers 503.
console.log(productApiUrl()
  ? `product api: ${productApiUrl()}`
  : 'product api: PRODUCT_API_URL is not set, so orders cannot be priced');

// Who may place orders (Chapter-16)
console.log(`sign-in: ${authDescription()}`);

// Where the events go (Chapter-17)
console.log(`events: ${outboxDescription()}`);

// Reach the database (if any) before taking requests; connect() retries with backoff.
await connect();

// Publish the events from the outbox in the background. If RabbitMQ is down,
// the loop keeps trying; the API doesn't wait for it.
startOutboxPublisher();

const server = app.listen(port, (error) => {
  if (error) throw error;
  console.log(`order-api listening on port ${port}`);
});

// `docker stop` sends SIGTERM and Ctrl+C sends SIGINT. Node.js running as
// the container's main process ignores both unless we handle them, so stop
// accepting new requests, let open ones finish, then exit.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    console.log(`${signal} received, shutting down`);
    server.close(async () => {
      await stopOutboxPublisher();
      await close();
      process.exit(0);
    });
  });
}
