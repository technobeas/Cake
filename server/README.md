# Cake Atelier API

Multi-tenant backend foundation for the cake business SaaS described in the root
blueprint documents. It is an Express 5 + PostgreSQL service using Prisma, JWT
access tokens, rotating refresh cookies, tenant-scoped shop context and manual
UPI payment verification.

The React storefront in `../client` is still the localStorage prototype. The API
contracts below are ready for the next integration step.

## Stack

- Node.js 22+ and Express 5 (JavaScript ES modules)
- PostgreSQL 16 (Docker Compose) and Prisma 6
- Zod validation, bcrypt password hashing, JWT access tokens
- Integer paise for every monetary value
- `node:test` for pricing tests, `oxlint` for linting

## Quick start

```bash
cd server
cp .env.example .env
# replace both JWT secrets with: openssl rand -hex 32
docker compose up -d
npm install
npm run db:setup
npm run dev
```

`npm run db:setup` runs the committed migration and the idempotent demo seed.
The API listens on `http://localhost:4000` and exposes `GET /api/v1/health`.

If Docker is unavailable, point `DATABASE_URL` at any PostgreSQL 16+ instance
and run the same `npm run db:setup` command. The sandbox used for development
ran a temporary embedded PostgreSQL process instead of Docker; that helper is
ignored by Git and is not part of the application.

### Demo accounts

The seed creates two isolated shops:

| Shop | Login | Password | Role |
| --- | --- | --- | --- |
| Platform | `admin@cakeatelier.test` | `Platform@12345` | Platform admin |
| The Cake Atelier | `owner@thecakeatelier.test` | `Atelier@12345` | Owner |
| The Cake Atelier | `manager@thecakeatelier.test` | `Manager@12345` | Manager |
| The Cake Atelier | `baker@thecakeatelier.test` | `Baker@12345` | Baker |
| Sweet Layers | `owner@sweetlayers.test` | `Sweet@12345` | Owner |

These credentials are for local development only. Replace them before any
deployment.

## Scripts

```bash
npm run dev          # node --watch src/server.js
npm start            # production entrypoint
npm test             # node:test suite
npm run lint         # oxlint
npm run db:generate  # prisma generate
npm run db:migrate   # prisma migrate dev
npm run db:deploy    # prisma migrate deploy
npm run db:seed      # idempotent demo seed
npm run db:setup     # migrate deploy + seed
npm run db:reset     # destructive local reset
```

## API conventions

- Base path: `/api/v1`
- Shop-scoped routes require `X-Shop-Slug: the-cake-atelier`.
- Admin routes require `Authorization: Bearer <accessToken>` as well as the shop
  slug. A membership is checked on every request; a member of another shop gets
  `403`.
- Access tokens are short-lived. The refresh token is an opaque `HttpOnly`
  cookie scoped to `/api/v1/auth`; call `POST /api/v1/auth/refresh` to rotate it.
- Errors are JSON: `{ "error": { "code": "...", "message": "...", "details": {} } }`.
- Success responses are `{ "data": ... }`; lists add a `meta` pagination object.
- All money is an integer in paise. `70000` means ₹700.

### Auth

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/auth/login` | Email/password login, returns access token and sets refresh cookie |
| POST | `/auth/refresh` | Rotate refresh token and return a new access token |
| POST | `/auth/logout` | Revoke the current refresh token |
| GET | `/auth/me` | User, active memberships and platform-admin flag |

### Platform administration

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/platform/plans` | Active subscription plans |
| GET | `/platform/shops?q=&status=&page=` | List shops with owner and plan |
| POST | `/platform/shops` | Onboard a shop, owner, membership, trial subscription and audit record |

`POST /platform/shops` body:

```json
{
  "name": "New Bakehouse",
  "slug": "new-bakehouse",
  "ownerName": "Asha Rao",
  "ownerEmail": "asha@example.com",
  "ownerPassword": "a-long-password",
  "planCode": "growth",
  "status": "TRIAL",
  "trialDays": 14
}
```

### Public storefront

All routes use `X-Shop-Slug`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/storefront/shop` | Public shop settings, checkout policy and UPI details |
| GET | `/storefront/categories` | Active categories |
| GET | `/storefront/products?page=&limit=&category=&q=&featured=&bestseller=` | Active cakes with images and options |
| GET | `/storefront/products/:slug` | Product detail with option values |
| GET | `/storefront/pickup-days?days=10` | Bookable days and per-window capacity |

Pickup days skip Mondays, start after `preparationLeadDays`, stop at
`maxAdvanceDays`, and calculate remaining capacity from active reservations.

### Checkout and orders

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/checkout/calculate` | Server-priced cart, coupon and advance summary |
| POST | `/checkout/place-order` | Transactional order, payment and pickup reservation |
| POST | `/orders/lookup` | Customer tracking with order code + phone |
| GET | `/orders/:code?phone=` | Same lookup as a GET |
| POST | `/orders/:code/payment-proof` | Submit UTR and optional HTTPS proof link |
| POST | `/orders/:code/balance-payment` | Create/reuse a balance payment and get its UPI URI |

`POST /checkout/calculate` body:

```json
{
  "items": [
    {
      "productId": "product_cuid",
      "quantity": 1,
      "selections": {
        "size_option_id": ["size_value_id"],
        "egg_option_id": ["eggless_value_id"]
      }
    }
  ],
  "couponCode": "SWEET10"
}
```

`POST /checkout/place-order` adds:

```json
{
  "customer": {
    "name": "Asha Rao",
    "phone": "9876511111",
    "email": "asha@example.com"
  },
  "pickup": {
    "date": "2026-11-15",
    "windowId": "pickup_window_id",
    "instructions": "Call on arrival"
  },
  "paymentChoice": "ADVANCE",
  "notes": "Birthday cake"
}
```

Placement re-prices everything from the database, validates required options,
checks the pickup window inside a serializable transaction, enforces capacity,
increments the coupon counter, creates the order and payment, and reserves the
slot. The client never supplies prices. Order and payment status are separate.

`paymentChoice` is `ADVANCE` or `FULL`. The advance is
`max(shop.minAdvancePaise, round(total × shop.advancePercent / 100))`, capped at
the order total. `FULL` is rejected when the shop disables full payment.

### Admin

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/admin/shop` | Any active member |
| PATCH | `/admin/shop` | `shop.manage` (owners) |
| GET | `/admin/orders?status=&paymentStatus=&q=&from=&to=&page=` | `orders.view` |
| GET | `/admin/orders/:code` | `orders.view` |
| PATCH | `/admin/orders/:code/status` | `orders.update_status` |
| GET | `/admin/payments?status=AWAITING_VERIFICATION` | `payments.view` |
| POST | `/admin/payments/:id/approve` | `payments.verify` |
| POST | `/admin/payments/:id/reject` | `payments.verify` |

Order status and payment status are independent. `CONFIRMED` requires a verified
payment; `COMPLETED` requires the order to be fully paid. Cancelling releases the
pickup reservation. Approving a payment writes an immutable ledger entry and
updates `paidPaise`, `balancePaise` and the payment status in one transaction.

### Payment lifecycle

1. Order placement creates a `PENDING` advance or full payment and a `RESERVED`
   pickup reservation. The order starts at `PAYMENT_REVIEW` / `PENDING`.
2. The customer opens the returned UPI URI, pays, then submits the UTR (and an
   optional proof link) through `/orders/:code/payment-proof`.
3. The payment becomes `AWAITING_VERIFICATION`; it appears in the admin queue.
4. Admin approval writes the ledger credit, confirms the reservation and moves
   the order to `CONFIRMED`. A partial advance leaves `PARTIALLY_PAID`.
5. After the advance is verified, `/orders/:code/balance-payment` creates a
   balance payment for `totalPaise - paidPaise`. Submitting and approving it marks
   the order `PAID`, after which an admin can mark it `COMPLETED`.
6. Rejection records the reviewer and reason and returns the order to `PENDING`
   or `PARTIALLY_PAID`, allowing the customer to resubmit proof.

## Data model

The Prisma schema covers shops, plans, subscriptions, staff memberships, refresh
tokens, categories, products/images/options, customer profiles, pickup windows
and reservations, orders/items/status history, payments and ledger entries,
coupons, custom cake requests and quotations, and audit logs.

Key constraints are enforced in the database: unique shop slugs, shop-scoped
product/category slugs, one membership per user per shop, unique order codes,
unique payment references and UTRs, one ledger entry per payment, and unique
pickup reservations per order.

## Tests and verification

```bash
npm test
npm run lint
```

The test suite covers server-side option pricing, required/unavailable options,
coupon caps and expiry, advance calculation and cart totals.

The full API flow was smoke-tested against the seeded database: login, storefront
catalogue, pickup availability, checkout calculation, order placement, advance
proof, admin approval, balance request, balance proof, balance approval and
completion. Platform onboarding and cross-tenant `403` isolation were also
checked.

## Known gaps / next work

- Wire the React storefront to these endpoints; it currently uses localStorage.
- Replace the proof-link field with authenticated file upload (S3/Cloudinary or
  similar) and signed access.
- Add product/category/staff management and custom cake request/quotation
  endpoints (the database schema is ready).
- Enforce plan limits on products, staff and monthly orders; entitlement
  resolution exists but is not yet applied to writes.
- Add notifications (email/WhatsApp/SMS), refunds, delivery pricing and a
  platform/admin UI.
- Add integration tests for capacity races, refresh-token reuse and payment
  idempotency in CI, plus backups and observability for production.
