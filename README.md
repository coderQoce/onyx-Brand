# ONYX

ONYX is a two-package streetwear shop built with React/Vite, Redux Toolkit and
RTK Query, Express, Supabase, and Stripe Checkout. Supabase Postgres is the only
database. Frontend and backend dependencies and environment files stay separate.

## Requirements

- Node.js 20.19+ or 22.12+ and npm
- A Supabase project
- A Stripe account for live Checkout (Stripe test mode is suitable for local work)

## Run locally

1. Install all three packages: `npm run install:all`.
2. Copy `frontend/.env.example` to `frontend/.env` and set `VITE_API_URL` to
   the API origin, normally `http://localhost:3000`.
3. Copy `backend/.env.example` to `backend/.env`. Set the Supabase project URL,
   service-role key, and frontend URL. Keep the service-role key and Stripe
   secrets only in the backend file.
4. Apply the Supabase migrations described in `backend/README.md`.
5. Run `npm run seed --prefix backend` to add sample catalog items and, when
   seed admin credentials are set, an admin user.
6. Run `npm run dev` at the project root. Vite uses port 5173 and the API uses
   port 3000.

The initial frontend env enables a local demo catalog for browsing the home
page. Set `VITE_USE_DEMO_CATALOG=false` to load the live Supabase catalog via
the Express API.

## Packages

- [`frontend/README.md`](frontend/README.md): routes, UI, and frontend setup.
- [`backend/README.md`](backend/README.md): migrations, API, seeding, Stripe,
  and test instructions.

## Main routes

- `/` — homepage, new arrivals, bestseller rail, newsletter.
- `/shop` and `/search?q=...` — catalog and search.
- `/products/:id`, `/cart`, `/wishlist` — product, cart, and wishlist.
- `/login`, `/account` — authentication and the customer account area.
- `/account/orders`, `/account/returns`, `/account/addresses`,
  `/account/profile`, `/account/size-profile`, `/account/notifications`,
  `/account/reviews`, `/account/support`, `/account/privacy` — account tools.
- `/order-success` — Stripe payment confirmation.
- `/admin` — product, category, image, and order management for admins.
