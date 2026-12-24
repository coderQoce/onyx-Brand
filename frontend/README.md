# ONYX frontend

React 19, TypeScript, Vite, Tailwind CSS, Redux Toolkit, and RTK Query. Cart
and wishlist selections persist in browser local storage. The API origin is
configured with `VITE_API_URL`; no backend secrets belong in this package.

At the project root run `npm run install:all` and `npm run dev`. For a
standalone run, copy `.env.example` to `.env`, install dependencies, then run
`npm run dev`. Set `VITE_USE_DEMO_CATALOG=false` to use the connected catalog.

Routes include the homepage, shop and search, product details and reviews,
cart and Stripe handoff, wishlist, payment confirmation, and the admin
dashboard. The signed-in account area provides orders and printable receipts,
returns, saved addresses and wishlist, profile and size preferences, reviews,
notifications, support messages, and privacy tools. The account navigation
becomes a slide-in drawer on mobile. The admin API still checks each access
token and `profiles.is_admin` on the server.

Run the production compile with `node_modules/.bin/tsc --noEmit` followed by
`node_modules/.bin/vite build` (or the equivalent commands on Windows).
