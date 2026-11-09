# Complete Cake Business SaaS

## Product Blueprint & Development Roadmap

**Document type:** Product blueprint, architecture reference, and phased
implementation roadmap\
**Project:** Multi-tenant Cake Business Management SaaS\
**Primary market assumptions:** Indian home-based and small bakeries;
INR pricing and UPI payments\
**Status:** Planning baseline --- validate decisions during the initial
codebase audit

------------------------------------------------------------------------

## 1. Product Vision

This is more than a cake-selling website. It is a multi-tenant Cake
Business Management SaaS Platform where multiple independent bakeries
can register, subscribe, manage their bakery, sell cakes online, receive
orders, manage production, collect payments, and manage customers.

The system has three major environments:

1.  **Platform Panel:** SaaS owner controls shops, plans, subscriptions,
    commissions, features, backups, and platform administration.
2.  **Bakery Admin Panel:** Each bakery manages its products, customers,
    orders, payments, kitchen, inventory, staff, and business
    operations.
3.  **Customer Storefront & Portal:** Customers browse cakes, customize
    products, order, pay, track orders, request custom cakes, and earn
    loyalty points.

### 1.1 Technology Stack

  Layer               Technology
  ------------------- -----------------------------------
  Frontend            React JSX + Vite
  Styling             Tailwind CSS
  Backend             Node.js + Express.js
  Database            PostgreSQL
  ORM                 Prisma
  Image storage       Cloudinary
  Real-time updates   Socket.IO
  PWA                 Service Worker + Web App Manifest
  Offline caching     IndexedDB
  Authentication      JWT + Refresh Token
  Deployment          Render
  QR payments         UPI QR generation
  Notifications       Web Push + In-app notifications

### 1.2 Existing Project Conventions to Preserve

-   Separate `client/` and `server/` applications.
-   Versioned APIs under `/api/v1`.
-   Prisma schema and sequential database migrations.
-   Existing Cake Studio features must be audited before changes; do not
    rebuild completed functionality.
-   Deliver sequential ZIP archives that include all previously
    implemented phases.
-   Keep documentation, migration commands, tests, and deployment
    instructions with each delivery.

------------------------------------------------------------------------

## 2. Overall System Architecture

``` text
SAAS PLATFORM OWNER
        |
        v
PLATFORM PANEL
Shops | Plans | Billing | Commission | Backup
        |
        v
SHARED SAAS SERVICES
Tenant isolation | Entitlements | APIs | Jobs
        |
        +----------------------+----------------------+
        |                      |                      |
        v                      v                      v
    BAKERY A                BAKERY B              BAKERY C
    Own data                Own data              Own data
    Staff                   Staff                 Staff
    Orders                  Orders                Orders
    Products                Products              Products
        |                      |                      |
        +----------------------+----------------------+
                               |
                 STOREFRONT / ADMIN / CUSTOMER
                     PORTAL / KITCHEN
                               |
                     SHARED INFRASTRUCTURE
              PostgreSQL | Cloudinary | Socket.IO
```

Every bakery must have isolated data. Bakery A must never access Bakery
B's customers, payments, orders, products, or reports.

Every tenant-owned record must be associated with a `shop_id`. The
backend must resolve the current tenant from trusted request context and
validate membership and authorization on every request. Never trust a
frontend-supplied `shop_id` as proof of access.

Example storefront URLs:

-   Path-based: `cakesaas.com/shop/maison-de-creme`
-   Subdomain-based: `maisondecreme.cakesaas.com`
-   Custom domains can be introduced after the core tenant/domain system
    is stable.

------------------------------------------------------------------------

# Part I --- Platform Panel

## Phase 01 --- Platform Foundation & Multi-Tenant Architecture

**Objective:** Build the foundation that allows multiple independent
bakeries to use the same application.

### Features

-   Platform owner authentication.
-   Platform administrator roles.
-   Shop registration and onboarding.
-   Unique shop ID generation.
-   Shop slug generation.
-   Shop profile: bakery name, logo, contact information, and owner
    information.
-   Shop domain/subdomain configuration.
-   Tenant-aware API middleware.
-   Tenant data isolation.
-   Platform activity logs.

### Shop statuses

-   Pending
-   Active
-   Suspended
-   Trial
-   Expired
-   Cancelled

### Acceptance criteria

-   A shop can be registered and assigned a unique tenant identifier.
-   The backend resolves the shop context safely.
-   Cross-tenant reads and writes are rejected.
-   Tenant isolation is tested at the API and database-access layers.
-   Platform actions are auditable.

## Phase 02 --- Subscription Plans & Feature Management

**Objective:** Let the platform owner define plans and centrally control
shop entitlements.

Illustrative plans:

  Feature            Starter     Growth     Premium
  ---------------- --------- ---------- -----------
  Products                20        100   Unlimited
  Staff accounts           1          3          10
  Custom cakes           Yes        Yes         Yes
  Loyalty                 No        Yes         Yes
  Inventory            Basic   Advanced    Advanced
  Reports              Basic   Advanced    Advanced
  Custom domain           No   Optional         Yes

All limits and prices must be configurable from the platform panel.

### Features

-   Create and edit subscription plans.
-   Monthly and annual subscriptions.
-   Trial period and plan duration.
-   Feature-level entitlements.
-   Product, staff, order, and storage limits where applicable.
-   Upgrade, downgrade, renewal, and cancellation.
-   Grace period and expiration handling.
-   Plan change history.

### Dynamic entitlement system

Do not hardcode plan checks throughout React components or route
handlers. Use a centralized entitlement service.

Illustrative shop entitlement:

``` js
{
  plan: "Growth",
  features: {
    custom_cakes: true,
    loyalty: true,
    inventory: true,
    advanced_reports: true,
    custom_domain: false
  }
}
```

The backend must enforce entitlements even when a user manually calls an
API.

### Acceptance criteria

-   Plan configuration is data-driven.
-   Effective entitlements are resolved centrally.
-   API access and resource limits are enforced server-side.
-   Plan changes preserve historical subscription records.

## Phase 03 --- Subscription Billing & Commission Management

The platform has two potential income sources:

1.  Subscription charges.
2.  Commission on eligible orders.

### Features

-   Subscription invoices.
-   Subscription payment tracking and verification.
-   Commission percentage configuration.
-   Commission per shop and, if required, per plan.
-   Order-based commission calculation.
-   Commission ledger.
-   Pending, collected, and outstanding commission.
-   Refund adjustments.
-   Commission reports.
-   Shop-wise and platform-wise revenue.
-   Payment history.
-   Settlement records.

### Illustrative commission calculation

  Item                                   Amount
  ------------------------------------ --------
  Order value                            ₹2,000
  Platform commission (5%)                 ₹100
  Bakery proceeds before other costs     ₹1,900

This example assumes commission applies to the full ₹2,000 and excludes
refunds or adjustments.

### Decisions and financial rules

-   Define whether commission applies to gross order value or excludes
    delivery, discounts, and taxes.
-   Define whether commission is earned on advance payment or only
    completed orders.
-   Record commission reversals for cancellations and refunds.
-   Never overwrite historical commission calculations.
-   Maintain an immutable financial ledger.
-   Define settlement timing and treatment of unpaid balances.

## Phase 04 --- Platform Dashboard, Monitoring & Backup

### Dashboard

-   Total, active, suspended, and trial shops.
-   Monthly recurring revenue (MRR).
-   Annual recurring revenue (ARR).
-   Total orders across the platform.
-   Total platform commission.
-   Subscription collections.
-   Outstanding dues.

### Shop management

-   View and edit individual bakery information.
-   Change subscription.
-   Suspend or activate a shop.
-   View usage, billing, and commission history.

### Platform backup

-   PostgreSQL backup.
-   Backup archive management and history.
-   Download backup.
-   Restore from archive.
-   Restore validation.
-   Backup logs.
-   Scheduled backup support.

Platform-wide backups and individual bakery data exports are separate
operations.

------------------------------------------------------------------------

# Part II --- Bakery Administration & Catalogue

## Phase 05 --- Bakery Authentication, Roles & Permissions

### Features

-   Bakery owner, admin, and staff login.
-   Password reset.
-   Refresh-token management.
-   Remember-me/session policy.
-   Session expiration.
-   Staff account creation and activation/deactivation.
-   Individual staff permissions.
-   Role-based access control.

### Suggested roles

  Role                Responsibilities
  ------------------- ----------------------------
  Owner               Full bakery management
  Manager             Orders, customers, reports
  Order Manager       Orders and payments
  Baker               Kitchen and production
  Inventory Manager   Ingredients and stock
  Marketing Staff     Coupons and customers

### Example permissions

``` text
orders.view
orders.create
orders.update_status
payments.view
payments.verify
products.create
products.update
inventory.manage
customers.view
customers.manage
reports.view
staff.manage
settings.manage
```

Staff should only see and use sections for which they have permission.
Permissions must be enforced by the backend, not only hidden in the UI.

## Phase 06 --- Bakery Profile, Settings & Store Configuration

### Bakery profile

-   Bakery name, logo, banner, and description.
-   Contact number, WhatsApp number, and email.
-   Address and Google Maps link.
-   Pickup instructions and pickup location.
-   Working days, opening/closing hours, and holidays.
-   Time zone and currency.
-   Storefront appearance and social links.

### Checkout mode

The owner can configure:

-   Pickup only.
-   Delivery only.
-   Pickup and delivery.

Pickup should be the default configuration for a home-based bakery.

### Other settings

-   Minimum order amount.
-   Advance payment requirement.
-   Advance percentage and minimum advance amount.
-   Full-payment option.
-   Payment-proof requirement.
-   Custom cake request availability.
-   Order scheduling rules.
-   Cancellation rules.
-   Preparation lead time.

## Phase 07 --- Cake Catalogue & Product Management

### Product management

-   Create, edit, delete, activate, and deactivate cakes.
-   Draft products.
-   Featured, trending, best-selling, and new-arrival flags.
-   Up to three product images.
-   Description, preparation time, category, and tags.
-   Product availability and seasonal availability.

### Example categories

-   Birthday Cakes
-   Anniversary Cakes
-   Chocolate Cakes
-   Photo Cakes
-   Wedding Cakes
-   Cupcakes
-   Brownies
-   Cheesecakes
-   Pastries

### Product variations

  Variation        Examples
  ---------------- -----------------------------------
  Size             0.5 kg, 1 kg, 1.5 kg, 2 kg
  Egg preference   Egg / Eggless
  Flavour          Chocolate, Vanilla, Red Velvet
  Filling          Chocolate Ganache, Fruit Filling
  Special extras   Ferrero, Oreo, Premium Decoration
  Shape            Round, Square, Heart
  Add-ons          Candles, Cake Topper

Each option/value may have its own additional price.

### Example live price calculation

  Selection                   Price
  -------------------- ------------
  Base cake                    ₹700
  1 kg size                Included
  Eggless                      +₹80
  Red Velvet                  +₹100
  Premium decoration          +₹150
  Extra chocolate             +₹100
  **Total**              **₹1,130**

The frontend may show an instant estimate, but the server must
recalculate and validate all selected options at checkout.

------------------------------------------------------------------------

# Part III --- Storefront, Shopping & Fulfilment

## Phase 08 --- Storefront: Public Website

Create a modern, responsive public bakery website.

### Pages

  Page                  Functionality
  --------------------- -------------------------------------------------
  Homepage              Hero, featured cakes, trending products, offers
  Cakes                 Full catalogue
  Categories            Browse by cake category
  Product details       Options and customization
  Custom cake           Custom cake request
  Our Story             Bakery introduction
  Gallery               Cake photography
  Contact               Contact and pickup details
  Sign in               Customer login
  Register              Customer registration
  Privacy Policy        Privacy information
  Terms & Conditions    Business terms
  Refund/Cancellation   Shop policies

### Homepage sections

1.  Announcement banner.
2.  Header/navigation.
3.  Hero section.
4.  Featured cakes.
5.  Shop by category.
6.  Trending cakes.
7.  Best sellers.
8.  Custom cake call to action.
9.  Our story.
10. Gallery.
11. Customer reviews.
12. Optional newsletter/offer section.
13. Contact information.
14. Footer.

### Storefront shopping experience

-   Search cakes.
-   Category, price, egg/eggless, and flavour filters.
-   Sorting and pagination.
-   Trending products.
-   Product availability.
-   Add to cart.
-   Wishlist may be added later.

### Dynamic announcement banner

The admin can manage coupon announcements, festival offers, discount
promotions, pickup/delivery announcements, and temporary notices. The
banner should appear consistently across storefront pages.

## Phase 09 --- Shopping Cart & Cake Customization

Customers can add multiple differently customized cakes to one cart.

Each cart item must preserve:

-   Product ID.
-   Product name snapshot.
-   Selected size.
-   Egg/eggless preference.
-   Flavour.
-   Extras.
-   Quantity.
-   Cake message.
-   Special notes.
-   Unit price.
-   Line total.

### Features

-   Add, update, and remove cart items.
-   Change variations.
-   Cart subtotal.
-   Coupon discount.
-   Loyalty redemption.
-   Pickup/delivery charges.
-   Final total.

The same product with a different size or flavour is a different cart
configuration. Do not merge unlike configurations.

## Phase 10 --- Pickup Management & Capacity

### Pickup windows

Illustrative schedule:

  Date     Pickup window     Capacity
  -------- --------------- ----------
  10 Nov   10 AM--12 PM             4
  10 Nov   12 PM--2 PM              5
  10 Nov   4 PM--6 PM               3

### Features

-   Create, edit, and disable pickup windows.
-   Date-specific availability.
-   Daily and slot-level capacity.
-   Preparation lead time.
-   Holiday management and blocked dates.
-   Maximum advance-booking period.
-   Pickup slot reservation.
-   Capacity validation during checkout.

Prevent concurrent checkouts from exceeding capacity. Use PostgreSQL
transactions and suitable row locking or atomic capacity updates.

### Booking calendar

Show daily, weekly, and monthly orders; pickup times; and pending,
confirmed, completed, and cancelled orders.

### Important policy decision

Define whether unpaid orders temporarily reserve a slot, how long the
reservation lasts, and when abandoned reservations expire and release
capacity.

## Phase 11 --- Delivery Management

Delivery is independently configurable.

### Delivery configuration

Admin can create delivery zones using:

-   PIN code.
-   Delivery charge.
-   Minimum order.
-   Free-delivery threshold.
-   Estimated delivery duration.
-   Minimum preparation lead time.
-   Active/inactive status.

Illustrative rules:

  PIN code     Delivery fee   Minimum order
  ---------- -------------- ---------------
  440001                ₹40            ₹300
  440002                ₹50            ₹400
  440003                ₹70            ₹500

### Checkout flow

1.  Customer enters PIN code.
2.  Backend checks serviceability.
3.  Matching delivery rule is returned.
4.  Delivery charge is calculated.
5.  Customer enters complete address.
6.  Customer selects an available delivery date/time if enabled.
7.  Final delivery charge is included in the order.

### Address fields

Customer name, phone, PIN code, house/flat number, street, area,
landmark, city, state, and delivery instructions.

Future enhancement: map-based delivery radius and distance-based
pricing.

------------------------------------------------------------------------

# Part IV --- Payments, Orders & Custom Cakes

## Phase 12 --- UPI QR Payment & Advance Payment System

Customers can pay the mandatory advance or the full order amount. The
bakery admin configures the advance policy.

### Payment settings

``` text
Advance Payment Required: Yes
Advance Percentage: 30%
Allow Full Payment: Yes
Payment Proof Required: Yes
UPI ID: bakery@upi
UPI Recipient: Bakery Name
```

### Illustrative checkout

  Item                          Amount
  --------------------------- --------
  Cake and selected options     ₹1,230
  Advance (30%)                   ₹369
  Full payment option           ₹1,230

### UPI QR workflow

1.  Customer completes checkout.
2.  Server calculates the total.
3.  Server calculates the required advance.
4.  Server creates the order.
5.  Server generates a unique payment reference.
6.  QR is generated from configured UPI details and the selected amount.
7.  Customer downloads the QR.
8.  Customer pays using PhonePe or another UPI application.
9.  Customer uploads a payment screenshot.
10. Customer enters UTR/reference number if available.
11. Admin reviews the proof.
12. Approved payment is recorded in the payment ledger.
13. Remaining balance is recalculated.

### Same-phone and different-phone support

-   **Same phone:** Customer downloads the QR and uses the UPI app's
    scan-from-gallery/upload feature.
-   **Different phones:** Customer displays the QR and scans it using
    the other phone.

### Payment records

Every payment is a separate record.

  Transaction     Amount Status
  ------------- -------- ----------
  Advance           ₹369 Approved
  Balance           ₹500 Approved
  Balance           ₹361 Pending

Remaining balance: ₹1,230 − ₹369 − ₹500 = ₹361.

### Payment proof security

-   Store uploaded proof on Cloudinary.
-   Validate file type and size.
-   Link proof to a payment submission.
-   Record who approved/rejected it and when.
-   Support rejected-proof resubmission.
-   Prevent duplicate UTRs where possible.
-   Never add funds to the payment ledger before approval.

**Critical rule:** A QR scan or uploaded screenshot does not prove that
funds reached the bakery. Manual approval is required initially unless a
verified payment gateway/webhook reconciliation is integrated later.

## Phase 13 --- Order Management & Customer Tracking

### Order lifecycle

1.  Order placed.
2.  Payment review.
3.  Confirmed.
4.  Preparation.
5.  Ready for pickup.
6.  Completed.

Additional states may include payment rejected, awaiting balance, on
hold, cancelled, refunded, and delivery in transit.

Keep **order status** and **payment status** separate. For example:

``` text
Order status: PREPARING
Payment status: PARTIALLY_PAID
```

### Admin orders page

-   All orders and status-based views.
-   Payment-verification queue.
-   Search by order number.
-   Date, order-status, payment-status, and fulfilment filters.
-   Server-side pagination.
-   Order details.
-   Status updates and internal notes.
-   Customer details and payment history.
-   Invoice/receipt download.
-   WhatsApp contact.
-   Pickup address and map link.
-   Cancellation/refund management.

### Customer order tracking

-   View order and selected cake variations.
-   View total, advance paid, and remaining balance.
-   Upload payment proof.
-   Pay remaining balance.
-   Track preparation status.
-   View pickup/delivery details.
-   Contact bakery.
-   Repeat order.

## Phase 14 --- Custom Cake Request System

This is a separate workflow from regular catalogue orders. The customer
requests a design; the bakery reviews it, issues a quotation, and the
customer approves it.

### Customer custom cake form

**Event details** - Celebration reason and event type. - Event date. -
Number of servings. - Desired cake size and shape.

**Cake preferences** - Flavour. - Egg/eggless. - Dietary requirements
and allergies. - Special dietary instructions.

**Budget** - Minimum budget. - Maximum budget. - Budget range.

**Design** - Cake message. - Theme and colour. - Decoration. - Number of
tiers. - Design description and special details. - Up to three
inspiration/reference photos.

**Pickup** - Desired pickup date. - Available pickup slot. - Event-date
linkage. - Special instructions.

Available pickup dates must respect preparation lead time and event
date.

### Admin custom cake management

Statuses:

-   New request.
-   Under review.
-   Need more information.
-   Quotation prepared.
-   Quotation sent.
-   Revision requested.
-   Approved.
-   Rejected.
-   Cancelled.
-   Converted to order.

### Quotation builder

  Component                  Amount
  -------------------- ------------
  Cake base                  ₹1,000
  Premium decoration           ₹500
  Extra tier                   ₹300
  Special design               ₹200
  **Total**              **₹2,000**

Features include quotation validity, advance percentage, pickup
date/time, delivery availability, notes, revisions, version history, and
customer approval/rejection/revision requests.

### Custom cake to order conversion

1.  Freeze the approved quotation version.
2.  Create an order from the request.
3.  Preserve design details and inspiration photos.
4.  Preserve cake message and notes.
5.  Reserve pickup capacity.
6.  Apply payment policy.
7.  Generate QR for advance or full amount.
8.  Link the order to the original custom request.

------------------------------------------------------------------------

# Part V --- Customer Portal, Loyalty & Notifications

## Phase 15 --- Customer Authentication & Account Management

### Features

-   Customer registration, login, and logout.
-   Remember-me policy (up to 30 days, if securely implemented).
-   Password reset.
-   Profile management.
-   Phone number, name, email, and birthday.
-   Address book.
-   Account deletion request.
-   Privacy consent records.

Use secure HTTP-only refresh-token cookies rather than storing
long-lived authentication tokens in localStorage.

### Consent management

Record separate consent for:

-   Terms and conditions.
-   Privacy policy.
-   Marketing communications.
-   Birthday promotions.
-   Browser push notifications.
-   Relevant transactional notifications.

Store customer ID, consent type/status, timestamp, policy version,
source, and revocation timestamp.

Customers must be able to withdraw optional consent and request deletion
of personal data. Financial and tax records may need retention;
implement deletion/anonymization policies rather than blindly deleting
legally required transaction history.

## Phase 16 --- My Account, Orders & Loyalty

### My Account

-   Personal information.
-   Birthday.
-   Saved addresses.
-   Loyalty points.
-   Referral information.
-   Consent settings.
-   Account deletion.
-   Logout.

### Requested loyalty reward structure

  Activity                           Points
  -------------------------------- --------
  Create account                        +25
  First sign-in each day                 +2
  Every ₹100 on completed orders         +1
  Qualified referral                   +100

### Loyalty rules

-   Daily login points are awarded once per calendar day in the shop's
    timezone.
-   Order points are awarded only after completion.
-   Cancelled/refunded orders receive corresponding reversals.
-   Referral points are awarded only after the referred customer meets
    the qualification rule.
-   Prevent duplicate rewards.
-   Use an immutable points ledger rather than simply overwriting the
    balance.

### Loyalty redemption settings

Admin can configure points required, redemption value, maximum points
per order, minimum order amount, eligible products, and expiry policy.

### Birthday rewards

-   Customer adds birthday and gives birthday-promotion consent.
-   System identifies upcoming birthdays.
-   Admin views upcoming birthdays.
-   Admin creates and sends a birthday coupon.
-   Customer receives the offer.

### Referral system

Unique referral code/link, referral history and status, qualification,
points awarded, and fraud prevention.

## Phase 17 --- Customer Notifications & Marketing

### Customer notification preferences

-   Order updates.
-   Payment updates.
-   Offers and promotions.
-   Birthday offers.
-   General bakery updates.
-   Browser push notifications.

Keep transactional and marketing preferences separate.

### Transactional notifications

-   Order received.
-   Payment approved/rejected.
-   Order confirmed.
-   Preparation started.
-   Ready for pickup.
-   Delivery update.
-   Order completed.

### Marketing notifications

-   New products.
-   Special offers.
-   Coupon announcements.
-   Birthday offers.
-   Festival promotions.

### Admin notifications

-   New order.
-   New payment proof.
-   New custom cake request.
-   Quotation approval.
-   Custom cake revision.
-   Order cancellation.
-   Low stock.
-   Birthday reminders.

Features: in-app notifications, browser push, read/unread state, mark as
read, clear individual/all, pagination, load more, and history.

Push delivery must respect notification permission and applicable
consent requirements.

------------------------------------------------------------------------

# Part VI --- Bakery Operations & Production

## Phase 18 --- Kitchen Production Board

Create a dedicated kitchen dashboard.

### Features

-   Today's and tomorrow's production.
-   Upcoming orders.
-   Preparation priority.
-   Cake quantity, flavour, size, and egg preference.
-   Decoration instructions and customer message.
-   Pickup deadline.
-   Preparation status.
-   Ingredient readiness.

### Kitchen workflow

1.  Confirmed orders enter the production queue.
2.  Baker reviews required items.
3.  Preparation begins.
4.  Ingredients are checked.
5.  Preparation status updates.
6.  Decoration begins.
7.  Final quality check.
8.  Cake becomes ready for pickup.

Use Socket.IO for real-time updates when orders or statuses change.

## Phase 19 --- Ingredient Inventory Management

### Features

-   Ingredient master and categories.
-   Units of measurement.
-   Purchase quantity and on-hand quantity.
-   Reorder level and unit cost.
-   Supplier.
-   Stock adjustment.
-   Stock purchase.
-   Stock consumption and wastage.
-   Stock history.
-   Low-stock warnings.
-   Expiry tracking.

Illustrative stock:

  Ingredient       Available   Reorder level
  -------------- ----------- ---------------
  Maida                 5 kg            2 kg
  Sugar                 8 kg            3 kg
  Cocoa powder          1 kg          1.5 kg
  Butter                2 kg            1 kg

Alerts: insufficient ingredients, low stock, unavailable ingredients,
expiring ingredients, and stock adjustment required.

## Phase 20 --- Recipes & Product Costing

Connect catalogue products to ingredient recipes.

Illustrative 1 kg chocolate truffle cake recipe:

  Ingredient     Quantity
  ------------ ----------
  Flour             200 g
  Sugar             150 g
  Cocoa             100 g
  Butter            150 g
  Cream             200 g
  Chocolate         250 g

### Features

-   Recipe creation and versioning.
-   Ingredient quantities.
-   Unit conversion.
-   Recipe and product costing.
-   Add-on costing.
-   Estimated profit.
-   Stock consumption.
-   Preparation-based deductions.

Deduct ingredients when preparation starts according to the configured
stock policy. Do not automatically disable products merely because one
ingredient is low; support configurable availability and substitution
policies.

## Phase 21 --- Expenses & Profitability

### Expense categories

Rent, electricity, gas, packaging, ingredients, delivery, equipment,
marketing, and miscellaneous.

### Features

-   Expense categories and records.
-   Expense dates.
-   Receipt attachments.
-   Monthly expenses.
-   Expense reports.

### Estimated profit calculation

``` text
Net Sales
- Ingredient Cost
- Packaging Cost
- Delivery Cost
- Other Variable Costs
- Recorded Operating Expenses
= Estimated Operating Profit
```

Clearly distinguish estimated operating profit from audited accounting
profit.

------------------------------------------------------------------------

# Part VII --- Customers, Marketing & Intelligence

## Phase 22 --- Customer Management

### Customer list fields

  Field               Description
  ------------------- -----------------------
  Name                Customer name
  Phone               Contact number
  Total orders        Order count
  Lifetime value      Completed order value
  Loyalty             Current points
  Birthday            Birthday
  Marketing consent   Yes/No
  Birthday consent    Yes/No
  Push enabled        Yes/No

### Customer detail page

-   Personal information.
-   Order history.
-   Custom cake requests.
-   Payment history.
-   Loyalty ledger.
-   Referral history.
-   Birthday.
-   Consent records.
-   Internal notes.
-   WhatsApp contact button.

WhatsApp use cases: birthday greetings, coupon offers, order updates,
pickup address, and payment reminders. Do not send promotional messages
without required consent and applicable messaging permissions.

## Phase 23 --- Coupon & Promotion Management

### Features

-   Coupon code and description.
-   Percentage or fixed discount.
-   Minimum order and maximum discount.
-   Total usage limit and per-customer limit.
-   Start/end date.
-   Eligible products/categories.
-   First-order-only and new-customer-only.
-   Birthday-only.
-   Active/inactive.

Illustrative coupon:

``` text
Code: BIRTHDAY15
Type: Percentage
Value: 15%
Minimum Order: ₹500
Maximum Discount: ₹200
Usage Limit: 100
Per Customer: 1
```

Validate coupons on the backend and prevent concurrent redemptions from
exceeding usage limits.

## Phase 24 --- Birthday Management & Automated Offers

### Features

-   Upcoming birthdays.
-   Next 7, 15, and 30 days.
-   Customer birthday list.
-   Birthday offer creation.
-   Birthday coupon generation.
-   Birthday notifications.
-   WhatsApp birthday messages.
-   Birthday offer usage tracking.

Automated reminders must respect customer consent.

## Phase 25 --- Reports & Business Performance

### Dashboard

-   Today's, weekly, and monthly sales.
-   Total orders.
-   Average order value.
-   Pending payments.
-   Outstanding balances.
-   Completed orders.
-   Cancelled orders.

### Product performance

-   Best- and least-selling cakes.
-   Category performance.
-   Revenue per product.
-   Product profitability.
-   Egg vs eggless demand.
-   Size preference.
-   Popular flavours.

### Customer reports

-   New and returning customers.
-   Repeat purchase rate.
-   Customer lifetime value.
-   Loyalty usage.
-   Referral performance.

### Financial reports

-   Sales.
-   Discounts.
-   Refunds.
-   Delivery charges.
-   Ingredient cost.
-   Expenses.
-   Estimated operating profit.

Provide date filters and CSV exports.

------------------------------------------------------------------------

# Part VIII --- Reliability, Security & Production

## Phase 26 --- Backup, Recovery & Data Export

For each bakery:

-   Create PostgreSQL backup.
-   Download backup archive.
-   Backup history and timestamp.
-   Backup size.
-   Restore from uploaded archive.
-   Validate archive.
-   Validate schema compatibility.
-   Restore logs and recovery status.

### Safety requirements

-   Restore must not overwrite another tenant accidentally.
-   Test restores in an isolated database first.
-   Back up the current state before restoration.
-   Restrict restore permissions.
-   Verify data integrity after restoration.

Platform-level backups must separately protect the entire SaaS database.

## Phase 27 --- PWA, Offline Support & Performance Optimization

This phase is important for mobile users and environments where
connectivity is unreliable.

### A. Application splash screen

-   Bakery logo.
-   Brand background.
-   Loading animation.
-   Initial cached-data loading.
-   Server connection check.
-   Application initialization.

### B. Render cold-start handling

1.  Render the React application immediately.
2.  Show cached storefront data.
3.  Display a subtle connecting indicator.
4.  Call a lightweight health endpoint.
5.  Retry with backoff.
6.  Fetch missing or stale data.
7.  Update the cache.
8.  Enable live functionality when the backend is ready.

Do not show a blank screen while the backend wakes up.

### C. IndexedDB caching

Cache relatively stable public data:

-   Product catalogue.
-   Categories.
-   Product images and metadata.
-   Bakery profile.
-   Storefront configuration.
-   Public announcements.
-   Public pages.
-   Non-sensitive browsing information.

Use stale-while-revalidate behaviour.

``` text
Customer opens storefront
        |
        v
Read cached catalogue
        |
        v
Render products immediately
        |
        v
Check server connection
        |
        v
Fetch changed products only
        |
        v
Update IndexedDB
```

### D. Data that must not be authoritative offline

Never use stale cache to authorize:

-   Checkout.
-   Pickup capacity.
-   Delivery serviceability.
-   Payment verification.
-   Loyalty redemption.
-   Coupon redemption.
-   Stock availability.
-   Order confirmation.
-   Custom quotation approval.

Cached customer orders may be displayed read-only, but writes require a
live server.

### E. API optimization

-   Pagination.
-   Search debouncing.
-   Database indexes.
-   Query optimization.
-   Selective API fields.
-   Server-side filtering.
-   Compression.
-   Lazy loading.
-   Image optimization.
-   Cloudinary transformations.
-   HTTP caching.
-   ETags/version-based synchronization.
-   Request deduplication.

### F. Pagination

Use server-side pagination for large lists. Examples:

``` http
GET /api/v1/admin/orders?page=1&limit=20
GET /api/v1/admin/orders?page=2&limit=20
```

Do not load thousands of orders into the browser.

### G. Image optimization

Use Cloudinary transformations for thumbnails, product cards, product
details, gallery images, and custom reference images. Do not load
original large images everywhere.

### H. PWA installation

-   Install prompt.
-   App icons.
-   Manifest.
-   Service worker.
-   Offline fallback.
-   Update notification.
-   Background cache management.

## Phase 28 --- Security, Integration & Quality Assurance

Test complete business workflows, not just isolated pages.

### Multi-tenant testing

-   Bakery A cannot view Bakery B orders.
-   Bakery A cannot view Bakery B customers.
-   Bakery A cannot update Bakery B products.
-   Staff cannot access unauthorized features.
-   Subscription restrictions are enforced on APIs.

### Customer testing

Register, login, browse, search, filter, customize, add to cart, apply
coupon, redeem points, select pickup/delivery, checkout, generate QR,
upload proof, track order, repeat order, and request custom cake.

### Bakery testing

Receive order, review payment, approve/reject payment, update order,
manage capacity, create quotation, approve custom order, prepare cake,
deduct stock, send notification, and complete order.

### Platform testing

Create shop, assign plan, activate subscription, restrict features,
calculate commission, record payments, suspend shop, and restore shop
backup.

### Production readiness

-   Error logging.
-   API monitoring.
-   Scheduled database backups.
-   Restore drills.
-   Security review.
-   Rate limiting.
-   File upload validation.
-   Dependency audit.
-   Production build.
-   Browser testing.
-   Mobile testing.
-   Real-device PWA testing.

------------------------------------------------------------------------

# 3. Database Architecture

The following are logical domains. Actual Prisma models can be split
into multiple schema files if the selected Prisma setup supports it, or
organized by clear module conventions.

  -----------------------------------------------------------------------
  Domain                              Main tables/models
  ----------------------------------- -----------------------------------
  Platform                            `platform_users`, `platform_roles`,
                                      `platform_settings`

  Tenants                             `shops`, `shop_domains`,
                                      `shop_settings`, `shop_users`

  Subscriptions                       `plans`, `plan_features`,
                                      `subscriptions`,
                                      `subscription_invoices`

  Commercial                          `commission_rules`,
                                      `commission_ledger`, `settlements`

  Authentication                      `users`, `refresh_tokens`, `roles`,
                                      `permissions`

  Catalogue                           `categories`, `products`,
                                      `product_images`,
                                      `product_variants`

  Customization                       `product_options`, `option_values`,
                                      `product_prices`

  Storefront                          `banners`, `pages`,
                                      `gallery_images`, `testimonials`

  Shopping                            `carts`, `cart_items`, `wishlists`

  Orders                              `orders`, `order_items`,
                                      `order_status_history`

  Payments                            `payments`, `payment_proofs`,
                                      `payment_ledger`, `refunds`

  Pickup                              `pickup_dates`, `pickup_slots`,
                                      `pickup_reservations`

  Delivery                            `delivery_zones`,
                                      `delivery_pincodes`,
                                      `delivery_addresses`

  Custom cakes                        `custom_cake_requests`,
                                      `custom_cake_images`, `quotations`,
                                      `quotation_items`,
                                      `quotation_revisions`

  Customers                           `customer_profiles`,
                                      `customer_addresses`,
                                      `customer_consents`

  Loyalty                             `loyalty_accounts`,
                                      `loyalty_transactions`, `referrals`

  Marketing                           `coupons`, `coupon_redemptions`,
                                      `birthday_campaigns`

  Notifications                       `notifications`,
                                      `push_subscriptions`,
                                      `notification_preferences`

  Kitchen                             `production_batches`,
                                      `production_items`,
                                      `preparation_tasks`

  Inventory                           `ingredients`, `stock_movements`,
                                      `suppliers`, `purchase_records`

  Recipes                             `recipes`, `recipe_ingredients`,
                                      `recipe_versions`

  Expenses                            `expense_categories`, `expenses`

  Reports                             `report_snapshots` where
                                      appropriate

  System                              `audit_logs`, `backup_records`,
                                      `file_assets`, `idempotency_keys`
  -----------------------------------------------------------------------

### Important database design rules

1.  Every tenant-owned record must have `shop_id`.
2.  Use foreign keys and appropriate unique constraints.
3.  Index common filters such as `shop_id`, `created_at`, `status`, and
    `customer_id`.
4.  Store prices in integer paise, not floating-point numbers.
5.  Use immutable payment and loyalty ledgers.
6.  Store snapshots of product names, selected variations, and prices in
    order items.
7.  Preserve quotation versions.
8.  Record order status changes.
9.  Use transactions for checkout, payments, capacity reservations, and
    stock deductions.
10. Store images in Cloudinary and image metadata/URLs in PostgreSQL.

------------------------------------------------------------------------

# 4. API Structure

Keep backend APIs versioned under `/api/v1`.

``` text
/api/v1
  /platform
    /shops
    /plans
    /subscriptions
    /commissions
    /billing
    /backups

  /auth
    /register
    /login
    /logout
    /refresh

  /storefront
    /shop
    /products
    /categories
    /banners
    /gallery

  /cart
    /items

  /checkout
    /calculate
    /pickup-slots
    /delivery-check
    /place-order

  /orders
    /my-orders
    /:id
    /:id/payments
    /:id/payment-proof

  /custom-cakes
    /requests
    /quotations

  /customer
    /profile
    /addresses
    /loyalty
    /referrals
    /consents

  /admin
    /dashboard
    /orders
    /payments
    /products
    /customers
    /pickup
    /delivery
    /inventory
    /recipes
    /expenses
    /reports
    /notifications
    /settings
```

All admin APIs must validate the current shop, user membership, role,
permission, and subscription entitlement.

------------------------------------------------------------------------

# 5. Complete Customer Journey --- Example

A customer wants a 1 kg eggless chocolate cake for a birthday.

### Step 1 --- Discover

Customer opens the bakery website, sees trending cakes, and searches for
Chocolate Truffle.

### Step 2 --- Customize

Customer selects:

-   1 kg.
-   Eggless.
-   Chocolate flavour.
-   Premium decoration.
-   Message: "Happy Birthday Rahul".

Illustrative price: ₹1,230.

### Step 3 --- Cart

Customer adds the cake and proceeds to checkout.

### Step 4 --- Checkout

Customer chooses pickup and selects 10 November, 4 PM--6 PM. Customer
adds notes and applies a coupon if eligible.

### Step 5 --- Payment

Order total: ₹1,230. Bakery requires 30% advance. Customer chooses ₹369
advance payment. System generates a QR for ₹369.

### Step 6 --- Proof submission

Customer pays through PhonePe and uploads a screenshot. Payment enters
verification review.

### Step 7 --- Admin review

Bakery admin receives a notification, checks the UTR and evidence, and
approves ₹369.

### Step 8 --- Production

The order enters the kitchen production queue. Baker sees flavour, size,
egg preference, and decoration notes.

### Step 9 --- Ready

Cake is prepared. Admin marks it Ready for Pickup. Customer receives a
notification.

### Step 10 --- Balance payment

Customer pays the remaining ₹861. Admin verifies the payment.

### Step 11 --- Completion

Customer collects the cake and admin marks the order Completed.

The system records final payment, awards eligible loyalty points,
updates customer lifetime value and sales reports, records platform
commission, and updates production and stock records.

------------------------------------------------------------------------

# 6. Recommended Development Milestones

  Milestone   Phases   Main outcome
  ----------- -------- ---------------------------------------------
  A           01--04   SaaS platform and commercial foundation
  B           05--07   Bakery administration and catalogue
  C           08--11   Storefront, shopping, pickup, and delivery
  D           12--14   Payments, orders, and custom cakes
  E           15--17   Customer portal, loyalty, and notifications
  F           18--21   Kitchen, inventory, recipes, and expenses
  G           22--25   Marketing, customers, and reports
  H           26--28   Backup, PWA, optimization, and production

### Suggested priorities

**Essential first** - Multi-tenant architecture. - Subscription and
feature management. - Product catalogue. - Storefront. - Cake
customization. - Cart and checkout. - Pickup capacity. - UPI QR
payments. - Payment-proof verification. - Order management. - Custom
cake quotations. - Customer accounts.

**Business growth** - Loyalty points. - Referrals. - Birthday
campaigns. - Coupons. - Customer management. - Notifications. - Delivery
management. - Reports.

**Operational maturity** - Kitchen board. - Inventory. - Recipes and
costing. - Expenses. - Advanced analytics. - Backup and restore. -
Advanced PWA caching.

------------------------------------------------------------------------

# 7. Non-Negotiable Technical Decisions

  -----------------------------------------------------------------------
  Area                                Decision
  ----------------------------------- -----------------------------------
  Tenant architecture                 Shared PostgreSQL database with
                                      tenant-scoped records

  Backend pricing                     Always calculate on server

  Payments                            Separate payment records and
                                      immutable ledger

  UPI                                 Generate a separate amount-specific
                                      QR for each payment

  Payment approval                    Manual verification initially

  Orders                              Snapshot product configuration at
                                      purchase

  Pickup                              Date-level and slot-level capacity

  Delivery                            Admin-configured PIN-code
                                      serviceability

  Custom cake                         Versioned quotation and customer
                                      approval

  Loyalty                             Transaction ledger with duplicate
                                      prevention

  Notifications                       Separate transactional and
                                      marketing preferences

  Offline                             Cache public catalogue; sensitive
                                      writes require server

  Images                              Cloudinary with PostgreSQL metadata

  Database changes                    Sequential Prisma migrations

  Security                            RBAC, tenant isolation, and audit
                                      logs

  Performance                         Pagination, selective fetching, and
                                      cache validation
  -----------------------------------------------------------------------

### Three decisions to finalize early

1.  **Order and payment state separation:** An order can be `PREPARING`
    while payment is `PARTIALLY_PAID`. Do not combine both into one
    status field.
2.  **Pickup capacity and payment expiry:** Decide how long an unpaid
    order reserves a slot and when abandoned reservations are released.
3.  **Commission calculation and settlement:** Define treatment of
    discounts, delivery charges, taxes, partial payments, cancellations,
    and refunds.

------------------------------------------------------------------------

# 8. Recommended Project Structure

``` text
cake-business-saas/
│
├── client/
│   ├── src/
│   │   ├── app/
│   │   ├── components/
│   │   ├── layouts/
│   │   ├── modules/
│   │   │   ├── platform/
│   │   │   ├── storefront/
│   │   │   ├── admin/
│   │   │   ├── customer/
│   │   │   ├── orders/
│   │   │   ├── payments/
│   │   │   ├── custom-cakes/
│   │   │   ├── kitchen/
│   │   │   ├── inventory/
│   │   │   ├── loyalty/
│   │   │   └── reports/
│   │   ├── services/
│   │   ├── hooks/
│   │   ├── contexts/
│   │   ├── cache/
│   │   ├── db/
│   │   └── utils/
│   └── public/
│
├── server/
│   ├── src/
│   │   ├── modules/
│   │   │   ├── platform/
│   │   │   ├── shops/
│   │   │   ├── subscriptions/
│   │   │   ├── commissions/
│   │   │   ├── auth/
│   │   │   ├── products/
│   │   │   ├── storefront/
│   │   │   ├── checkout/
│   │   │   ├── orders/
│   │   │   ├── payments/
│   │   │   ├── custom-cakes/
│   │   │   ├── customers/
│   │   │   ├── loyalty/
│   │   │   ├── notifications/
│   │   │   ├── pickup/
│   │   │   ├── delivery/
│   │   │   ├── kitchen/
│   │   │   ├── inventory/
│   │   │   ├── recipes/
│   │   │   ├── expenses/
│   │   │   └── reports/
│   │   ├── middleware/
│   │   ├── services/
│   │   ├── jobs/
│   │   ├── sockets/
│   │   ├── config/
│   │   └── utils/
│   └── prisma/
│       ├── schema.prisma
│       └── migrations/
│
├── docs/
│   ├── architecture/
│   ├── phases/
│   ├── database/
│   └── deployment/
│
└── README.md
```

------------------------------------------------------------------------

# 9. Implementation Discipline

1.  Complete one phase at a time.
2.  Audit existing code before modifying it.
3.  Preserve all previously implemented features.
4.  Implement frontend and backend together.
5.  Include Prisma migration files for every schema change.
6.  Include API validation and permission checks.
7.  Test the complete workflow.
8.  Fix regressions before moving forward.
9.  Deliver a complete updated ZIP, not only changed files.
10. Include migration commands and exact deployment instructions.
11. Clearly distinguish static checks from actual database, integration,
    and browser testing.
12. Maintain a phase completion record.

For deployed environments:

``` bash
npx prisma migrate deploy
npx prisma generate
```

During development, use Prisma migration development commands to create
new migrations.

------------------------------------------------------------------------

# 10. First Development Activity

The first activity should be a **full audit of the existing Cake Studio
codebase**, including:

-   Client and server folder structures.
-   Existing frontend screens and routes.
-   Existing backend routes, controllers, services, and middleware.
-   Prisma schema and migration history.
-   Existing authentication and tenant-isolation implementation.
-   Implemented features mapped against all 28 phases.
-   Known bugs, incomplete workflows, and technical debt.
-   Existing tests and actual test coverage.
-   Deployment configuration and environment variables (without exposing
    secrets).

The audit should produce:

1.  A phase-by-phase implementation status: Complete, Partial, Not
    Started, or Needs Refactoring.
2.  A list of files/modules to preserve.
3.  A list of bugs and architectural risks.
4.  A gap analysis against this roadmap.
5.  The exact next implementation task, with dependencies and acceptance
    criteria.

Do not start by rebuilding the project. First establish what already
works, then continue from the correct phase.

------------------------------------------------------------------------

## Final Product Principle

This roadmap describes one connected business system, not 28 unrelated
features.

-   Loyalty depends on customer accounts and completed orders.
-   Recipe costing depends on inventory and catalogue products.
-   Kitchen production depends on confirmed orders.
-   Commission depends on reliable order and payment ledgers.
-   Delivery checkout depends on delivery configuration.
-   Custom cake conversion depends on quotations, pickup capacity, and
    payments.
-   PWA caching depends on stable API contracts and clear data
    ownership.

Respecting these dependencies will reduce rework and prevent major
restructuring later.
