# Cake Atelier API

Multi-tenant backend foundation for the cake business SaaS described in the root
blueprint documents. It is an Express 5 + PostgreSQL service using Prisma, JWT
access tokens, rotating refresh cookies, tenant-scoped shop context and manual
UPI payment verification.

The React client in `../client` consumes these contracts for the storefront, the
bakery studio desk and the platform console.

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
| The Cake Atelier (customer) | `customer@thecakeatelier.test` | `Atelier@12345` | Customer account |

These credentials are for local development only. Replace them before any
deployment.

## Scripts

```bash
npm run dev          # node --watch src/server.js
npm start            # production entrypoint
npm test             # unit tests; API isolation tests skip without TEST_DATABASE_URL
npm run test:api     # tenant/platform API checks (needs TEST_DATABASE_URL)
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
- Access tokens are short-lived. Staff refresh tokens use the `HttpOnly`
  `atelier_refresh` cookie scoped to `/api/v1/auth`; customer refresh tokens use a
  separate `atelier_customer_refresh` cookie scoped to `/api/v1/auth/customer`, so
  a storefront session and a studio session can coexist in one browser.
- Customer routes require `Authorization: Bearer <customerAccessToken>` plus the
  shop slug. A valid staff token has no customer profile here and gets `403`.
- Errors are JSON: `{ "error": { "code": "...", "message": "...", "details": {} } }`.
- Success responses are `{ "data": ... }`; lists add a `meta` pagination object.
- All money is an integer in paise. `70000` means ₹700.

### Auth

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/auth/login` | Email/password login, returns access token and sets refresh cookie |
| POST | `/auth/refresh` | Rotate refresh token and return a new access token |
| POST | `/auth/logout` | Revoke the current refresh token |
| GET | `/auth/me` | User, active memberships, effective permissions and platform-admin flag |
| GET | `/auth/sessions` | Active sessions for the signed-in account, with the current one flagged |
| POST | `/auth/sessions/:id/revoke` | Revoke one of your own sessions |
| POST | `/auth/sessions/revoke-others` | Keep this device signed in and revoke the rest |
| POST | `/auth/forgot-password` | Staff reset request (always answers generically) |
| POST | `/auth/reset-password` | Consume a single-use reset token and revoke every session |

`POST /auth/login` accepts `{ "email", "password", "rememberMe": true }`. A normal
studio session expires after `SESSION_TTL_HOURS` (12 by default); remember-me keeps
the long `REFRESH_TOKEN_TTL_DAYS` window (30 days). Account deactivation, a password
reset or a revoked session invalidates the refresh cookie immediately.

### Staff access, roles and sessions

Roles are a baseline and individual grants can widen them per membership. The
catalogue in `src/lib/staffPermissions.js` is shared by validation, the staff
console and every `shopMember()` guard, so a permission cannot exist only in the
UI.

| Role | Default scope |
| --- | --- |
| `OWNER` | Everything, including the team, settings and billing |
| `MANAGER` | Orders, payments, catalogue, customers, custom cakes, delivery, inventory view, recipes view, expenses view, coupons, birthdays, reports, team view |
| `ORDER_MANAGER` | Orders, payments, customers view, delivery view |
| `BAKER` | Orders view, kitchen board and kitchen updates, inventory view |
| `INVENTORY_MANAGER` | Inventory, recipes and kitchen view |
| `MARKETING` | Coupons, birthdays, customers view and reports |

Permissions are grouped by area: `orders.*`, `payments.*`, `kitchen.*`,
`products.*`, `customers.*`, `custom_cakes.*`, `delivery.*`, `inventory.*`,
`recipes.*`, `expenses.*`, `coupons.*`, `birthdays.*`, `reports.view`,
`settings.manage`, `staff.view` and `staff.manage`. Mutating routes require the
specific permission; hiding a menu item is never the protection.

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/admin/staff` | `staff.view` (members, role catalogue, effective grants) |
| POST | `/admin/staff` | `staff.manage` (also enforces the plan staff limit) |
| PATCH | `/admin/staff/:membershipId` | `staff.manage` (name, phone, role, permissions, `isActive`) |
| POST | `/admin/staff/:membershipId/password-reset` | `staff.manage` |
| GET | `/admin/staff/:membershipId/sessions` | `staff.manage` |
| POST | `/admin/staff/:membershipId/sessions/revoke` | `staff.manage` |

Only an owner can create another owner or edit an owner row, and nobody can change
their own role, pause their own account or remove the last active owner. Pausing a
membership revokes its refresh tokens and, when no other active membership remains,
deactivates the user account. Every create, role/permission change, activation
change, reset link and session revocation appends an audit entry.

Reset tokens are stored hashed, valid for one hour and single-use. No mail provider
is wired yet, so outside production the reset response includes `resetToken` and the
console shows a direct link (Phase 17 replaces this with delivery).

| Variable | Default | Purpose |
| --- | --- | --- |
| `SESSION_TTL_HOURS` | `12` | Lifetime of a normal (non-remembered) studio session |
| `REFRESH_TOKEN_TTL_DAYS` | `30` | Lifetime of a remember-me session |
| `ACCESS_TOKEN_TTL` | `15m` | Access-token lifetime before a refresh |

### Customer accounts, loyalty and referrals

All customer routes are shop-scoped. Auth routes live under `/auth/customer` and
the account routes under `/customer`.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/auth/customer/firebase` | Verify a Firebase Google ID token, create or link the customer account, and start a session |
| POST | `/auth/customer/refresh` | Rotate the customer refresh cookie |
| POST | `/auth/customer/logout` | Revoke the customer session |
| GET | `/auth/customer/session-check` | Check whether a refresh session cookie exists |
| GET/PATCH | `/customer/profile` | Account dashboard (profile, loyalty, consents, addresses, referral) and profile edits |
| GET | `/customer/orders?page=&limit=` | The signed-in customer's order history |
| GET/POST | `/customer/addresses` | Address book (max 10, one default) |
| PATCH/DELETE | `/customer/addresses/:id` | Edit or remove an address |
| POST | `/customer/addresses/:id/default` | Make an address the default |
| GET/PUT | `/customer/consents` | Consent history and per-type updates |
| GET | `/customer/loyalty?page=&limit=` | Balance, lifetime totals, shop rules and the points ledger |
| GET | `/customer/referrals` | Referral code, invited friends and rewarded points |
| POST | `/customer/referrals/apply` | Attach a referral code before the first completed order |
| POST | `/customer/deletion-request` | Lock the account and open a deletion request |

`POST /auth/customer/firebase` body:

```json
{ "idToken": "<Firebase ID token from Google sign-in>" }
```

Set `FIREBASE_PROJECT_ID` on the server (and optionally
`FIREBASE_SERVICE_ACCOUNT_JSON`). The web app needs `VITE_FIREBASE_API_KEY`,
`VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` and
`VITE_FIREBASE_APP_ID`. New Google accounts get a customer profile immediately;
existing guest profiles are linked by email. Checkout and custom cake requests
require a signed-in customer account and save the phone number on that profile.
Consent rows are append-only: every change writes a new row with the policy
version, source and timestamp, and the latest row per type is the current state.
Terms, privacy and order-update consent are required and cannot be revoked;
marketing, birthday and push consent can be toggled at any time.

### Loyalty ledger

`settings.loyalty` on the shop overrides the defaults, all of which are visible in
the API responses:

```json
{
  "enabled": true,
  "signupPoints": 25,
  "dailyLoginPoints": 2,
  "pointsPerHundredRupees": 1,
  "referralPoints": 100,
  "redemptionPointValuePaise": 50,
  "minRedeemPoints": 100,
  "maxRedeemPointsPerOrder": 1000,
  "minOrderPaiseForRedemption": 30000
}
```

`loyalty_transactions` is append-only. Every movement carries a signed point
value, the resulting balance and a `referenceKey` (`signup`, `login:2026-11-11`,
`order:<id>`, `referral:<id>`, `redeem:<id>`, `redeem-return:<id>`) that is unique
per account, so retries and replays can never double-award or double-spend.

Points are earned on completion, never on placement: an order must be fully paid
and moved to `COMPLETED` by an admin. Points are `floor((total − loyalty
discount) / ₹100) × pointsPerHundredRupees`. Redeeming is validated against the
shop rules and capped at the merchandise value (delivery fees are never
discounted); the debit is written inside the order transaction, and cancelling an
order returns the redeemed points as a `REVERSAL` entry.

Referrals are pending until the referred customer completes their first order;
the referrer and the referred customer then each receive `referralPoints` in
the same transaction. Referral codes can only be attached before that first
completed order. Google sign-in accepts the code as `referralCode` (or the
`referral`, `ref` and `code` aliases); a bad or already-used code never blocks
sign-in. Customer sessions created by Google sign-in stay signed in for the
30-day refresh window (`REFRESH_TOKEN_TTL_DAYS`).

Checkout accepts `redeemPoints` on both `/checkout/calculate` and
`/checkout/place-order`, and returns a `loyalty` block with the available points,
the points applied and the resulting discount. Redeeming without a signed-in
customer returns `400 CUSTOMER_SIGNIN_REQUIRED`.

A deletion request sets `deletionRequestedAt`, revokes every refresh token and
locks sign-in with `403 ACCOUNT_PENDING_DELETION`. Order and payment records are
retained for tax and accounting; processing the request from the admin Customers
screen anonymises the profile and login, clears addresses and loyalty points,
revokes optional consent and closes the account.

### Platform administration

Every route requires `Authorization: Bearer <accessToken>` for a platform
administrator. `SUPPORT` can read shops, domains and the audit trail; `ADMIN`
can also create and edit shops and verify domains; only `OWNER` can manage the
platform team. The platform console lives at `/platform` in the client; billing
sits at `/platform/billing` and is documented under
[Subscription billing and commission](#subscription-billing-and-commission).

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/platform/overview` | Dashboard: shop counts, MRR/ARR, orders, collections, dues and attention lists |
| GET | `/platform/plans` | Active subscription plans |
| GET | `/platform/summary` | Shop counts by status, custom domains and onboarding |
| GET | `/platform/shops?q=&status=&domain=&page=` | List shops with owner and plan |
| GET | `/platform/shops/:shopId` | Tenant profile, owner, subscription and counts |
| POST | `/platform/shops` | Onboard a shop, owner, membership, trial subscription and audit record |
| PATCH | `/platform/shops/:shopId` | Update profile, domains, status and owner |
| GET | `/platform/shops/:shopId/domain` | Custom domain and its DNS `TXT` verification record |
| POST | `/platform/shops/:shopId/domain/verify` | Check DNS and mark the custom domain verified |
| GET | `/platform/activity?q=&action=&shopId=&page=` | Append-only platform audit trail |
| GET | `/platform/team` | Platform administrators and roles (owner/admin) |
| POST | `/platform/team` | Add a platform administrator (owner only) |
| PATCH | `/platform/team/:userId` | Change role, deactivate or reset a password (owner only) |

`GET /platform/overview` powers the console landing page. Every figure comes from
the same rows billing uses, so the dashboard cannot disagree with the invoice
list or the commission ledger:

- MRR is the monthly plan price of each bakery's newest live subscription, with
  `ACTIVE` and `PAST_DUE` counted as revenue and `TRIALING` reported as pipeline.
  ARR is MRR × 12 and is never booked revenue.
- Orders are counted from the order table, and order value excludes cancelled and
  refunded orders.
- Collections count verified invoice payments only, with the current month split
  out.
- Dues are the live outstanding balance of open invoices; overdue dues use the
  invoice due date. Paid and voided invoices never contribute.
- Commission is net of reversals, with pending and collected split by ledger
  status.
- The six-month series, overdue invoices and renewals inside seven days come
  from the same append-only sources as `GET /platform/billing/summary`.

Custom domains verify through DNS: publish a `TXT` record at
`_atelier-verify.<domain>` whose value is the `atelier-verify=<token>` string
returned by the domain endpoint, then call the verify route. Verification is
never granted by an unmatched record, and changing the domain resets it. A
manual override stays available on `PATCH /platform/shops/:shopId` for DNS that
is managed outside the platform. Platform team changes, domain changes and
status changes are all appended to the audit log.

`POST /platform/shops` accepts an optional `slug`, `subdomain`, `customDomain`,
`phone`, `email`, `logoUrl` and `ownerPhone`; when `slug` is omitted it is
derived from the bakery name, and the subdomain defaults to the slug. `GET`,
`POST` and `PATCH` responses include `domainVerification` for the custom domain.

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
| GET | `/storefront/shop` | Public profile, hours, holidays, checkout policy and UPI details |
| GET | `/storefront/categories` | Active categories |
| GET | `/storefront/products?page=&limit=&category=&q=&featured=&bestseller=` | Published, in-season cakes with images, options, availability and price range |
| GET | `/storefront/products/:slug` | Product detail with option values (sold-out cakes included, out-of-season cakes 404) |
| GET | `/storefront/pickup-days?days=10` | Bookable days and per-window capacity |
| GET | `/storefront/delivery-options?pincode=411001&days=10` | Zone serviceability, fee and bookable delivery days |

Pickup and delivery days follow the shop's configured `workingDays` (Monday rest
by default), skip `ShopHoliday` dates, start after `preparationLeadDays`, stop at
`maxAdvanceDays`, and calculate remaining pickup capacity from active
reservations. A shop in `PICKUP_ONLY` or `DELIVERY_ONLY` mode hides the other
option on the storefront and rejects it at checkout.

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
slot. The client never supplies prices or discounts; the storefront posts to
`/checkout/calculate` on every cart change and shows the server quote, and
placement recomputes it before charging. Order and payment status are separate.

`paymentChoice` is `ADVANCE` or `FULL`. The advance is
`max(shop.minAdvancePaise, round(total × shop.advancePercent / 100))`, capped at
the order total. `FULL` is rejected when the shop disables full payment.

### Pickup windows, capacity and the booking calendar

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/admin/pickup/windows` | `pickup.view` (windows plus capacity summary) |
| POST | `/admin/pickup/windows` | `pickup.manage` |
| PATCH | `/admin/pickup/windows/:id` | `pickup.manage` |
| DELETE | `/admin/pickup/windows/:id` | `pickup.manage` |
| GET | `/admin/pickup/dates/:date` | `pickup.view` (one date with overrides and live counts) |
| PUT | `/admin/pickup/dates/:date` | `pickup.manage` (`{ slots: [{ windowId, capacity, isActive }] }`) |
| GET | `/admin/pickup/policy` | `pickup.view` |
| PATCH | `/admin/pickup/policy` | `pickup.manage` (`{ pickupHoldMinutes, pickupDailyCapacity, deliveryDailyCapacity }`) |
| GET | `/admin/pickup/blocked-dates?from=` | `pickup.view` |
| POST | `/admin/pickup/blocked-dates` | `pickup.manage` (`{ date, label? }`) |
| DELETE | `/admin/pickup/blocked-dates/:id` | `pickup.manage` |
| GET | `/admin/pickup/calendar?view=day\|week\|month&date=` | `pickup.view` |

The studio manages recurring windows (name, start/end minute, capacity, active
and position), a per-date override for any window (change its capacity or close
it for that date), and whole-day blocked dates that also apply to custom cake
pickups. `pickupDailyCapacity` adds an optional day-level ceiling across every
window; leave it `null` for no cap. Preparation lead time and the maximum
advance-booking window remain in `/admin/shop` and are enforced by the shared
availability code, so the calendar and checkout always agree.

Capacity is validated, not just displayed. `assertPickupCapacity` releases
expired holds, loads the window with `SELECT … FOR UPDATE` inside the checkout's
serializable transaction, applies the date override, and counts only `RESERVED`
and `CONFIRMED` reservations before writing a new one. Concurrent checkouts for
the same window therefore serialise on the window row and cannot oversell; a
unique reservation per order and a serializable retry (`P2034`) protect the
order write. The same guard is called by custom-cake conversion, and approvals
re-check it when a hold has expired.

**Unpaid-order hold policy.** Placing an order creates a `RESERVED` reservation
with `expiresAt = now + pickupHoldMinutes` (default 30, 5–1440 allowed). The hold
is renewed for one more policy window when payment proof is submitted, so the
studio's review time is bounded. Approving the payment marks the reservation
`CONFIRMED` and clears the expiry; if the hold had already expired, approval
re-checks capacity first and fails with `PICKUP_FULL` rather than overbooking.
Rejecting a proof or cancelling the order releases the hold, and abandoned
reservations are released lazily whenever availability, the calendar or the
admin screens load — no background job is required. A confirmed reservation is
never dropped by the expiry sweep.

The calendar endpoint returns the requested day/week/month range with each day's
working and holiday state, every window's capacity, reserved and remaining
counts, the day-level ceiling, and pickup orders grouped as pending, confirmed,
completed and cancelled (payment review and balance-due orders count as pending;
preparing and ready orders count as confirmed). The studio screen at
`/admin/pickup` renders the same data as a card calendar, exposes window and date
editing, and stores the policy.

### Delivery capacity

Delivery reuses the same booking windows but has its own independent capacity, so
delivery demand can never consume pickup slots (or the reverse). Each window
carries `deliveryEnabled` and `deliveryCapacity`, and the policy carries an
optional `deliveryDailyCapacity` day ceiling.

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/storefront/delivery-options?pincode=&days=` | Delivery zone, fee and bookable days with per-window and per-day remaining |
| PATCH | `/admin/pickup/windows/:id` | `pickup.manage` (`{ deliveryEnabled, deliveryCapacity }`) |
| PATCH | `/admin/pickup/policy` | `pickup.manage` (`{ deliveryDailyCapacity }`, `null` = no cap) |

`assertDeliveryCapacity` mirrors the pickup guard: it releases expired delivery
holds, locks the window row, counts active `DeliveryReservation` rows for that
date and window, then enforces the day ceiling. Overselling fails with
`DELIVERY_FULL` (window) or `DELIVERY_DAY_FULL` (day). Checkout, custom-cake
review and reschedules all run through it. The studio Pickup screen edits both
capacities and shows pickup vs delivery daily summaries; the Delivery screen
keeps zone fees, minimums, ETAs and lead times.

### Reschedules and fulfilment switches

Customers can ask to move an order or change it between pickup and delivery;
the studio can apply the same change immediately.

| Method | Path | Permission |
| --- | --- | --- |
| POST | `/customer/orders/:code/reschedule-requests` | Signed-in customer, own order |
| POST | `/orders/:code/reschedule-requests/:id/cancel` | Order lookup (code + phone), pending only |
| POST | `/customer/orders/:code/reschedule-requests/:id/cancel` | Signed-in customer, own order, pending only |
| GET | `/admin/reschedules?status=PENDING\|APPROVED\|REJECTED\|CANCELLED\|ALL` | `orders.view` |
| POST | `/admin/reschedules/orders/:code` | `orders.update_status` (immediate move) |
| POST | `/admin/reschedules/:id/approve` | `orders.update_status` |
| POST | `/admin/reschedules/:id/reject` | `orders.update_status` |

A request stores the wanted fulfilment, date, window and (for delivery) address,
but changes nothing until review. Approval and direct moves share one path:
re-validate the working day, lead time and advance window, check capacity for the
target channel, move or replace the reservation row, and rewrite the order's
fulfilment, date, window, address, delivery fee and balance inside a serializable
transaction. Switching to delivery adds the zone fee to the total; switching back
to pickup removes it. Completed and cancelled orders are refused, and every move
is written to the order history and audit log. The admin order book lists pending
requests with approve/decline, and the order dialog has a **Reschedule** action;
the customer order page offers **Request a change**. Order lookup returns the
newest requests with the order, so the customer's order page shows the requested
date and window, the decision, and the studio's note — and hides the request
action while one is still pending. A pending request can be withdrawn by the
customer (confirm-first in the UI); it moves to `CANCELLED`, leaves the booking
untouched (a pending request never held capacity), and can no longer be approved
or declined (`RESCHEDULE_ALREADY_REVIEWED`).

### Ready orders and the kitchen plan

`POST /admin/ready/:code/adjust-balance` (`payments.verify`) sets the final amount
still due. Lowering it records the difference as extra discount on the order, so
totals, reports, receipts and the balance ledger stay consistent. `GET
/admin/ready` lists READY orders with balance due and collection state.

The kitchen board's **Download kitchen plan** action builds a plain-text handoff
sheet for today plus the next three days: tickets grouped by service date and
ordered by priority then window, with quantity, build options, message, notes,
ingredient readiness/shortages, handoff instructions and delivery destination,
so the team can trim and decorate in the right order.

### Admin

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/admin/shop` | Any active member (profile, scheduling and holidays) |
| PATCH | `/admin/shop` | `settings.manage` (owners by default) |
| POST | `/admin/shop/images` | `settings.manage` (compressed logo or banner data URL) |
| GET | `/admin/shop/holidays` | `settings.manage` |
| POST | `/admin/shop/holidays` | `settings.manage` (`{ date, label? }`) |
| DELETE | `/admin/shop/holidays/:id` | `settings.manage` |
| GET | `/admin/orders?status=&paymentStatus=&q=&from=&to=&page=` | `orders.view` |
| GET | `/admin/orders/:code` | `orders.view` |
| PATCH | `/admin/orders/:code/status` | `orders.update_status` |
| GET | `/admin/payments?status=AWAITING_VERIFICATION` | `payments.view` |
| POST | `/admin/payments/:id/approve` | `payments.verify` |
| POST | `/admin/payments/:id/reject` | `payments.verify` |

`PATCH /admin/shop` covers the Phase 06 studio book: `name`, `description`,
`phone`, `whatsapp`, `email`, `logoUrl`, `bannerUrl`, `address`, `mapsUrl`,
`pickupLocation`, `pickupInstructions`, `socialLinks`, `timezone`, `currency`,
`checkoutMode` (`PICKUP_ONLY` | `DELIVERY_ONLY` | `BOTH`), `minimumOrderPaise`,
`workingDays`, `openingMinute`, `closingMinute`, `cancellationHours`,
`cancellationPolicy`, `customCakeRequestsEnabled`, `preparationLeadDays`,
`maxAdvanceDays`, `advancePercent`, `minAdvancePaise`, `allowFullPayment`,
`paymentProofRequired`, `upiId` and `upiName`. Hours must open before they close,
lead time cannot exceed the advance window, at least one working day is required,
the time zone must be a valid IANA zone, and every change is audited.

It also accepts `autoDeductIngredients` (boolean) to pause or resume recipe stock
deduction on preparation. The value is stored under
`settings.inventory.autoDeductOnPreparation`. Logo and banner uploads are
`POST /admin/shop/images` with `{ kind: "logo" | "banner", dataUrl }`; the client
compresses to a JPEG under 220 KB before sending, and the previous file is
removed after the new one is written.

### Catalogue and product management

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/admin/catalogue/products?q=&status=&categoryId=&flag=&page=&limit=` | `products.view` |
| GET | `/admin/catalogue/products/:id` | `products.view` |
| POST | `/admin/catalogue/products` | `products.create` (enforces the plan product limit) |
| PATCH | `/admin/catalogue/products/:id` | `products.update` |
| PATCH | `/admin/catalogue/products/:id/status` | `products.update` (`{ status }`) |
| DELETE | `/admin/catalogue/products/:id` | `products.delete` |
| POST | `/admin/catalogue/products/images` | `products.update` (`{ dataUrl }`, compressed JPEG/PNG/WebP) |
| GET | `/admin/catalogue/categories` | `products.view` |
| POST | `/admin/catalogue/categories` | `products.create` |
| PATCH | `/admin/catalogue/categories/:id` | `products.update` |
| DELETE | `/admin/catalogue/categories/:id` | `products.delete` |

A product body carries `name`, optional `slug` (derived from the name when
omitted), `description`, `categoryId`, `status` (`DRAFT` | `ACTIVE` | `ARCHIVED`),
`basePricePaise`, `servesMin`, `servesMax`, `preparationDays`, the four
merchandising flags (`isFeatured`, `isTrending`, `isBestseller`, `isNewArrival`),
`isAvailable` (sold out), `availableFrom`/`availableUntil` (inclusive seasonal
window), up to 12 `tags`, up to three `images` and up to eight `options`.

`PATCH /admin/catalogue/products/:id` accepts the full product body and replaces
the variation matrix; use the status endpoint for quick publish, unpublish or
archive changes. An option is `SINGLE` or `MULTI` with `isRequired`, `minSelections`,
`maxSelections` and one or more values; each value carries `label`,
`priceDeltaPaise`, `isDefault` and `isAvailable`. Required single-select options
fall back to their default value at checkout, every selected value is validated
and added to the server price, and the response includes the live `priceRange`
for the cheapest and most expensive configuration. Updates reconcile options and
values by id (falling back to slug), so removing a choice retires only that row
while kept choices keep their ids. Slugs are unique per shop and retried with a
numeric suffix on a clash.

Availability is shared with the storefront and checkout through
`src/lib/productAvailability.js`. Published cakes outside their seasonal window
are hidden from `/storefront/products` and return `404` on detail; sold-out cakes
stay visible with `availability.isAvailable: false` but checkout rejects them with
`PRODUCT_UNAVAILABLE`. Deleting a cake keeps historical order items (the foreign
key is `SetNull`), deletes its variations and removes its uploaded images;
deleting a category leaves its cakes uncategorised. Every write appends an audit
entry.

### Inventory, recipes and expenses

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/admin/inventory?q=&category=&includeInactive=` | `inventory.view` |
| POST | `/admin/inventory/ingredients` | `inventory.manage` |
| PATCH | `/admin/inventory/ingredients/:id` | `inventory.manage` |
| POST | `/admin/inventory/ingredients/:id/movements` | `inventory.manage` |
| GET | `/admin/inventory/movements?type=&ingredientId=&from=&to=&page=` | `inventory.view` |
| GET/POST | `/admin/inventory/suppliers` | `inventory.view` / `inventory.manage` |
| PATCH | `/admin/inventory/suppliers/:id` | `inventory.manage` |
| GET | `/admin/recipes?q=&page=` | `recipes.view` |
| GET | `/admin/recipes/:productId` | `recipes.view` |
| PUT | `/admin/recipes/:productId` | `recipes.manage` |
| DELETE | `/admin/recipes/:productId` | `recipes.manage` |
| GET | `/admin/expenses?from=&to=&categoryId=&q=&page=` | `expenses.view` |
| GET | `/admin/expenses/summary?from=&to=` | `expenses.view` |
| GET | `/admin/expenses/categories` | `expenses.view` |
| POST/PATCH | `/admin/expenses/categories` | `expenses.manage` |
| POST | `/admin/expenses` | `expenses.manage` |
| PATCH | `/admin/expenses/:id` | `expenses.manage` |
| GET | `/admin/customers?q=&sort=&marketing=&birthday=&push=&page=` | `customers.view` |
| GET | `/admin/customers/:id` | `customers.view` |
| PATCH | `/admin/customers/:id` | `customers.manage` |
| POST | `/admin/customers/:id/loyalty` | `customers.manage` |
| POST | `/admin/customers/:id/consents` | `customers.manage` |
| GET | `/admin/customers/deletion-requests?status=&page=` | `customers.view` |
| POST | `/admin/customers/deletion-requests/:id/resolve` | `customers.manage` |
| GET | `/admin/coupons?q=&status=&page=` | `coupons.view` |
| GET | `/admin/coupons/options` | `coupons.view` |
| GET | `/admin/coupons/:id` | `coupons.view` |
| GET | `/admin/coupons/:id/report?page=` | `coupons.view` |
| POST | `/admin/coupons` | `coupons.manage` |
| PATCH | `/admin/coupons/:id` | `coupons.manage` |
| GET | `/admin/birthdays?window=7&q=&consent=&status=&page=` | `birthdays.view` |
| GET | `/admin/birthdays/activity?status=&page=` | `birthdays.view` |
| POST | `/admin/birthdays/prepare` | `birthdays.manage` |
| PATCH | `/admin/birthdays/:id` | `birthdays.manage` |

Customer rows expose `stats.totalOrders`, `stats.completedOrders`,
`stats.lifetimeValuePaise` (completed orders only), `stats.lastOrderAt`,
`loyalty.balance` and a `consent` object with `marketing`, `birthday` and `push`
flags. `sort` accepts `recent`, `name`, `orders`, `lifetime` or `points`, and
the three consent parameters accept `true` or `false`. Customer detail adds
authoritative consent records, the loyalty ledger, orders, payments, custom cake
requests, referrals, addresses and deletion requests.

`PATCH /admin/customers/:id` stores `internalNotes` (max 2000 characters).
`POST /admin/customers/:id/loyalty` takes a non-zero integer `points` and a
`reason`, writing an `ADJUST` ledger entry. `POST /admin/customers/:id/consents`
takes `type` (`MARKETING`, `BIRTHDAY` or `PUSH`) and `granted`, appends a consent
record with source `studio` and updates the profile flag. All three actions are
audited.

Resolving a deletion request takes `action` (`PROCESSED` or `REJECTED`) and an
optional `note`. `REJECTED` clears `deletionRequestedAt` so the customer can
sign in again. `PROCESSED` anonymises the profile and user login, deactivates
the account, deletes addresses, clears loyalty points and optional consent, and
retains orders and payments; it cannot be undone.

Coupons take a `code`, `label`, optional `description`, `type` (`PERCENT` or
`FIXED`), `value` (percent for `PERCENT`, paise for `FIXED`),
`minOrderPaise`, `maxDiscountPaise`, `usageLimit`, `perCustomerLimit`,
`startsAt`/`endsAt`, `isActive`, eligibility flags (`firstOrderOnly`,
`newCustomerOnly`, `birthdayOnly`, `birthdayTemplate`) and
`eligibleProductIds` / `eligibleCategoryIds` arrays. `birthdayTemplate` marks
the reusable offer that birthday greetings are cloned from; a template is
rejected at checkout so only a customer's personal code can be redeemed. Empty eligibility
arrays mean every product;
when set, the minimum order is checked against the eligible merchandise only and
the discount applies to just that portion. `NEW_CUSTOMER_WINDOW_DAYS` is 30.
Checkout re-validates eligibility and limits inside the serializable placement
transaction and increments `usedCount`. Status is derived:
`ACTIVE`, `SCHEDULED`, `EXPIRED`, `EXHAUSTED` or `INACTIVE`. There is no delete;
`PATCH` with `isActive: false` pauses a code. `GET /admin/coupons/:id/report`
lists recent redemptions and per-customer counts, excluding cancelled orders
from discount totals.

Birthdays use a `BirthdayGreeting` linked to one generated single-use coupon
and the reusable offer. `GET /admin/birthdays` returns the upcoming list for a
7, 15 or 30 day window with `consent` and `status` filters, each customer's
birthday consent and the derived greeting state, plus reusable offers with
issued and redeemed counts. `POST /admin/birthdays/prepare` takes `offerId`,
optional `customerIds`, `windowDays`, `validBeforeDays`, `validAfterDays`,
`channel` and `messageTemplate`, and creates one coupon per customer with
birthday consent only. Codes look like `BDAY-ND1113-F6F7`, are unique per shop,
and use `perCustomerLimit` and `usageLimit` of 1. The same customer and birthday
is never prepared twice. Messages support `{name}`, `{shop}`, `{offer}`,
`{coupon}` and `{validUntil}` tokens; nothing is sent automatically.
`PATCH /admin/birthdays/:id` records `SENT` (with a timestamp) or moves back to
`PREPARED`, and `GET /admin/birthdays/activity` reports issued, sent, redeemed
and expired greetings, discount given, revenue influenced and conversion.

Birthday-only coupons are accepted at checkout within ±`BIRTHDAY_WINDOW_DAYS`
(7) days of the saved birthday, and a generated coupon's own dates narrow that
further. Deletion-locked accounts and customers without birthday consent are
never prepared. Preparation and send changes are audited. WhatsApp links are
produced client-side with `wa.me`; a messaging provider is not connected, so
marking a greeting sent is a manual confirmation.

Inventory quantities are integers in base units (grams, millilitres or pieces).
`costPerUnitPaise` is the price of one display unit (1 kg, 1 litre or 1 piece),
so the client sends and receives display quantities such as `0.2` for 200 g.
Ingredient creation accepts `openingStock`, `reorderLevel` and
`costPerUnitPaise`; opening stock creates the first batch and ledger entry.

A movement body is:

```json
{
  "type": "PURCHASE",
  "quantity": 1,
  "totalCostPaise": 80000,
  "expiresAt": "2026-11-20",
  "supplierId": "supplier_id",
  "reason": "Weekly grocery run",
  "note": "Invoice 4821"
}
```

`PURCHASE` requires `totalCostPaise` and updates the latest cost per display unit.
`CONSUMPTION` and `WASTAGE` take a positive quantity and deduct first-expiry-first
tacross batches. `ADJUSTMENT` accepts a signed quantity (positive adds stock).
Stock is allowed to go negative so the ledger stays truthful; the UI flags it.

Saving a recipe (`PUT`) creates a new version and deactivates the previous one:

```json
{
  "items": [
    { "ingredientId": "ingredient_id", "quantity": 0.2, "note": "sifted" }
  ],
  "notes": "Base 1 kg recipe"
}
```

When an order enters preparation from the kitchen board or the order book and
automatic deduction is enabled, `consumeOrderIngredients` deducts every active
recipe quantity once inside the same transaction and sets `order.stockDeductedAt`.
The kitchen board shows per-ticket ingredient lines with running stock allocated
across the board in service order.

`GET /admin/expenses/summary` returns net sales for orders placed in the range
(excluding cancelled and refunded), collected discounts and delivery fees,
ingredient consumption and wastage value, the expense breakdown and an
**estimated** operating profit. It is not an audited accounting figure.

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

## Plans and entitlements

Plans are data. `src/lib/entitlementCatalog.js` is the single catalogue of
feature keys and limit keys; the platform editor, API validation and every
guard read from it, so a new entitlement is declared once.

| Feature key | Gates |
| --- | --- |
| `online_orders` | Storefront checkout and order placement |
| `manual_upi_payments` | UPI proof and verification |
| `pickup_scheduling` | Pickup dates, windows and reservations |
| `coupons` | Coupon admin, checkout quotes and redemptions |
| `custom_cake_requests` | Custom cake briefs and quotations |
| `loyalty` | Points, referrals and redemption at checkout |
| `inventory` | Ingredients, suppliers, batches and movements |
| `reports`, `advanced_reports` | Reporting surfaces |
| `custom_domain` | Saving a custom domain on a shop |
| `priority_support` | Support entitlements |

Limits are `products`, `staff`, `monthly_orders` and `storage_mb`; `-1` means
unlimited and `0` blocks new writes without deleting existing data.

Entitlements resolve from the newest live subscription (`TRIALING`, `ACTIVE`,
`PAST_DUE`). A subscription keeps working through `currentPeriodEnd` plus a
three-day grace window; after that the shop keeps its data but loses features
and limits until the platform renews the plan. Usage is counted per shop for the
current local calendar month.

Platform endpoints (platform session required):

- `GET /platform/plans` returns every plan plus the catalogue.
- `POST /platform/plans` and `PATCH /platform/plans/:planId` create and edit
  plans. Codes are immutable, unknown feature or limit keys are rejected, and
  partial patches never clear untouched keys. Setting `isActive: false`
  archives a plan without touching existing subscriptions.
- `GET /platform/shops/:shopId/entitlements` returns resolved features, limits
  and usage for one bakery.
- `PATCH /platform/shops/:shopId/plan` upgrades, downgrades, renews or starts a
  trial with `planCode`, `status`, optional `trialDays` and optional
  `currentPeriodEnd`. Archived plans and downgrades that would strand a custom
domain are refused, and every move is appended to the audit trail as
  `shop.plan_changed` with the previous and next code.

Enforcement is server-side, not just hidden UI. `requireFeature` guards routes,
checkout asserts `online_orders`, `coupons` and `loyalty` inside placement,
`monthly_orders` is checked against the month's placed orders, and
`storage_mb` is checked before new custom-cake reference images are stored.
Product and staff limits are catalogued and surfaced in the console, and both are
asserted at their write paths: adding a team member checks `staff`, and creating a
cake checks `products` against the shop's total.

## Subscription billing and commission

The platform earns from subscription invoices and from commission on completed
orders. Both are append-only: mistakes are corrected with new rows, never by
editing or deleting history. Every platform role can read billing; only `OWNER`
and `ADMIN` can mutate it.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/platform/billing/summary?from=&to=` | Platform totals, per-shop revenue and a monthly series |
| GET | `/platform/billing/invoices?shopId=&status=&q=&from=&to=&page=` | Invoices, newest first |
| POST | `/platform/billing/invoices` | Issue an invoice priced from the live subscription |
| POST | `/platform/billing/invoices/:invoiceId/void` | Void an invoice with no verified payments |
| POST | `/platform/billing/invoices/:invoiceId/payments` | Record a transfer awaiting verification |
| POST | `/platform/billing/invoices/:invoiceId/payments/:paymentId/verify` | Verify (`{"approve": true}`) or reject a transfer |
| GET | `/platform/billing/payments?invoiceId=&shopId=&status=&page=` | Every recorded transfer and its state |
| GET | `/platform/billing/commissions?shopId=&status=&type=&q=&from=&to=&page=` | Commission ledger with totals |
| POST | `/platform/billing/commissions/:entryId/reverse` | Append a reversal for a charge |
| GET | `/platform/billing/settlements?shopId=&page=` | Settlement records |
| POST | `/platform/billing/settlements` | Settle the pending commission for a period |
| GET | `/platform/billing/shops/:shopId` | One bakery's invoices, ledger, settlements and balances |
| PATCH | `/platform/shops/:shopId/commission` | Set a shop rate; `{"commissionBps": null}` follows the plan |

Invoices:

- The subtotal is the plan's monthly or annual price at issue time. A discount
  is allowed but can never exceed the price, so a total is never negative.
- The period defaults to the subscription's current period, the due date to
  seven days after issue, and both can be overridden. An end before its start
  and a past due date are rejected.
- Numbers are `INV-YYYYMM-0001` per calendar month; a unique-clash retry keeps
  concurrent issues from duplicating a number.
- A payment must fit the outstanding balance less anything already awaiting
  verification, so one transfer cannot be recorded twice. Recording never marks
  an invoice paid.
- Only verification moves money: `paidPaise` grows and the status becomes `PAID`
  when it covers the total. A rejection leaves the balance untouched and keeps
  the reviewer's note.
- An invoice with verified payments cannot be voided; the error explains that a
  credit note is needed instead.

Commission:

- The base is merchandise only: `subtotalPaise - discountPaise -
  loyaltyDiscountPaise`. Delivery fees are never commissioned and the base never
  goes below zero.
- The rate resolves from the newest live subscription: a shop override wins,
  then the plan's rate, then the platform default of 5%. Rates are stored in
  basis points, clamped to 20%.
- One charge per order: completion writes a single `CHARGE` row keyed by
  `(orderId, type)` and freezes the base and rate on the row, so later plan or
  shop edits never rewrite a past calculation. Completing twice returns `409`.
- Cancellations and refunds append a negative `REVERSAL` linked through
  `reversesEntryId`. A charge can only be reversed once and a reversal can never
  be reversed, so a refund of collected commission stays visible as platform
  debt to the bakery.
- A settlement batches every `PENDING` entry earned inside the period into one
  net figure, marks them `COLLECTED` with `collectedAt` and `settlementId`, and
  refuses a period with nothing pending. A negative settlement means the
  platform owes the bakery. Numbers are `SET-YYYYMM-0001`.
- Invoice, payment, reversal and settlement writes all append `billing.*` audit
  rows with the amounts involved.

## Platform backups

Archives are PostgreSQL custom-format dumps written with `pg_dump` on the API
server. `pg_dump`, `pg_restore` and `psql` must be installed and on `PATH`;
without them a backup is recorded as failed with the tool's own error instead of
silently reporting success. Passwords travel through `PGPASSWORD`, never argv.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/platform/backups?page=&limit=` | Archive history, schedule state and disk totals |
| POST | `/platform/backups` | Take a manual archive (`OWNER`/`ADMIN`) |
| GET | `/platform/backups/:backupId/logs` | Step-by-step dump, validation and restore logs |
| GET | `/platform/backups/:backupId/download` | Download the archive (`OWNER` only, audited) |
| POST | `/platform/backups/:backupId/validate` | Checksum and table-of-contents validation |
| POST | `/platform/backups/:backupId/restore-check` | Restore into a scratch database and verify counts (`OWNER`/`ADMIN`) |
| DELETE | `/platform/backups/:backupId` | Remove the file, keep the history row (`OWNER` only) |

Rules and safety properties:

- File names are generated server-side as
  `atelier-YYYYMMDD-HHmmss-<random>.dump`, so a download can only resolve to an
  archive the platform itself wrote. The archive directory is gitignored.
- Each archive records its size, SHA-256 checksum, table count and row counts for
  shops, users, plans, orders and products at dump time.
- Validation re-reads the checksum and runs `pg_restore --list`; an archive is
  `VALID` only when the checksum matches and the core tables (`shops`, `users`,
  `plans`, `subscriptions`, `orders`, `products`) are present.
- The restore drill creates a throwaway database, restores with
  `--exit-on-error`, compares the restored row counts with the snapshot, then
  drops the database. The live database is never modified, so a drill is safe to
  run while the shop is trading. A destructive production restore remains a
  documented operator procedure, not an API call.
- Retention keeps the newest `BACKUP_RETENTION` completed archives. Older files
  are deleted and their rows become `EXPIRED`; logs and audit history stay, and an
  expired archive cannot be validated, restored or downloaded.
- Only a platform `OWNER` can download or remove an archive; every download
  increments the record and appends a `backup.downloaded` audit entry.
- The scheduler runs in-process. `BACKUP_SCHEDULE_HOURS` (default `24`, `0`
  disables it) decides when a scheduled archive is due; a 15-minute tick checks the
  last completed scheduled archive, and a failure is logged and retried on the
  next tick rather than stopping the API.

Environment:

| Variable | Default | Purpose |
| --- | --- | --- |
| `BACKUP_DIR` | `server/backups` | Directory for archive files |
| `BACKUP_SCHEDULE_HOURS` | `24` | Hours between automatic archives; `0` disables |
| `BACKUP_RETENTION` | `14` | Completed archives to keep before pruning |

## Render free-tier deployment

The repository root includes `render.yaml`. It provisions a free PostgreSQL
database, a free Node web service for this API and a free static site for the
React client. The static site never sleeps; the API does, by design.

1. Create the Blueprint from the repository root on Render.
2. Set `CORS_ORIGIN` on `cake-atelier-api` to the exact static-site origin
   (comma-separate more origins if needed).
3. Confirm `VITE_API_URL` on the static site points at
   `https://<api-service>.onrender.com/api/v1` and redeploy the static site after
   changing it, because Vite bakes it into the bundle.
4. Set `COOKIE_SAMESITE=none` when the site and API are on different registrable
   domains; production cookies are already `Secure`. Same-site hosts can keep
   the default `lax`.

The start command runs `prisma migrate deploy` before `node src/server.js`, so
schema migrations apply on each deploy. The demo seed is not run automatically.

### Image uploads

Product photos, shop logos/banners, story/gallery images and custom cake
references all go to Cloudinary. Configure `CLOUDINARY_URL`, or the three
separate variables, in the API `.env` (and as Worker secrets when deployed):

| Variable | Purpose |
| --- | --- |
| `CLOUDINARY_CLOUD_NAME` | Cloud name from the Cloudinary dashboard |
| `CLOUDINARY_API_KEY` | API key |
| `CLOUDINARY_API_SECRET` | API secret (server only, never exposed to the client) |
| `CLOUDINARY_URL` | Alternative single value: `cloudinary://key:secret@cloud-name` |

Uploads use the `cake-atelier/<folder>` path, and deletes call the Cloudinary
    destroy endpoint. Replaced logos, banners, product images and storefront
    gallery/story images are cleaned up automatically.

    Cloudinary is **required in every environment**: uploads fail with
    `IMAGE_STORAGE_NOT_CONFIGURED` instead of writing to local disk, so photos
    cannot disappear on a serverless restart or diverge between machines. A
    deliberate self-hosted install can opt back into disk storage with
    `ALLOW_LOCAL_UPLOADS=true`.

Only the public storefront is cache-first. Admin screens, checkout, accounts and
requests keep requiring a live API and wait for the wake instead of queueing
offline writes.

Render documents a wake of "about one minute" for a sleeping free service. The
storefront does not repeat that as fact: it shows Render's guidance until it has
measured a real wake in the browser, then shows the observed range and sample
count. To measure your own service, leave it idle for 15 minutes and run
`npm run measure:wake -- https://<api-service>.onrender.com` from `client/`.

## Data model

The Prisma schema covers shops, plans, subscriptions, subscription invoices,
invoice payments, commission entries, settlements, platform backups with their
step logs, staff memberships, refresh
tokens, password reset tokens, categories, products/images/options, customer
profiles with consent, address, loyalty and referral records, pickup windows
and reservations, shop holidays, orders/items/status history, payments and ledger entries,
coupons, custom cake requests and quotations, suppliers, ingredients, stock
batches and movements, recipes and recipe ingredients, expense categories and
expenses, and audit logs.

Key constraints are enforced in the database: unique shop slugs, shop-scoped
product/category slugs, one membership per user per shop, unique order codes,
unique payment references and UTRs, one ledger entry per payment, unique
pickup reservations per order, one customer profile per user per shop, one
referral per referee, one loyalty account per customer and a unique
`(accountId, referenceKey)` pair on the points ledger.

## Tests and verification

```bash
npm test
npm run lint
```

`test/shopSettings.test.js` covers the Phase 06 rules without a database:
working-day normalisation and Monday rest, holiday and rest-day rejection, the
checkout-mode matrix, human hour labels, and `serializePublicShop` carrying
contact, location, social links, hours, holidays and pickup/delivery flags.

API-level tenant and platform checks need a separate database so they never
touch development data. Create and seed it, then point `TEST_DATABASE_URL` at it:

```bash
createdb atelier_test
DATABASE_URL=postgresql://…/atelier_test npx prisma migrate deploy
DATABASE_URL=postgresql://…/atelier_test npm run db:seed
TEST_DATABASE_URL=postgresql://…/atelier_test npm run test:api
```

Those checks sign in as both bakery owners and a platform administrator, then
assert cross-tenant admin reads return `403`, storefront catalogues share no
products, bakery owners cannot reach platform routes, onboarding creates a
tenant with owner membership and an audit record, duplicate slugs return `409`,
role scopes are enforced, and custom domains verify only against a matching DNS
`TXT` record. Without `TEST_DATABASE_URL` the file is skipped.

The test suite covers server-side option pricing, required/unavailable options,
coupon caps and expiry, advance calculation and cart totals, kitchen board
grouping, unit conversion and ingredient costing, first-expiry-first-out batch
allocation, kitchen ingredient readiness, recipe cost/margin, expense
reporting helpers, loyalty rules (earning, redemption caps, discount
application), consent history resolution and referral code/serializer shapes.

`test/pickup.test.js` covers the Phase 10 policy without a database: hold
minutes default and clamp, expiry arithmetic, date overrides changing capacity
or closing a slot, active-reservation statuses, order-to-calendar status
groups, slot and day capacity rejection (`PICKUP_FULL`, `PICKUP_DAY_FULL`),
zero-capacity and closed-window handling, re-booking an expired hold when proof
arrives, and Monday-start day/week/month ranges.

`test/catalogue.test.js` covers product availability (season bounds are
inclusive and a draft or sold-out cake is not sellable) and the live price range
for required single-select and multi-select variations. With
`TEST_DATABASE_URL` it creates a cake with three variations, asserts the draft is
not sellable, filters it from the admin list, updates its option matrix (adding a
value without ids), publishes it, prices a configured checkout line, rejects it
after switching to sold out, hides it outside its seasonal window, validates a
reversed seasonal window, assigns and deletes a category while keeping the cake,
and asserts the plan product limit returns `403` `PLAN_LIMIT_REACHED`.

`test/plans.test.js` covers the entitlement catalogue (defaults, clamping,
partial picks, unknown keys), subscription state including the grace window,
local-month usage boundaries and the guard error codes. With `TEST_DATABASE_URL`
set it also drives plan creation, duplicate-code and unknown-feature rejection,
partial plan patches, assigning a plan to a shop, feature gates returning `403`
before and after the change, the monthly order limit blocking checkout, and
refusing to assign an archived plan.

`test/billing.test.js` covers invoice and commission rules. Without a test
database it asserts the pure helpers: the commission base excludes delivery,
discounts and loyalty redemption, rounding, shop/plan/default precedence and the
20% clamp, outstanding balances, derived status, monthly invoice and settlement
numbering, and ledger/settlement totals. With `TEST_DATABASE_URL` it drives a
plan-priced invoice with rejected periods, recording, rejecting and verifying
transfers (including refusing to overpay an invoice) and voiding one, commission
accruing once on completion at a frozen rate, reversal on cancellation and from
the platform console, settlement batching pending charges and reversals into one
signed record that cannot be settled twice, the revenue summary per shop, and a
shop commission override falling back to its plan rate.

`test/backups.test.js` covers archive naming and path safety, pg_restore TOC
parsing (including `TABLE DATA` entries), required-table checks, connection
arguments that keep the password out of argv, scratch database naming, retention
selection and the schedule clock. With `TEST_DATABASE_URL` it takes a real
`pg_dump`, validates it, downloads it as an owner, restores it into a scratch
database and compares row counts, refuses a `SUPPORT` download, then removes the
archive and asserts it can no longer be validated or downloaded.

`test/dashboard.test.js` covers the overview rules: the newest live subscription
per bakery wins, trials stay out of MRR, dues only count open invoices and split
out the overdue portion, and every shop status is present in the counts. With
`TEST_DATABASE_URL` it drives `GET /platform/overview` and asserts the numbers
against the summary endpoint and direct table aggregates, so MRR, collections,
commission splits, order totals and dues cannot silently drift from the ledger.

The full API flow was smoke-tested against the seeded database: login, storefront
catalogue, pickup availability, checkout calculation, order placement, advance
proof, admin approval, kitchen preparation with one-time recipe stock deduction,
and profitability reflecting the consumption. Inventory purchase/wastage,
recipe versioning, expenses and supplier endpoints were exercised through the
admin UI and API. Platform onboarding and cross-tenant `403` isolation were also
checked.

Customer accounts were exercised end to end against the running API: registration
with referral capture, consent history and revocation rules, address book default
handling, anonymous redemption rejection, order placement while signed in, admin
payment approval and completion awarding points once, referral qualification
paying the referrer, redemption debiting the ledger and cancellation returning the
points, per-customer order history, once-per-day login bonus, password reset
rotating the password, and a deletion request locking sign-in. The same flows were
driven through the storefront account page and checkout in a browser.

Phase 06 was exercised against the running API and admin UI: saving the profile,
adding and removing a holiday, clearing the optional email, rejecting closing
time before opening time, saving a Monday-rest schedule (pickup days skipped the
Monday), switching to `PICKUP_ONLY` (storefront reported `DELIVERY_DISABLED`)
and back to `BOTH`. The pickup-days response skipped the configured rest day and
the holiday appeared in the public shop profile immediately.

Phase 10 was exercised against the running API and admin UI: creating and
editing a window, closing one for a single date, lowering its date capacity
below the existing bookings, blocking and reopening a holiday, saving the hold
policy and daily ceiling, and reading the booking calendar in day, week and
month views with live pending, confirmed, completed and cancelled counts.

Phase 07 was exercised against the running API and admin UI. The studio catalogue
listed seeded cakes with status and flag filters, a new cake was created from the
`Size` variation preset with a live ₹850 – ₹1,450 range, published to the
storefront and opened at `/shop/pistachio-rose-celebration`, then deleted from the
card menu. Editing `Chocolate Truffle` loaded its four existing variations with
ids, switching it off as sold out showed the sold-out badge and made
`POST /checkout/calculate` return `PRODUCT_UNAVAILABLE`, and switching it back on
restored ordering. Category creation, renaming, hiding and deletion were checked
from the categories dialog. `test/catalogue.test.js` covers the seasonal and
sold-out rules, price ranges, option reconciliation without ids, API CRUD,
storefront visibility, checkout rejection, category deletion and the plan limit.

## Phase 17 — notifications and marketing

Every notification is one `Notification` row scoped to a shop and an audience
(`CUSTOMER` or `ADMIN`) with read and cleared timestamps, so each person keeps
their own unread state. Order, payment, custom-cake, stock, birthday and
marketing types live in one catalogue in
`src/modules/notifications/templates.js`; the category, inbox preference and
push preference all come from there. Event helpers in
`src/modules/notifications/events.js` run after the business transaction commits
and use dedupe keys, so retries never duplicate an alert.

Customer preferences keep transactional (`orderUpdates`, `paymentUpdates`) and
marketing (`offers`, `birthdayOffers`, `bakeryUpdates`) choices separate. A third
layer (`pushEnabled`, `pushTransactional`, `pushMarketing`) decides browser
pop-ups without deleting inbox history. Marketing rows additionally require the
`MARKETING` (or `BIRTHDAY`) consent recorded in Phase 15, and accounts pending
deletion are excluded. Turning on browser pop-ups records a `PUSH` consent row
before a device is registered, and clearing an inbox row never removes the
order, payment or audit records behind it.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/customer/notifications?page=&limit=&unread=` | Paginated customer history |
| GET | `/customer/notifications/summary` | Unread and total counts |
| GET/PATCH | `/customer/notifications/preferences` | Read or update the five inbox and three push choices |
| POST | `/customer/notifications/read-all` | Mark every inbox row read |
| PATCH/DELETE | `/customer/notifications/:id` | Mark one read or clear it |
| DELETE | `/customer/notifications` | Clear the whole history |
| GET | `/customer/notifications/push/key` | VAPID public key and configured flag |
| POST/DELETE | `/customer/notifications/push/subscribe` | Register or remove a browser endpoint |
| GET | `/admin/notifications?page=&limit=&unread=&sync=` | Studio inbox; `sync=true` sweeps low stock and birthday reminders |
| GET | `/admin/notifications/summary` | Bell unread count |
| POST | `/admin/notifications/read-all` | Mark the studio inbox read |
| PATCH/DELETE | `/admin/notifications/:id` | Mark one read or clear it |
| DELETE | `/admin/notifications` | Clear the studio inbox |
| POST | `/admin/notifications/broadcast` | Send a new-product, offer, coupon or festival announcement |
| GET | `/admin/notifications/push` | Push readiness plus subscribed and offer-eligible device counts |

Broadcasting requires `notifications.manage`; reading requires
`notifications.view`. The composer accepts a title, message, optional coupon code
and an in-storefront relative link, and writes a `notifications.broadcast` audit
entry with the audience and created count. Its coupon form creates a percentage
or fixed coupon first, optionally limited to one category or cake, then broadcasts
the code with one use per customer. A broadcast now flushes pending push before
responding and reports how many pop-ups were delivered. Birthday offers are
issued from the Birthdays desk when a greeting is marked sent, and low stock plus
upcoming birthdays are also swept every six hours in the background.

Browser push uses `web-push` and the storefront service worker at
`client/public/sw.js` (the same worker installed by the PWA).
Set all three values to enable delivery; without them the inbox, preferences and
admin composer still work and the UI explains that push is not configured.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PUSH_VAPID_PUBLIC_KEY` | empty | VAPID public key shared with the browser |
| `PUSH_VAPID_PRIVATE_KEY` | empty | Server-only VAPID private key |
| `PUSH_VAPID_SUBJECT` | `mailto:hello@thecakeatelier.com` | VAPID contact subject |

Generate a key pair with `npx web-push generate-vapid-keys`. Push is attempted
outside the business transaction by a per-shop flusher; expired endpoints
(HTTP 404/410) are removed, transient failures are retried by the minute sweep,
and an endpoint is only marked pushed once delivery succeeds or is permanently
skipped.

Phase 17 was exercised against the seeded API and browser: the studio inbox
created birthday reminders and a low-stock alert, placing an order wrote both the
customer receipt and the admin new-order alert, submitting a UTR wrote the
customer payment row and the admin proof alert, broadcasting a special offer
reached only the six marketing-consented customers, the customer page listed and
marked rows read, and the header bells tracked unread counts. The push key
endpoint reported unconfigured in this environment, and the subscribe endpoint
correctly refused with `PUSH_NOT_CONFIGURED`.

## Known gaps / next work

- Replace the proof-link field with authenticated file upload (S3/Cloudinary or
  similar) and signed access, and move custom-cake reference images to object
  storage before running more than one API instance.
- Catalogue images use local disk like the other uploads, so move them to object
  storage with signed access before running more than one API instance. Image
  reordering, per-image alt-text editing in the UI, duplicate-cake copying and a
  bulk publish/archive action are still open.
- Loyalty gaps: points never expire, per-product redemption eligibility is not
  implemented, and there is no admin UI to edit the `settings.loyalty` values
  yet. Birthday rewards now flow through Phase 24 campaigns.
- Staff and product limits are enforced at creation. Archived products still
  count towards the product limit; deleting or a plan upgrade is the way out.
- Staff auth gaps: reset emails need a provider (Phase 17), there is no email
  verification or MFA, invitations are owner-set temporary passwords, and session
  history is capped to the newest 25 active tokens per account.
- Make recipe deduction variant-aware (size/flavour scaling) and cost options or
  add-ons; add purchase orders and reorder suggestions to inventory.
- Phase 06 settings cover identity, hours, holidays, checkout and payment policy,
  but every order must still collect an advance or full amount: order confirmation
  and completion require a verified payment, so an "advance payment required: no"
  (pay-on-pickup) mode waits for the Phase 12 payment lifecycle. Storefront
  theme/appearance presets are still design-owned in
  `client/src/storefront/data/theme.js`. Shop logo and banner files use local
  disk storage and need the same object-storage move as reference images.
- Backups are local to the API server: add off-site or object-storage copies,
  encryption at rest for archives, and a destructive-restore runbook before
  relying on them in production. The restore drill proves an archive loads; it
  does not swap the live database.
- Billing gaps: invoices have no credit notes or PDF download, subscription
  renewals do not auto-issue an invoice, and nothing reminds the platform team of
  an overdue invoice. Commission is only charged for manual UPI orders today;
  when a gateway or tax fields land, confirm the base still excludes fees and
  taxes.
- Add receipt attachments and CSV exports for expenses and reports, plus email,
  WhatsApp or SMS notification providers, refunds and a platform admin UI.
  Browser push is implemented but needs VAPID keys in production, and admin
  alerts are in-app only.
- Add integration tests for capacity races, refresh-token reuse and payment
  idempotency in CI, plus backups and observability for production.
