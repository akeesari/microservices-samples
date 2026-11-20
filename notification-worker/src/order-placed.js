// What the worker does with one OrderPlaced event (Chapter-17).
import { log } from './log.js';

// A message that can never be processed, however often we try: not JSON,
// not an OrderPlaced event, or a version this worker doesn't understand.
// It goes to the dead-letter queue straight away, without retries.
export class InvalidMessageError extends Error {}

// Reads and checks an OrderPlaced event. Version 1 only: fields added later
// to version 1 are simply ignored, a version 2 needs a new worker.
export function parseOrderPlaced(content) {
  let event;
  try {
    event = JSON.parse(content.toString('utf8'));
  } catch {
    throw new InvalidMessageError('the message is not valid JSON');
  }
  if (typeof event !== 'object' || event === null || Array.isArray(event)) {
    throw new InvalidMessageError('the message is not a JSON object');
  }
  if (event.version !== 1) {
    throw new InvalidMessageError(`unsupported OrderPlaced version ${JSON.stringify(event.version)}`);
  }
  for (const field of ['eventId', 'orderId']) {
    if (typeof event[field] !== 'string' || event[field] === '') {
      throw new InvalidMessageError(`${field} is missing`);
    }
  }
  return event;
}

// The ids of the last 1,000 events this worker has processed. RabbitMQ
// delivers every message at least once, so the same event can arrive twice
// (for example after the worker crashed before its ack reached RabbitMQ).
// A Set keeps insertion order, so the oldest id is the first one.
// DEMO ONLY: the ids are lost when the worker restarts, and every copy of the
// worker has its own Set. A real consumer keeps them in its own durable store.
const MAX_REMEMBERED = 1000;
const processed = new Set();

export function alreadyProcessed(eventId) {
  return processed.has(eventId);
}

export function rememberProcessed(eventId) {
  processed.add(eventId);
  if (processed.size > MAX_REMEMBERED) {
    processed.delete(processed.values().next().value);
  }
}

// "Sends" the order confirmation. This demo writes one log line instead of an
// email; a real worker would call an email service here, which can fail.
export async function sendConfirmation(event) {
  if (!event.customerEmail) {
    log('warn', `no email address for order ${event.orderId}, nothing sent`,
      { eventId: event.eventId, orderId: event.orderId });
    return;
  }
  log('info', `email sent to ${event.customerEmail} for order ${event.orderId}`,
    { eventId: event.eventId, orderId: event.orderId });
}
