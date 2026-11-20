-- 001: the Order API's tables.
-- The postgres image runs the files in /docker-entrypoint-initdb.d once,
-- in name order, the first time the container starts with an empty data volume.

CREATE TABLE orders (
    id          uuid          PRIMARY KEY,
    customer_id varchar(100)  NOT NULL,
    status      varchar(20)   NOT NULL,
    total       numeric(10,2) NOT NULL,
    created_at  timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX ix_orders_customer_id ON orders (customer_id);

-- product_id has no foreign key: products live in the Product API's own
-- database. name and unit_price are a copy taken when the order was placed.
CREATE TABLE order_items (
    order_id   uuid          NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    line_no    int           NOT NULL,
    product_id int           NOT NULL,
    name       varchar(100)  NOT NULL,
    unit_price numeric(10,2) NOT NULL,
    quantity   int           NOT NULL CHECK (quantity BETWEEN 1 AND 100),
    PRIMARY KEY (order_id, line_no)
);
