#!/usr/bin/env bash
# Places one order through the store's API gateway (chapters 14 and 15):
# shows the product the Order API will ask for, places an order for two of it
# with your own request id, and prints the order. Since chapter 16 the order is
# placed as the demo customer alice, with an access token from the TEST ONLY
# script scripts/test-token.sh (or your own token in $TOKEN). Start the store first:
#
#   docker compose up -d --build --wait
#   bash scripts/demo-order.sh         # product 1, quantity 2
#   bash scripts/demo-order.sh 3 1     # product 3, quantity 1
#
# Then find the request id in the logs of the gateway and both services:
#   docker compose logs gateway order-api product-api | grep <request id>
set -euo pipefail

store=${STORE_URL:-http://localhost:8080}
product_id=${1:-1}
quantity=${2:-2}
request_id="demo-$(date +%s)"
token=${TOKEN:-$(bash "$(dirname "$0")/test-token.sh" alice)}

echo "Product API: GET /api/products/$product_id"
curl -sS -w '\n' "$store/api/products/$product_id"

echo
echo "Order API: POST /api/orders/ (X-Request-Id: $request_id)"
curl -sS -w '\nHTTP %{http_code}\n' -X POST "$store/api/orders/" \
  -H "Content-Type: application/json" \
  -H "X-Request-Id: $request_id"   -H "Authorization: Bearer $token" \
  -d "{\"items\":[{\"productId\":$product_id,\"quantity\":$quantity}]}"
