# CRAEV OrderHub

Order-to-dispatch system for a bakery manufacturer: customers and tuck-shop counters place daily orders, and production, dispatch and finance work from the same live data.

**Stack:** React + TypeScript + Tailwind (Vite) · Supabase Postgres, Auth, Row Level Security and Edge Functions · Asia/Kolkata (IST).

## Roles

| Role | Can do |
|---|---|
| Super Admin | Everything: users, customers, products, customer prices, cutoff, lock/reopen, reports, audit log, settings |
| Customer / Counter | See only their assigned products and their own prices, place and edit orders before cutoff, see own history and status |
| Production | Consolidated product-wise requirements per delivery date, update produced quantity and status |
| Dispatch | Customer-wise packing lists, packed/dispatched quantities, packed → dispatched → delivered, dispatch date and remarks |
| Finance | Order values, daily/customer/product reports, Excel and CSV exports, invoice references (read only on prices and quantities) |

All permissions are enforced in the database (RLS policies, triggers and `SECURITY DEFINER` functions), not only in the UI:

- Order line prices are always taken from `customer_products` by a trigger; the browser cannot set a price.
- Customers can only touch their own orders, only while status is draft/pending and before cutoff.
- Orders auto-lock at cutoff (pg_cron every 5 minutes) or by an admin for a whole delivery date.
- Status changes by production/dispatch go through `set_order_status`, which checks the allowed transitions per role.
- Every insert/update/delete on business tables is written to `audit_logs`.

## Project layout

```
supabase/
  migrations/        schema, RLS, functions (applied to project uicmitrweluwfhkfvzlm)
  functions/admin-users/   Edge Function for creating/deactivating users (uses the service-role key server-side only)
  tests/rls_test.sql       role-by-role permission tests (run against a scratch database)
  tests/e2e_roles.mjs      40 end-to-end checks against the live API (ADMIN_EMAIL=… ADMIN_PASSWORD=… node e2e_roles.mjs); cleans up after itself
web/                 React app
```

## Run locally

```bash
cd web
cp .env.example .env.local   # Supabase URL + publishable key (safe for the browser)
npm install
npm run dev
```

Never put the service-role key in `web/`. It is only available inside the Edge Function runtime.

## Cutoff

Settings → Order cutoff. Default: 10:00 PM IST, one day before the delivery date. A customer record can override the time.
