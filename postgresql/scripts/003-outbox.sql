-- 003: the outbox for the Order API's events (chapter 17).
-- POST /orders writes the order, its items and one OrderPlaced row here in the
-- same transaction. A loop in the Order API publishes unpublished rows to
-- RabbitMQ and then sets published_at.

CREATE TABLE outbox (
    id           uuid         PRIMARY KEY,  -- the event's eventId
    type         varchar(100) NOT NULL,     -- for example OrderPlaced
    payload      jsonb        NOT NULL,     -- the event as it is published
    created_at   timestamptz  NOT NULL DEFAULT now(),
    published_at timestamptz  NULL         -- NULL until RabbitMQ has confirmed it
);

-- The publisher looks only for unpublished rows, oldest first
CREATE INDEX ix_outbox_unpublished ON outbox (created_at) WHERE published_at IS NULL;
