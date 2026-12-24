# ONYX backend

Express API with Zod validation, Helmet, rate limits, restricted CORS, and
Supabase Postgres/Auth/Storage. Stripe secret configuration stays in this
package's `.env` only.

## Supabase setup

1. Create a Supabase project and copy its project URL, anon key, and service-role
   key to `backend/.env`. Do not put the service-role key in frontend variables.
2. From this directory, link and push migrations:

   ```powershell
   npx supabase link --project-ref <project-ref>
   npx supabase db push
   ```

   `20261221210000_initial_schema.sql` creates the catalog, orders, reviews,
   RLS, signup profile trigger, and public `product-images` bucket.
   `20261222120000_checkout_completion.sql` adds atomic paid-order completion.
   `20261223003000_customer_account.sql` adds customer profile fields,
   addresses, wishlist, returns, notification preferences, support messages,
   avatar storage, and the account-related RLS policies/functions.
   `20261223010000_admin_operations.sql` adds admin catalog, inventory,
   customer, review, discount, homepage, and manual order/return operations.
   `20261223020000_admin_settings.sql` adds store settings, staff roles, email
   template storage, and activity history.
   `20261223030000_variant_stock_checkout.sql` adds per-size/colour stock and
   updates paid-order stock handling.
   `20261223040000_product_cost_profit.sql` adds product unit cost and stores a
   cost snapshot on each new order item for gross product profit reporting.
3. Set `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, and optionally
   `SEED_ADMIN_NAME` in `.env`, then run `npm run seed`. The command upserts the
   sample categories and products and creates/marks the configured admin.

## Supabase Auth email setup

Set the Supabase Auth Site URL to the frontend origin and allow the frontend
URLs `/login?verified=1` and `/reset-password` in the redirect URL list. Enable
email confirmation to require verification after registration, and configure
SMTP for reliable delivery.

The password recovery page expects a `token_hash` query parameter. Configure
the Supabase password recovery email template to link to:

```html
<a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=recovery">Reset password</a>
```

The backend verifies the one-time recovery token before changing the password.

## Environment

Copy `.env.example` to `.env`. Configure `FRONTEND_URL` to the exact browser
origin, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. For Stripe, configure
`STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. `SHIPPING_COUNTRIES` is a
comma-separated ISO country list (default `US`); `CURRENCY` is a three-letter
code (default `USD`). Saved admin shipping countries, rates, and free-shipping
thresholds are now used when creating Stripe Checkout sessions. Saved tax rules
remain informational; configure tax collection in Stripe before using ONYX for
real orders.

## API

- Public: `GET /api/categories`, `GET /api/products` (page, category, keyword,
  sort), `GET /api/products/newest`, `GET /api/products/bestsellers`,
  `GET /api/products/:id`, and `POST /api/newsletter`.
- Auth: `POST /api/auth/register`, `POST /api/auth/login`, and protected
  `GET /api/auth/me`.
- Customer: protected order list/details, `POST /api/checkout-session`,
  `GET /api/verify-payment/:id`, review submission after a paid
  purchase and edit, cancellation with an idempotent full Stripe refund before
  shipment, account profile and avatar, addresses, wishlist, return requests,
  notification preferences, support messages, and privacy export/deletion.
- Account endpoints are mounted under `/api/account`; customer rows are
  filtered by the authenticated user and the new tables have RLS policies.
- Admin: product/category CRUD, paginated order list/details and status
  changes, and JPG/PNG uploads up to 5 MB under `/api/admin`.
- Phase C admin operations are implemented in `src/routes/admin-operations.js`.
  Mount that router under `/api/admin` after `requireAuth` and `requireAdmin`,
  before the legacy `src/routes/admin.js` router and its not-found handler.
  Both routers enforce `requireAdminPermission` using the role set by the
  parent integration. Public homepage content is available from
  `GET /api/homepage-content`; a pipe (`|`) in hero text separates rendered
  lines. Missing content uses the same static defaults as the homepage.
- Admin order cancellation/refund routes only cancel orders or record that a
  refund was handled manually; they never call Stripe. A paid-order cancel
  without a manual refund confirmation returns `refund_status:
  manual_required`; marking a separately handled refund sets `manual_complete`.
- Stripe: `POST /api/webhook` verifies the raw body signature. Completed
  sessions call the SQL function, which creates the order once and decrements
  stock in the same database transaction.

Checkout accepts product IDs, quantity, size, colour, and shipping address.
Prices and stock are read from Supabase on the server; browser totals are not
trusted.

## Stripe local webhook and tests

Install the [Stripe CLI](https://docs.stripe.com/stripe-cli), sign in, then
forward events to the API:

```powershell
stripe listen --forward-to localhost:3000/api/webhook
```

Copy the CLI's webhook signing secret into `STRIPE_WEBHOOK_SECRET`. Use Stripe
test mode and a Stripe test card such as `4242 4242 4242 4242`, a future expiry,
and any CVC. Run the backend unit tests with `node --test` or `npm test`.
