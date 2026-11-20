-- 001: the Product API's database and its products table.
-- entrypoint.sh runs each script once and records it in dbo.schema_history.

IF DB_ID('ProductDb') IS NULL
    CREATE DATABASE ProductDb;
GO

USE ProductDb;
GO

-- Which numbered scripts have already run against this database
CREATE TABLE dbo.schema_history (
    script     nvarchar(200) NOT NULL PRIMARY KEY,
    applied_at datetime2     NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

CREATE TABLE dbo.products (
    id          int IDENTITY(1,1) NOT NULL PRIMARY KEY,
    sku         nvarchar(32)      NOT NULL CONSTRAINT UQ_products_sku UNIQUE,
    name        nvarchar(100)     NOT NULL,
    description nvarchar(500)     NOT NULL DEFAULT '',
    price       decimal(10,2)     NOT NULL CONSTRAINT CK_products_price CHECK (price > 0)
);
GO
