"""Append a large batch of additional orders to an existing pos.db.

Reuses the product catalog, customers, and the same value distributions as
seed.py, then bulk-inserts new orders + order_items in batches.

Run:  python3 bulk_add.py            # adds 2,000,000 orders (default)
      python3 bulk_add.py 500000     # adds a custom amount

Indexes are dropped before the load and rebuilt once at the end (far faster
than maintaining them per row). Uses only the Python standard library.
"""

import os
import random
import sqlite3
import sys
import time

from build_summaries import build_summaries
from seed import (
    DB_PATH,
    CATEGORIES_WEIGHTS,
    PAYMENT_METHODS,
    PAYMENT_WEIGHTS,
    STATUSES,
    STATUS_WEIGHTS,
    random_order_datetime,
)

N = int(sys.argv[1].replace("_", "").replace(",", "")) if len(sys.argv) > 1 else 2_000_000
BATCH = 100_000
random.seed(2026)


def gen_batch(count, start_oid, start_iid, products, prod_weights, customer_ids):
    """Build `count` orders (and their items) as plain tuples for executemany."""
    # localize hot lookups for speed
    choice = random.choice
    choices = random.choices
    orders = []
    items = []
    oid = start_oid
    iid = start_iid

    n_items_pop = [1, 2, 3, 4, 5]
    n_items_w = [0.35, 0.30, 0.20, 0.10, 0.05]
    qty_pop = [1, 2, 3, 4]
    qty_w = [0.6, 0.25, 0.1, 0.05]

    for _ in range(count):
        oid += 1
        cid = choice(customer_ids)
        when = random_order_datetime().strftime("%Y-%m-%d %H:%M:%S")
        status = choices(STATUSES, STATUS_WEIGHTS)[0]
        payment = choices(PAYMENT_METHODS, PAYMENT_WEIGHTS)[0]

        n_items = choices(n_items_pop, n_items_w)[0]
        chosen = choices(products, weights=prod_weights, k=n_items)
        seen = set()
        total = 0.0
        for pid, price in chosen:
            if pid in seen:
                continue
            seen.add(pid)
            qty = choices(qty_pop, qty_w)[0]
            line_total = round(price * qty, 2)
            total += line_total
            iid += 1
            items.append((iid, oid, pid, qty, price, line_total))

        orders.append((oid, cid, when, status, payment, round(total, 2)))

    return orders, items, oid, iid


def main():
    if not os.path.exists(DB_PATH):
        sys.exit(f"pos.db not found at {DB_PATH} — run `python3 seed.py` first.")

    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA synchronous = OFF")
    conn.execute("PRAGMA journal_mode = MEMORY")
    conn.execute("PRAGMA temp_store = MEMORY")
    conn.execute("PRAGMA cache_size = -200000")  # ~200MB page cache

    rows = conn.execute("SELECT id, price, category FROM products").fetchall()
    products = [(r[0], r[1]) for r in rows]  # (id, price)
    prod_weights = [CATEGORIES_WEIGHTS.get(r[2], 0.05) for r in rows]
    customer_ids = [r[0] for r in conn.execute("SELECT id FROM customers").fetchall()]

    start_orders = conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
    oid = conn.execute("SELECT COALESCE(MAX(id), 0) FROM orders").fetchone()[0]
    iid = conn.execute("SELECT COALESCE(MAX(id), 0) FROM order_items").fetchone()[0]

    print(f"Adding {N:,} orders to {DB_PATH} (currently {start_orders:,} orders)")

    # Drop indexes for a much faster bulk load; rebuilt at the end.
    for idx in (
        "idx_orders_date", "idx_orders_customer",
        "idx_items_order", "idx_items_product",
    ):
        conn.execute(f"DROP INDEX IF EXISTS {idx}")

    insert_order = (
        "INSERT INTO orders (id, customer_id, order_date, status, "
        "payment_method, total_amount) VALUES (?, ?, ?, ?, ?, ?)"
    )
    insert_item = (
        "INSERT INTO order_items (id, order_id, product_id, quantity, "
        "unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?)"
    )

    t0 = time.time()
    done = 0
    total_items = 0
    while done < N:
        count = min(BATCH, N - done)
        orders, items, oid, iid = gen_batch(
            count, oid, iid, products, prod_weights, customer_ids
        )
        conn.execute("BEGIN")
        conn.executemany(insert_order, orders)
        conn.executemany(insert_item, items)
        conn.commit()

        done += count
        total_items += len(items)
        elapsed = time.time() - t0
        rate = done / elapsed if elapsed else 0
        print(
            f"  {done:>10,} / {N:,} orders  "
            f"({rate:,.0f} orders/s, {elapsed:,.0f}s elapsed)",
            flush=True,
        )

    print("Rebuilding indexes…", flush=True)
    conn.execute("CREATE INDEX idx_orders_date ON orders(order_date)")
    conn.execute("CREATE INDEX idx_orders_customer ON orders(customer_id)")
    conn.execute("CREATE INDEX idx_orders_status_date ON orders(status, order_date)")
    conn.execute("CREATE INDEX idx_items_order ON order_items(order_id)")
    conn.execute("CREATE INDEX idx_items_product ON order_items(product_id)")
    conn.execute("ANALYZE")
    conn.commit()

    print("Rebuilding dashboard summaries…", flush=True)
    build_summaries(conn)  # keep dashboard rollups in sync

    final_orders = conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
    final_items = conn.execute("SELECT COUNT(*) FROM order_items").fetchone()[0]
    conn.close()

    size_mb = os.path.getsize(DB_PATH) / (1024 * 1024)
    print(
        f"\nDone in {time.time() - t0:,.0f}s\n"
        f"  orders     : {final_orders:,}\n"
        f"  order_items: {final_items:,}\n"
        f"  db size    : {size_mb:,.1f} MB"
    )


if __name__ == "__main__":
    main()
