-- 002: the five products the store starts with.

USE ProductDb;
GO

INSERT INTO dbo.products (sku, name, description, price) VALUES
    ('MUG-001', 'Coffee mug',   'Ceramic mug, 350 ml.',                9.99),
    ('TEE-001', 'T-shirt',      'Cotton T-shirt with the store logo.', 19.99),
    ('CAP-001', 'Baseball cap', 'Adjustable cotton cap, one size.',    14.50),
    ('BAG-001', 'Tote bag',     'Reusable canvas tote bag.',           12.00),
    ('BTL-001', 'Water bottle', 'Stainless steel bottle, 500 ml.',     24.95);
GO
