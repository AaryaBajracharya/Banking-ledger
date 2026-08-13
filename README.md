# BACKEND-LEDGER

A Node.js/Express backend implementing a **double-entry bookkeeping ledger system** with JWT authentication, idempotent transactions, and PostgreSQL persistence via Sequelize.

Every account balance is derived live from an immutable ledger of CREDIT/DEBIT entries rather than stored as a mutable field — the ledger is the single source of truth.

## Features

- **Double-entry ledger** — every transaction writes a paired `DEBIT`/`CREDIT` entry to an append-only `ledgers` table. Ledger rows cannot be updated or deleted (enforced via Sequelize hooks).
- **Live balance calculation** — `Account.getBalance()` computes balance on demand as `SUM(CREDIT) - SUM(DEBIT)`, aggregated in Postgres rather than in application code.
- **Idempotent transactions** — every transaction request requires an `idempotencyKey`. Duplicate keys short-circuit and return the original result instead of double-processing.
- **Atomic transfers** — each transaction (the transaction record + both ledger entries) is wrapped in a single Sequelize managed transaction, so a failure rolls back everything.
- **JWT authentication with token blacklisting** — logout blacklists the JWT so it can no longer be used, with an hourly cron job (`node-cron`) purging expired blacklist entries.
- **System-user–gated initial funding** — new accounts are funded via a dedicated endpoint restricted to a system user, itself funded from nowhere (the origin of money in the ledger).
- **Password hashing** — bcrypt hashing via `beforeCreate`/`beforeUpdate` model hooks; password excluded from default query scope.
- **Notification emails** — registration and transaction events are published to RabbitMQ and delivered by a separate Nodemailer/Gmail OAuth2 worker.

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js (ES Modules) |
| Framework | Express 5 |
| ORM | Sequelize 6 |
| Database | PostgreSQL |
| Cache / queue | Redis, RabbitMQ |
| Auth | JSON Web Tokens (`jsonwebtoken`), `bcryptjs` |
| Scheduled jobs | `node-cron` |
| Email | `nodemailer` (Gmail OAuth2) |

## Architecture

Notifications are event-driven. Controllers publish notification events to RabbitMQ, the notification worker consumes those events, and the worker sends the actual email through Nodemailer. That keeps email delivery outside the request/response path and makes the API resilient if mail delivery is slow or temporarily unavailable.

## Project Structure

```
BACKEND-LEDGER/
├── server.js                       # entrypoint: DB connect, sync, start server + cron job
├── src/
│   ├── app.js                      # Express app setup, route mounting
│   ├── config/
│   │   ├── db.config.js
│   │   ├── queueConnection.config.js
│   │   ├── rabbitmq.config.js
│   │   ├── redis.config.js
│   │   └── token.config.js
│   ├── controllers/
│   │   ├── account.controller.js
│   │   ├── auth.controller.js
│   │   └── transaction.controller.js
│   ├── errors/
│   │   ├── AppError.js
│   │   ├── BadRequestError.js
│   │   ├── ConflictError.js
│   │   ├── ForbiddenError.js
│   │   ├── InternalServerError.js
│   │   ├── NotFoundError.js
│   │   ├── TooManyRequestsError.js
│   │   ├── UnauthorizedError.js
│   │   ├── UnprocessableEntityError.js
│   │   └── ValidationError.js
│   ├── middlewares/
│   │   ├── auth.middleware.js
│   │   ├── error.middleware.js
│   │   └── rateLimiter.middleware.js
│   ├── models/
│   │   ├── account.model.js
│   │   ├── blacklist.model.js
│   │   ├── ledger.model.js
│   │   ├── refreshToken.model.js
│   │   ├── transaction.model.js
│   │   └── user.model.js
│   ├── routes/
│   │   ├── account.routes.js
│   │   ├── auth.routes.js
│   │   └── transaction.routes.js
│   ├── services/
│   │   ├── email.service.js
│   │   ├── notification.service.js
│   │   ├── rateLimit.service.js
│   │   └── tokenCache.service.js
│   └── workers/
│       └── notification.worker.js
└── package.json
```

## Getting Started

### Prerequisites

- Node.js 20+
- PostgreSQL (running locally or accessible remotely)
- Redis and RabbitMQ if you are not using Docker Compose

### Installation

```bash
git clone https://github.com/AaryaBajracharya/BACKEND-LEDGER.git
cd BACKEND-LEDGER
npm install
```

### Environment variables

Create a `.env` file in the project root:

```env
# Server
PORT=3000

# Database
DB_NAME=your_db_name
DB_USER=your_db_user
DB_PASSWORD=your_db_password
DB_HOST=localhost
DB_PORT=5432

# Auth
JWT_SECRET=your_jwt_secret
REFRESH_TOKEN_SECRET=your_refresh_token_secret

# Queue / cache
REDIS_URL=redis://localhost:6379
RABBITMQ_URL=amqp://localhost:5672

# Email (Gmail OAuth2 — optional, but delivery requires these values)
EMAIL_USER=your_gmail_address
CLIENT_ID=your_oauth_client_id
CLIENT_SECRET=your_oauth_client_secret
REFRESH_TOKEN=your_oauth_refresh_token
```

`DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`, `JWT_SECRET`, and `REFRESH_TOKEN_SECRET` are required — the app throws on startup if any are missing. `REDIS_URL` and `RABBITMQ_URL` are also required when you use the queue-backed cache and notification worker.

### Run

```bash
npm run dev     # nodemon, auto-restart
npm start        # plain node
npm run worker   # notification worker
```

For a local containerized setup, `docker compose up --build` starts the API, PostgreSQL, Redis, RabbitMQ, and the notification worker.

On startup the app connects to Postgres and runs `sequelize.sync({ alter: true })`, which creates/updates tables to match the models automatically.

### Seeding a system user

Deposits (`/api/transaction/system/initial-funds`) require a `User` row with `systemUser: true` and an associated `Account`. This isn't created automatically — insert one manually (e.g. via a seed script or direct SQL) before testing deposits.

## API Overview

All routes are prefixed with `/api`. The table below reflects the current route files in `src/routes/`.

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | — | Register a new user |
| POST | `/api/auth/login` | — | Log in, receive JWT |
| POST | `/api/auth/refresh` | Refresh token | Exchange a refresh token for a new access token |
| POST | `/api/auth/logout` | JWT | Log out, blacklist token |
| POST | `/api/account` | JWT | Create an account for the logged-in user |
| GET | `/api/account` | JWT | List the logged-in user's accounts |
| GET | `/api/account/balance/:accountId` | JWT | Get live balance for an account |
| POST | `/api/transaction` | JWT | Transfer funds between two accounts |
| POST | `/api/transaction/system/initial-funds` | System user JWT | Deposit funds into an account from the system account |

## Notes

- Balances are **never** stored — they're always recalculated from the ledger via `SUM(CREDIT) - SUM(DEBIT)`, which keeps the account's balance mathematically consistent with its transaction history at all times.
- Ledger rows are immutable by design: `beforeUpdate`/`beforeDestroy`/`beforeBulkUpdate`/`beforeBulkDestroy`/`beforeUpsert` hooks throw if modification is attempted.
- Idempotency keys are enforced at the database level via `unique: true` on both `Transaction.idempotencyKey` and `Ledger.idempotencyKey`.

## License

ISC
