#!/usr/bin/env bash
# TEST ONLY. Prints a token for a demo user of the store realm (chapter 16),
# for curl and the CI smoke test:
#
#   TOKEN=$(bash scripts/test-token.sh alice)            # access token of alice
#   TOKEN=$(bash scripts/test-token.sh bob)              # access token of bob
#   ID_TOKEN=$(TOKEN_TYPE=id_token bash scripts/test-token.sh alice)
#
# It uses the password grant ("direct access grants") of the realm's smoke-test
# client: the script sends the user's name and password to Keycloak itself. Real
# applications never do that. They send the user to Keycloak's sign-in page
# (authorization code flow with PKCE, as the storefront and the admin site do),
# and the OAuth security best practice (RFC 9700) says the password grant MUST
# NOT be used. That's why only the smoke-test client allows it, and why that
# client must never exist in a real realm.
set -euo pipefail

user=${1:-alice}
# The demo password from keycloak/store-realm.json
password=${PASSWORD:-replaceme}
keycloak=${KEYCLOAK_URL:-http://localhost:8081}
token_type=${TOKEN_TYPE:-access_token}

response=$(curl -sS "$keycloak/realms/store/protocol/openid-connect/token" \
  -d grant_type=password -d client_id=smoke-test -d scope=openid \
  --data-urlencode "username=$user" --data-urlencode "password=$password")

token=$(printf '%s' "$response" | sed -n "s/.*\"$token_type\":\"\([^\"]*\)\".*/\1/p")
if [ -z "$token" ]; then
  echo "no $token_type from Keycloak: $response" >&2
  exit 1
fi
printf '%s\n' "$token"
