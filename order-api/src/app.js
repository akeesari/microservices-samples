import { randomUUID } from 'node:crypto';
import express from 'express';
import { ordersRouter } from './orders.js';
import { sendProblem } from './problem.js';
import { isReady, outboxStatus } from './store.js';

export const app = express();

app.disable('x-powered-by');

// A request id lets you follow one request through the logs of every service
// it touches (Chapter-14). Keep the caller's X-Request-Id if it looks sane,
// otherwise make a new one, and send it back in the response.
const REQUEST_ID = /^[A-Za-z0-9._-]{1,100}$/;
app.use((req, res, next) => {
  const incoming = req.get('X-Request-Id');
  req.id = incoming && REQUEST_ID.test(incoming) ? incoming : randomUUID();
  res.set('X-Request-Id', req.id);
  next();
});

// One log line per request, except the health checks compose runs every few seconds
app.use((req, res, next) => {
  if (req.path.startsWith('/health/')) return next();
  const start = performance.now();
  res.on('finish', () => {
    const ms = Math.round(performance.now() - start);
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${ms}ms requestId=${req.id}`);
  });
  next();
});

app.use(express.json());

// Health endpoints: live = the process is up, ready = it can serve requests.
// Ready asks the order store, which runs SELECT 1 when orders are in PostgreSQL.
app.get('/health/live', (req, res) => res.type('text').send('Healthy'));
app.get('/health/ready', async (req, res) => {
  const ready = await isReady();
  res.status(ready ? 200 : 503).type('text').send(ready ? 'Healthy' : 'Unhealthy');
});

// How many events wait in the outbox to be published (Chapter-17), for demos
// and monitoring. Not part of readiness: RabbitMQ being down must not stop
// the Order API from taking orders.
app.get('/health/outbox', async (req, res) => {
  const status = await outboxStatus();
  if (!status) return sendProblem(res, 404, 'There is no outbox: orders are kept in memory.');
  res.json(status);
});

app.use('/orders', ordersRouter);

// Any other path
app.use((req, res) => sendProblem(res, 404, `No route for ${req.method} ${req.path}.`));

// Errors: a body that is not valid JSON, or anything unexpected.
// Express 5 also sends errors thrown in async handlers here.
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return sendProblem(res, 400, 'The request body is not valid JSON.');
  }
  const status = err.status ?? err.statusCode ?? 500;
  if (status < 500) {
    return sendProblem(res, status, err.message);
  }
  console.error(err);
  sendProblem(res, 500, 'Something went wrong. Try again later.');
});
