// Checks the caller's access token (Chapter-16). Keycloak signs every token with
// its private key; we fetch the matching public keys (the JSON Web Key Set) from
// Keycloak and verify the signature, issuer, audience and expiry ourselves.
import { createRemoteJWKSet, errors, jwtVerify } from 'jose';
import { sendProblem } from './problem.js';

// All three come from the environment; compose sets them:
//   AUTH_ISSUER    http://localhost:8081/realms/store  (the issuer as the browser sees Keycloak)
//   AUTH_JWKS_URL  http://keycloak:8080/realms/store/protocol/openid-connect/certs  (inside the network)
//   AUTH_AUDIENCE  order-api
const issuer = process.env.AUTH_ISSUER;
const jwksUrl = process.env.AUTH_JWKS_URL;
const audience = process.env.AUTH_AUDIENCE ?? 'order-api';

// Without AUTH_ISSUER (the single-service labs of Chapter-5 and Chapter-12)
// nobody signs in and every order belongs to "anonymous", as before.
export const authEnabled = Boolean(issuer && jwksUrl);

// Fetches the keys once, caches them, and fetches again when a token is signed
// with a key it doesn't know yet (Keycloak rotated its keys). Give up after 2 s.
const jwks = authEnabled ? createRemoteJWKSet(new URL(jwksUrl), { timeoutDuration: 2000 }) : undefined;

export function authDescription() {
  return authEnabled
    ? `JWT access tokens from ${issuer}, audience ${audience}`
    : 'OFF, every order belongs to "anonymous" (set AUTH_ISSUER and AUTH_JWKS_URL to require tokens)';
}

// Express middleware: answers 401 unless the request has a valid access token,
// then sets req.user = { sub, email, roles } for the routes.
export async function requireUser(req, res, next) {
  if (!authEnabled) {
    req.user = { sub: 'anonymous', email: undefined, roles: [] };
    return next();
  }

  const [scheme, token] = (req.get('Authorization') ?? '').split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    res.set('WWW-Authenticate', 'Bearer realm="store"');
    return sendProblem(res, 401, 'Sign in first: send an access token in the Authorization header.');
  }

  let payload;
  try {
    ({ payload } = await jwtVerify(token, jwks, {
      issuer,
      audience,
      algorithms: ['RS256'],
      // An order needs to know who placed it
      requiredClaims: ['sub'],
      // Allow 30 seconds of clock difference between Keycloak and this service
      clockTolerance: 30,
    }));
  } catch (err) {
    if (err instanceof errors.JOSEError && !(err instanceof errors.JWKSTimeout)) {
      // Bad signature, wrong issuer or audience, expired, malformed: the caller's problem
      console.warn(`token rejected: ${err.code} ${err.message} requestId=${req.id}`);
      res.set('WWW-Authenticate', 'Bearer realm="store", error="invalid_token"');
      return sendProblem(res, 401, 'The access token is not valid. Sign in again.');
    }
    // Keycloak's keys could not be fetched: our problem, not the caller's
    console.warn(`token check failed: ${err.cause?.code ?? err.message} requestId=${req.id}`);
    return sendProblem(res, 503, 'Sign-in can not be checked right now. Try again in a moment.');
  }

  req.user = {
    sub: payload.sub,
    email: payload.email,
    roles: payload.realm_access?.roles ?? [],
  };
  next();
}
