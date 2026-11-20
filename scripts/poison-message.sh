#!/usr/bin/env bash
# Publishes one message to the store's events exchange (chapter 17), as if the
# Order API had sent it. By default it is a malformed OrderPlaced event (a
# "poison message"): the notification worker rejects it, and RabbitMQ moves it
# to the dead-letter queue notifications.order-placed.dlq. Start the store first:
#
#   docker compose up -d --build --wait
#   bash scripts/poison-message.sh                  # a message that is not JSON
#   bash scripts/poison-message.sh '{"version":2}'  # any payload you like
#
# Then look at the queues:
#   docker compose exec rabbitmq rabbitmqctl list_queues name messages consumers
#
# It runs rabbitmqadmin inside the rabbitmq container, which talks to the
# management API with the user and password the container was started with,
# so no password appears here.
set -euo pipefail

payload=${1:-'this is not an OrderPlaced event'}

docker compose exec -T rabbitmq sh -c '
  rabbitmqadmin --non-interactive \
    --username "$RABBITMQ_DEFAULT_USER" --password "$RABBITMQ_DEFAULT_PASS" \
    publish message --exchange store.events --routing-key order.placed \
    --properties "{\"content_type\":\"application/json\",\"delivery_mode\":2}" \
    --payload "$1"' sh "$payload"
