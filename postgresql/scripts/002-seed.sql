-- 002: one example order, so a new database has something to show.
-- gen_random_uuid() gives it a fresh id on every new database.

WITH new_order AS (
    INSERT INTO orders (id, customer_id, status, total)
    VALUES (gen_random_uuid(), 'anonymous', 'Placed', 34.48)
    RETURNING id
)
INSERT INTO order_items (order_id, line_no, product_id, name, unit_price, quantity)
SELECT id, 1, 1, 'Coffee mug', 9.99, 2 FROM new_order
UNION ALL
SELECT id, 2, 3, 'Baseball cap', 14.50, 1 FROM new_order;
