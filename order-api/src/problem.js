import { STATUS_CODES } from 'node:http';

// Sends an error as "problem details" (RFC 9457), the same JSON shape
// the Product API uses, so clients handle errors from both APIs alike.
export function sendProblem(res, status, detail, extra = {}) {
  res
    .status(status)
    .type('application/problem+json')
    .json({ type: 'about:blank', title: STATUS_CODES[status], status, detail, ...extra });
}
