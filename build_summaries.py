"""Pre-aggregate dashboard rollups into small summary_* tables.

At a few million orders, running the dashboard's GROUP BY / JOIN queries on
every page load is slow. These summary tables are tiny (a few dozen rows) and
let the API serve the dashboard instantly. Rebuild them whenever the data
changes (seed.py and bulk_add.py call this automatically).

Run:  python3 build_summaries.py
Self-contained (stdlib only) so it can be imported without side effects.
"""

import os
import sqlite3
import time

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pos.db")

# A temp table of line items belonging to completed orders (with category) is
# built once, then the per-category / per-product rollups read from it instead
# of re-joining 4M+ rows each time.
BUILD_SQL = """
PRAGMA temp_store = MEMORY;

DROP TABLE IF EXISTS summary_kpis;
DROP TABLE IF EXISTS summary_revenue_by_month;
DROP TABLE IF EXISTS summary_revenue_by_category;
DROP TABLE IF EXISTS summary_top_products;
DROP TABLE IF EXISTS summary_status;
DROP TABLE IF EXISTS summary_payment;
DROP TABLE IF EXISTS summary_city;

CREATE TEMP TABLE tmp_citems AS
  SELECT oi.product_id AS product_id, p.name AS name, p.category AS category,
         oi.quantity AS quantity, oi.line_total AS line_total
  FROM order_items oi
  JOIN orders   o ON o.id = oi.order_id
  JOIN products p ON p.id = oi.product_id
  WHERE o.status = 'completed';

CREATE TABLE summary_revenue_by_category AS
  SELECT category,
         ROUND(SUM(line_total), 2) AS revenue,
         SUM(quantity)             AS units
  FROM tmp_citems GROUP BY category ORDER BY revenue DESC;

CREATE TABLE summary_top_products AS
  SELECT name,
         SUM(quantity)             AS units,
         ROUND(SUM(line_total), 2) AS revenue
  FROM tmp_citems GROUP BY product_id ORDER BY revenue DESC LIMIT 8;

CREATE TABLE summary_revenue_by_month AS
  SELECT strftime('%Y-%m', order_date) AS month,
         ROUND(SUM(total_amount), 2)   AS revenue,
         COUNT(*)                      AS orders
  FROM orders WHERE status = 'completed'
  GROUP BY month ORDER BY month;

CREATE TABLE summary_status AS
  SELECT status, COUNT(*) AS orders, ROUND(SUM(total_amount), 2) AS revenue
  FROM orders GROUP BY status ORDER BY orders DESC;

CREATE TABLE summary_payment AS
  SELECT payment_method AS method, COUNT(*) AS orders,
         ROUND(SUM(total_amount), 2) AS revenue
  FROM orders WHERE status = 'completed'
  GROUP BY payment_method ORDER BY revenue DESC;

CREATE TABLE summary_city AS
  SELECT c.city AS city, ROUND(SUM(o.total_amount), 2) AS revenue,
         COUNT(*) AS orders
  FROM orders o JOIN customers c ON c.id = o.customer_id
  WHERE o.status = 'completed'
  GROUP BY c.city ORDER BY revenue DESC LIMIT 8;

CREATE TABLE summary_kpis AS
  SELECT
    (SELECT COUNT(*)                    FROM orders WHERE status = 'completed') AS orders,
    (SELECT ROUND(SUM(total_amount), 2) FROM orders WHERE status = 'completed') AS revenue,
    (SELECT ROUND(AVG(total_amount), 2) FROM orders WHERE status = 'completed') AS avgOrder,
    (SELECT COUNT(*)                    FROM customers)                         AS customers,
    (SELECT SUM(quantity)               FROM tmp_citems)                        AS units;

DROP TABLE tmp_citems;
"""


def build_summaries(conn):
    """(Re)build all summary_* tables on an open connection."""
    conn.execute("PRAGMA cache_size = -200000")  # ~200MB during the build
    conn.executescript(BUILD_SQL)
    conn.execute("ANALYZE")
    conn.commit()


def main():
    if not os.path.exists(DB_PATH):
        raise SystemExit(f"pos.db not found at {DB_PATH} — run `python3 seed.py` first.")

    t0 = time.time()
    conn = sqlite3.connect(DB_PATH)
    try:
        build_summaries(conn)
        tables = [r[0] for r in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' "
            "AND name LIKE 'summary_%' ORDER BY name"
        ).fetchall()]
        print(f"Built {len(tables)} summary tables in {time.time() - t0:,.1f}s:")
        for t in tables:
            n = conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            print(f"  {t:<28} {n:>3} rows")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
