// Sign-in with Keycloak (Chapter-16), using the keycloak-js library.
// The storefront is a public client: it runs in the browser, so it can't keep a
// secret. It signs the customer in with the authorization code flow and PKCE,
// keeps the tokens in memory (not in localStorage), and sends the access token
// to the Order API.
import Keycloak from 'keycloak-js'

// Keycloak's address as the browser sees it. Set VITE_KEYCLOAK_URL when you build
// the image to use another one; the store's compose file publishes Keycloak on 8081.
const keycloak = new Keycloak({
  url: import.meta.env.VITE_KEYCLOAK_URL ?? 'http://localhost:8081',
  realm: 'store',
  clientId: 'storefront',
})

let started

// Starts keycloak-js once. 'check-sso' signs the customer in silently when they
// already have a session at Keycloak, and otherwise leaves them signed out:
// browsing products needs no sign-in. Resolves to true when signed in.
export function startAuth() {
  started ??= keycloak
    .init({
      onLoad: 'check-sso',
      // A tiny page in public/ that a hidden iframe loads to check the session
      silentCheckSsoRedirectUri: `${window.location.origin}/silent-check-sso.html`,
      pkceMethod: 'S256',
    })
    .catch((err) => {
      // Keycloak is not reachable: the shop still works, signed out
      console.warn('sign-in is not available:', err)
      return false
    })
  return started
}

// The signed-in customer's name for the page, from the ID token: the access token
// is meant for the APIs, so the browser doesn't read it.
export function currentUser() {
  if (!keycloak.authenticated) return null
  const { name, preferred_username: username } = keycloak.idTokenParsed ?? {}
  return { name: name ?? username, username }
}

export function signIn() {
  return keycloak.login({ redirectUri: `${window.location.origin}/` })
}

export function signOut() {
  return keycloak.logout({ redirectUri: `${window.location.origin}/` })
}

// Returns an access token that is valid for at least 30 more seconds: if the
// current one expires sooner, keycloak-js first gets a new one with the refresh token.
export async function accessToken() {
  if (!keycloak.authenticated) return null
  try {
    await keycloak.updateToken(30)
    return keycloak.token
  } catch {
    // The Keycloak session has ended: treat the customer as signed out
    keycloak.clearToken()
    return null
  }
}
