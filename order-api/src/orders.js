import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { requireUser } from './auth.js';
import { findProduct, ProductServiceUnavailableError } from './catalog.js';
import { orderPlaced } from './events.js';
import { sendProblem } from './problem.js';
import { getOrder, listOrders, saveOrder } from './store.js';

export const ordersRouter = Router();

// Every order route needs a signed-in user (Chapter-16): requireUser checks the
// access token and sets req.user = { sub, email, roles }.
ordersRouter.use(requireUser);

// The customer is whoever the token says it is: the token's subject (sub),
// Keycloak's id for the user. Never a value from the request body.
function currentCustomerId(req) {
  return req.user.sub;
}

// Staff with the realm role "admin" may look at any order
function isAdmin(req) {
  return req.user.roles.includes('admin');
}

// Checks the shape of a POST /orders body and returns a list of problems.
export function validateOrder(body) {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return ['The request body must be a JSON object.'];
  }
  if (!Array.isArray(body.items) || body.items.length === 0) {
    return ['items must be a non-empty array.'];
  }
  if (body.items.length > 50) {
    return ['An order can have at most 50 items.'];
  }
  const errors = [];
  body.items.forEach((item, i) => {
    if (!Number.isInteger(item?.productId) || item.productId < 1) {
      errors.push(`items[${i}].productId must be a positive whole number.`);
    }
    if (!Number.isInteger(item?.quantity) || item.quantity < 1 || item.quantity > 100) {
      errors.push(`items[${i}].quantity must be a whole number from 1 to 100.`);
    }
  });
  return errors;
}

// POST /orders: place an order
ordersRouter.post('/', async (req, res) => {
  const errors = validateOrder(req.body);
  if (errors.length > 0) {
    return sendProblem(res, 400, 'The order is not valid.', { errors });
  }

  // Ask the Product API for every product at the same time, then copy each
  // name and price into the order (a snapshot), so later price changes don't
  // alter orders that were already placed.
  let products;
  try {
    products = await Promise.all(
      req.body.items.map(({ productId }) => findProduct(productId, { requestId: req.id })));
  } catch (err) {
    if (!(err instanceof ProductServiceUnavailableError)) throw err;
    console.warn(`product service unavailable: ${err.message} requestId=${req.id}`);
    return sendProblem(res, 503, 'The product service is unavailable. Try again in a moment.');
  }

  const items = [];
  for (const [i, { productId, quantity }] of req.body.items.entries()) {
    const product = products[i];
    if (!product) {
      return sendProblem(res, 422, `Product ${productId} does not exist.`, { productId });
    }
    items.push({ productId, name: product.name, unitPrice: product.price, quantity });
  }

  // Add up in cents to avoid floating-point rounding errors
  const totalCents = items.reduce(
    (sum, item) => sum + Math.round(item.unitPrice * 100) * item.quantity, 0);

  const order = {
    id: randomUUID(),
    customerId: currentCustomerId(req),
    status: 'Placed',
    total: totalCents / 100,
    createdAt: new Date().toISOString(),
    items,
  };

  // Save the order together with its OrderPlaced event (Chapter-17). The event
  // only goes into the outbox table here; RabbitMQ is not involved yet, so an
  // order never waits for, or fails because of, the message broker.
  await saveOrder(order, [orderPlaced(order, req.user.email)]);

  res.status(201).location(`/orders/${order.id}`).json(order);
});

// GET /orders: the current customer's orders
ordersRouter.get('/', async (req, res) => {
  res.json(await listOrders(currentCustomerId(req)));
});

// GET /orders/:id: one order, for its owner or an admin. Someone else's order
// answers 404, not 403, so callers can't find out which order ids exist.
ordersRouter.get('/:id', async (req, res) => {
  const order = await getOrder(req.params.id);
  if (!order || (order.customerId !== currentCustomerId(req) && !isAdmin(req))) {
    return sendProblem(res, 404, `Order ${req.params.id} was not found.`);
  }
  res.json(order);
});
