# POS Analytics Dashboard

A local point-of-sale analytics dashboard backed by a SQLite database.

- **Data**: `pos.db` — currently **2,001,000 orders**, ~4.2M line items, 28 products, 150 customers (~460 MB).
- **Backend**: Express + Node's built-in `node:sqlite` (no native deps), serves JSON from `pos.db`.
- **Frontend**: Vite + React + Tailwind v4 + Recharts.

At this scale the dashboard reads pre-aggregated `summary_*` tables (see
[Performance](#performance)) so it loads in milliseconds instead of running
multi-second GROUP BY/JOIN queries on every request.

## Run

```bash
npm install          # one-time
npm run dev          # starts API (:3001) + Vite (:5173)
```

Open http://localhost:5173

`npm run dev` runs both processes via `concurrently`; Vite proxies `/api/*` to the API.

## Regenerate / grow the database

Zero-dependency Python scripts (stdlib only). Each one rebuilds the `summary_*`
tables automatically when it finishes, so the dashboard never shows stale totals.

```bash
python3 seed.py             # rebuild pos.db from scratch (1,000 orders)
python3 bulk_add.py         # append 2,000,000 more orders (default)
python3 bulk_add.py 500000  # append a custom number of orders
python3 build_summaries.py  # rebuild dashboard rollups only (no new data)
```

## Scripts

| Command          | Description                                  |
| ---------------- | -------------------------------------------- |
| `npm run dev`    | API + frontend (development)                 |
| `npm run server` | API only (`http://localhost:3001`)           |
| `npm run build`  | Production build to `dist/`                  |
| `npm run preview`| Preview the production build                 |
| `npm run seed`   | Rebuild `pos.db` from scratch                |

For a single-process production run: `npm run build && npm run server` (the API
serves the built frontend from `dist/` on port 3001).

## Schema

```
products(id, name, category, price)
customers(id, name, email, city, created_at)
orders(id, customer_id, order_date, status, payment_method, total_amount)
order_items(id, order_id, product_id, quantity, unit_price, line_total)
```

## API

| Endpoint                    | Returns                                                        |
| --------------------------- | -------------------------------------------------------------- |
| `GET /api/dashboard`        | KPIs + aggregates (by month, category, product, status, …)     |
| `GET /api/orders`           | Paginated order list. Query: `limit`, `offset`, `status`, `search` |

## Performance

`/api/dashboard` reads small pre-aggregated tables built by `build_summaries.py`:

```
summary_kpis              summary_status
summary_revenue_by_month  summary_payment
summary_revenue_by_category   summary_city
summary_top_products
```

If those tables are absent (e.g. a fresh DB with no summaries), the API falls
back to computing the aggregates live — fine for small datasets. `/api/orders`
is always live (indexed, paginated). Indexes are dropped during bulk loads and
rebuilt once at the end for speed.

## Notes

- The API reads `pos.db` read-only and defaults to port 3001 (override with `API_PORT`).
- Revenue metrics count `completed` orders only; status breakdown includes all.
- `pos.db` is git-ignored; regenerate it with the Python scripts above.
