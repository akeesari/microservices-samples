// Looks up products in the Product API, which owns the product catalog (Chapter-14).
// The base URL comes from the environment: http://product-api:8080 in compose.
const baseUrl = process.env.PRODUCT_API_URL?.replace(/\/+$/, '');

// How long to wait for the Product API before giving up on a lookup.
const TIMEOUT_MS = 2000;

// The Product API could not answer: not configured, not reachable, too slow,
// or it returned an error. The order can't be priced, so POST /orders sends 503.
export class ProductServiceUnavailableError extends Error {}

export function productApiUrl() {
  return baseUrl;
}

// Returns { id, name, price }, or undefined when the Product API answers 404.
// requestId is passed on in the X-Request-Id header, so the Product API's log
// line for this call can be matched with the Order API's.
export async function findProduct(id, { requestId } = {}) {
  if (!baseUrl) {
    throw new ProductServiceUnavailableError('PRODUCT_API_URL is not set');
  }
  const url = `${baseUrl}/products/${id}`;
  let response;
  let product;
  try {
    response = await fetch(url, {
      headers: { Accept: 'application/json', ...(requestId && { 'X-Request-Id': requestId }) },
      // Abort the call (and reading its body) after 2 seconds
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 404) {
      return undefined;
    }
    if (!response.ok) {
      throw new ProductServiceUnavailableError(`GET ${url} returned ${response.status}`);
    }
    product = await response.json();
  } catch (err) {
    if (err instanceof ProductServiceUnavailableError) throw err;
    // TimeoutError after 2 seconds; TypeError "fetch failed" when the
    // connection fails, with the reason (such as ECONNREFUSED) in err.cause
    const reason = err.name === 'TimeoutError'
      ? `no answer within ${TIMEOUT_MS} ms`
      : (err.cause?.code ?? err.message);
    throw new ProductServiceUnavailableError(`GET ${url} failed: ${reason}`, { cause: err });
  }
  // Keep only what an order needs
  return { id: product.id, name: product.name, price: product.price };
}
