# Samples

Runnable reference code for the book [Building Microservices with Containers](https://anjikeesari.com/books/microservices/). Each sample was built and run with Docker; use it to compare against your own work. All credentials are demo placeholders (`replaceme`): change them, and never reuse them anywhere real.

| Folder | Chapter | Stack | Build and run | Check |
|--------|---------|-------|---------------|-------|
| [docker-basics](docker-basics) | 3 | nginx | `docker build -t my-nginx . && docker run --rm -p 8080:80 my-nginx` | <http://localhost:8080> |
| [product-api](product-api) | 4, 12, 16 | .NET 10 Web API, EF Core | `docker build -t sample/product-api . && docker run --rm -p 127.0.0.1:8080:8080 sample/product-api` (in memory); with SQL Server: `docker compose up -d --build` | <http://localhost:8080/products> |
| [order-api](order-api) | 5, 12, 14, 16, 17 | Node 24, Express 5, `pg`, `amqplib` | `docker compose up -d --build` (with PostgreSQL and an in-memory Product API); alone, see [below](#order-api-on-its-own) | `curl -X POST localhost:3000/orders -H "Content-Type: application/json" -d '{"items":[{"productId":1,"quantity":2}]}'` |
| [admin](admin) | 6, 14, 15, 16 | .NET 10 MVC | `docker build -t sample/admin . && docker run --rm -p 127.0.0.1:8080:8080 sample/admin` (shows a "Product API is not available" banner on its own) | <http://localhost:8080> |
| [storefront](storefront) | 7, 14, 15, 16 | React 19, Vite, nginx-unprivileged | `docker build -t sample/storefront . && docker run --rm -p 127.0.0.1:8080:8080 sample/storefront` (can't load products on its own) | <http://localhost:8080> |
| [notification-worker](notification-worker) | 17 | Node 24, `amqplib` | Only with the whole store: see [Events](#events) | `docker compose logs notification-worker` |
| [gateway](gateway) | 15 | nginx-unprivileged | Only with the whole store: see [Run the whole system](#run-the-whole-system) | <http://localhost:8080> |
| [sqlserver](sqlserver) | 8 | SQL Server 2022, Product DB | see below | `sqlcmd -S localhost,1433 -U sa -C` |
| [postgresql](postgresql) | 9, 12, 17 | PostgreSQL 17, Order DB | `docker compose up -d --build` | `psql -h localhost -U orders -d orderdb` |
| [keycloak](keycloak) | 10, 16 | Keycloak 26 + PostgreSQL | `docker compose up -d` (Dockerfile variant: see below); the store's realm `store-realm.json` (chapter 16) is used by the whole store only | <http://localhost:8080> (admin / `replaceme`) |
| [drupal](drupal) | 11 | Drupal 11 + PostgreSQL | `docker compose up -d` | <http://localhost:8080> |

Run the samples one at a time: several use host port 8080, and so does the whole store's gateway. To run the whole store together, use the compose file in this folder instead (see [Run the whole system](#run-the-whole-system)).

The folders are the services of the book's online store (see chapter 1). Each API owns its database: `product-api` uses `sqlserver` (Product DB), `order-api` uses `postgresql` (Order DB), and no service reads another's database. Without a connection setting the two APIs keep their data in memory, as in chapters 4 and 5; the `docker-compose.yml` in each API folder runs the API with its database (chapter 12), and `compose.yaml` here runs the whole store (chapter 13). Since chapter 14 the services call each other: the Order API prices orders with the Product API (`PRODUCT_API_URL`, 2-second timeout, `422` for an unknown product, `503` when the Product API can't answer), the admin site reads and adds products through it, and the storefront calls `/api/products/` and `/api/orders/` on its own origin. Since chapter 15 the API gateway (`gateway`, nginx) is the store's only entry point: it routes `/` to the storefront, `/admin` to the admin site (which runs with `PATHBASE=/admin`) and `/api/products`, `/api/orders` to the APIs without the `/api` prefix; with `npm run dev`, `vite.config.js` forwards `/api/` to the gateway. Without `PRODUCT_API_URL`, the Order API answers orders with `503` and the admin site shows a banner. Since chapter 16, Keycloak signs users in (see [Sign-in](#sign-in)); each service requires it only when its auth settings are set, so the single-service runs above still work without Keycloak (the APIs log `Sign-in: OFF`). The two APIs have `/health/live` and `/health/ready` (ready checks the database when there is one); the admin site has `/health/live`. Since chapter 17, placing an order also writes an `OrderPlaced` event to the Order DB's `outbox` table in the same transaction, and the Order API publishes it to RabbitMQ when `RABBITMQ_URL` is set (see [Events](#events)).

## Run the whole system

`compose.yaml` in this folder runs every service of the store, both databases, the API gateway, Keycloak, RabbitMQ and the notification worker together on one network, `store` (chapters 13 to 17). Three ports are published, all on `127.0.0.1` only: the gateway, `8080` (the store is <http://localhost:8080>), Keycloak, `8081`, where browsers sign in, and RabbitMQ's management UI, `15672`.

```bash
cp .env.example .env    # then set your own passwords; compose stops if a value is missing
docker compose up -d --build --wait
docker compose ps       # every service should be (healthy)
```

| Service | Through the gateway |
| --- | --- |
| storefront | <http://localhost:8080/> |
| admin | <http://localhost:8080/admin/> |
| product-api | <http://localhost:8080/api/products/> |
| order-api | `TOKEN=$(bash scripts/test-token.sh alice)`, then `curl -X POST localhost:8080/api/orders/ -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"items":[{"productId":1,"quantity":2}]}'` |
| keycloak | <http://localhost:8081> (admin console: `admin` and `KEYCLOAK_ADMIN_PASSWORD` from `.env`; realm `store`) |
| rabbitmq | <http://localhost:15672> (management UI: `store` and `RABBITMQ_PASSWORD` from `.env`) |

The gateway (`gateway/nginx.conf`) forwards `Host`, `X-Forwarded-For`, `X-Forwarded-Proto`, `Authorization` and `traceparent`, keeps a valid `X-Request-Id` or creates one, answers `/healthz` itself, returns JSON problem details for its own `502`/`504` and for unknown `/api/` paths, and limits `/api/orders` to 2 requests per second per client with a burst of 5 (`429` beyond). The `/admin` location has 16 KB header buffers for the sign-in cookie (chapter 16). `bash scripts/demo-order.sh` places an order through the gateway as `alice`, with its own `X-Request-Id`; `docker compose logs gateway order-api product-api | grep <id>` shows the request in all three.

`docker compose logs -f <service>` follows a service's log. `docker compose down` stops the store and keeps the data; `docker compose down -v` also deletes the database volumes, so the next start runs the database scripts again.

| Problem | Fix |
| --- | --- |
| `required variable ... is missing a value` | Copy `.env.example` to `.env` in this folder |
| `port is already allocated` on 8080 | Another container or program uses the port, often a single-service sample; stop it (`docker ps` lists containers) |
| `product-db` slow to become healthy | Normal on the first start: SQL Server needs 10-30 seconds, plus the scripts |
| `product-db` stops with a password policy error | The `MSSQL_SA_PASSWORD` in `.env` is too weak; see [Passwords](#passwords) |
| `product-db` stops or `--wait` fails, no password error | Out of memory: SQL Server needs about 2 GB; raise Docker's memory limit |
| APIs can't log in after you changed a password in `.env` | The databases keep the password from their first start; restore it, or `docker compose down -v` (deletes the data) |
| `401` from an API with a token | See the reason in the `WWW-Authenticate` header or the API's log; test tokens expire after 30 seconds |
| Changes to `keycloak/store-realm.json` have no effect | Keycloak imports the realm only when it doesn't exist yet: `docker compose down -v` (deletes all data), then start again |
| `502` on `/admin/signin-oidc` | The gateway's `/admin` header buffers are missing (`upstream sent too big header` in its log) |
| `relation "outbox" does not exist`, orders answer `500` | The Order DB volume is older than `postgresql/scripts/003-outbox.sql`: run the script once (`docker compose exec -T order-db psql -U orders -d orderdb < postgresql/scripts/003-outbox.sql`) or `docker compose down -v` |
| `rabbitmq` unhealthy on the first start, `.erlang.cookie: eacces` in its log | Keep the health check from `compose.yaml`: it pings only after RabbitMQ has created its Erlang cookie (a root-owned cookie stops RabbitMQ's first start) |

## Events

Since chapter 17 the Order API publishes an `OrderPlaced` event for every order, and `notification-worker` consumes it.

| Item | Value |
| --- | --- |
| Broker | `rabbitmq:4-management`, user `store` with `RABBITMQ_PASSWORD` from `.env` (set on the first start only), `hostname: rabbitmq` so the data survives a recreated container; AMQP `5672` on the `store` network only |
| Outbox | `POST /orders` writes the order, its items and the event to the `outbox` table in one transaction; a loop in the Order API publishes up to 20 rows a second (`FOR UPDATE SKIP LOCKED`), persistent and mandatory, with publisher confirms, then sets `published_at`. RabbitMQ down: orders still succeed, the loop retries with backoff (1 to 10 s). `GET /health/outbox` (inside the network) shows the unpublished count; `/health/ready` doesn't depend on RabbitMQ |
| Routing | Topic exchange `store.events`, routing key `order.placed`, queue `notifications.order-placed` with `x-dead-letter-exchange: notifications.dlx`, dead-letter queue `notifications.order-placed.dlq`; the worker declares them |
| Worker | Manual acks, `prefetch(10)`, skips duplicate `eventId`s (in memory, last 1,000, lost on restart: demo only), retries a failure 3 times (1, 2, 4 s), then dead-letters it; malformed messages go to the DLQ at once. Logs one JSON line `email sent to <email> for order <id>` per event; health on `3001` (ready = consuming). Never reads the Order DB |

```bash
docker compose logs -f notification-worker                       # the confirmations
docker compose exec rabbitmq rabbitmqctl list_queues name messages consumers
bash scripts/poison-message.sh                                   # a malformed message, ends in the DLQ
docker compose exec order-api wget -qO- http://127.0.0.1:3000/health/outbox
```

## Sign-in

Keycloak (`quay.io/keycloak/keycloak:26.4`, chapter 16) imports the realm `store` from `keycloak/store-realm.json` on its first start (`start-dev --import-realm`). `KC_HOSTNAME=http://localhost:8081` with `KC_HOSTNAME_BACKCHANNEL_DYNAMIC=true` makes the issuer `http://localhost:8081/realms/store` for browsers and containers alike, while containers fetch keys and tokens from `http://keycloak:8080`.

| Client or user | What it is |
| --- | --- |
| `storefront` | Public client, authorization code flow + PKCE (`keycloak-js`), exact redirect URIs on `localhost:8080` and `localhost:5173` |
| `admin` | Confidential client (secret `ADMIN_CLIENT_SECRET` from `.env`), authorization code flow + PKCE (ASP.NET Core OpenID Connect); only the realm role `admin` gets in |
| `smoke-test` | **Test only**: password grant, 30-second tokens, for `scripts/test-token.sh` and CI. Never in a real realm |
| `alice` / `bob` | Demo users with the roles `customer` / `admin`, password `replaceme`. Demo only |

`product-api` requires a token with the role `admin` for `POST`, `PUT` and `DELETE`; `order-api` requires a token for every `/orders` route, takes the customer from the token's `sub`, and shows customers only their own orders (admins see any order by id). Both check signature, issuer, audience (`product-api`, `order-api`) and expiry. `bash scripts/test-token.sh alice` prints an access token for `curl`.

## Order API on its own

The Order API needs the Product API to price orders (chapter 14). To run the two images without compose:

```bash
docker network create order-lab
docker run -d --name product-api --network order-lab sample/product-api
docker run -d --name order-api --network order-lab -p 127.0.0.1:3000:3000 -e PRODUCT_API_URL=http://product-api:8080 sample/order-api
# when done
docker rm -f order-api product-api && docker network rm order-lab
```

## Passwords

No image contains a password. Each one reaches the container when it starts, from `docker run -e` or from compose, which reads a `.env` file next to the compose file:

```bash
cp .env.example .env    # then edit .env; it is git-ignored, never commit it
docker compose up -d --build
```

Without a `.env`, the compose files in the service folders fall back to the placeholder in `.env.example`, while `compose.yaml` for the whole store stops with a message. SQL Server rejects weak passwords, so its value must have at least 8 characters from three of: uppercase, lowercase, digits, symbols (`Replaceme-1a` style); otherwise the database stops at start-up with a password policy error.

## Database scripts

Schemas and seed data are numbered SQL scripts (`001-schema.sql`, `002-seed.sql`, and for the Order DB `003-outbox.sql`) in `sqlserver/scripts` and `postgresql/scripts`. PostgreSQL runs them from `/docker-entrypoint-initdb.d` on the first start with an empty volume. The SQL Server image runs them from `entrypoint.sh`, which waits for the server, runs each script once and records it in `ProductDb.dbo.schema_history`, so restarts skip scripts that already ran. `samples/.gitattributes` keeps `*.sh` files at LF line endings, which Linux containers need.

## SQL Server

```bash
cd sqlserver
docker build -t sample/sqlserver .
docker run -d --name sqlserver -p 127.0.0.1:1433:1433 -e ACCEPT_EULA=Y -e MSSQL_SA_PASSWORD='<your-password>' -v sqlserver-data:/var/opt/mssql sample/sqlserver
```

The container takes about 30 seconds to start the first time; `docker logs sqlserver` shows `entrypoint: database is ready` when the scripts have run. SQL Server needs about 2 GB of memory.

## Keycloak Dockerfile

The compose file is the quickest route. To try the chapter's Dockerfile instead, pass the database settings at run time:

```bash
cd keycloak
docker build -t sample/keycloak .
docker network create keycloak-net
docker run -d --rm --name keycloak-db --network keycloak-net -e POSTGRES_DB=keycloak -e POSTGRES_USER=keycloak -e POSTGRES_PASSWORD=replaceme postgres:17
docker run --rm -p 8080:8080 --network keycloak-net -e KC_DB_URL=jdbc:postgresql://keycloak-db:5432/keycloak -e KC_DB_USERNAME=keycloak -e KC_DB_PASSWORD=replaceme -e KC_BOOTSTRAP_ADMIN_USERNAME=admin -e KC_BOOTSTRAP_ADMIN_PASSWORD=replaceme sample/keycloak
```

## Overriding passwords for compose samples

Use a `.env` file (see [Passwords](#passwords)), or set the variable for one command:

```bash
POSTGRES_PASSWORD='<your-password>' docker compose up -d
```

## Versions

Tested on 2026-11-01 with Docker 29. Base images are pinned to major versions (`dotnet:10.0`, `node:24`, `mssql/server:2022-latest`, `postgres:17`, `keycloak:26.4`, `rabbitmq:4-management`, `drupal:11`); the storefront and the gateway run on `nginxinc/nginx-unprivileged:alpine`.

## Licensing

The sample code is part of the book and covered by the repository [LICENSE](https://github.com/akeesari/microservices-samples/blob/main/LICENSE). Files generated by third-party templates (ASP.NET Core and Vite templates, Bootstrap, jQuery) keep their original licenses.
