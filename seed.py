"""Generate a local SQLite database (pos.db) with realistic POS data.

Creates: products, customers, orders, order_items.
Seeds 1,000 orders spread over the last 12 months.

Run:  python3 seed.py
Uses only the Python standard library (sqlite3, random, datetime).
"""

import os
import random
import sqlite3
from datetime import datetime, timedelta

from build_summaries import build_summaries

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pos.db")
NUM_ORDERS = 1000
SEED = 42  # fixed seed -> reproducible data

random.seed(SEED)

# --- Reference data -------------------------------------------------------

PRODUCTS = [
    # (name, category, price)
    ("Espresso",            "Beverages",   2.50),
    ("Cappuccino",          "Beverages",   3.75),
    ("Latte",               "Beverages",   4.00),
    ("Cold Brew",           "Beverages",   4.25),
    ("Green Tea",           "Beverages",   2.75),
    ("Orange Juice",        "Beverages",   3.50),
    ("Bottled Water",       "Beverages",   1.50),
    ("Croissant",           "Bakery",      3.25),
    ("Blueberry Muffin",    "Bakery",      3.00),
    ("Chocolate Cookie",    "Bakery",      2.25),
    ("Bagel",               "Bakery",      2.75),
    ("Cinnamon Roll",       "Bakery",      3.95),
    ("Ham & Cheese Sandwich", "Food",      6.50),
    ("Veggie Wrap",         "Food",        6.00),
    ("Caesar Salad",        "Food",        7.25),
    ("Soup of the Day",     "Food",        5.50),
    ("Margherita Pizza",    "Food",        9.75),
    ("Pasta Bowl",          "Food",        8.50),
    ("Yogurt Parfait",      "Snacks",      4.50),
    ("Fruit Cup",           "Snacks",      3.75),
    ("Mixed Nuts",          "Snacks",      2.95),
    ("Potato Chips",        "Snacks",      1.95),
    ("Granola Bar",         "Snacks",      1.75),
    ("Coffee Mug",          "Merchandise", 12.00),
    ("Reusable Bottle",     "Merchandise", 18.00),
    ("Tote Bag",            "Merchandise", 9.50),
    ("Gift Card $25",       "Merchandise", 25.00),
    ("Whole Bean Coffee 1lb", "Merchandise", 16.50),
]

CATEGORIES_WEIGHTS = {
    "Beverages":   0.45,
    "Bakery":      0.20,
    "Food":        0.20,
    "Snacks":      0.12,
    "Merchandise": 0.03,
}

FIRST_NAMES = [
    "Emma", "Liam", "Olivia", "Noah", "Ava", "Ethan", "Sophia", "Mason",
    "Isabella", "Lucas", "Mia", "Logan", "Charlotte", "James", "Amelia",
    "Benjamin", "Harper", "Elijah", "Evelyn", "Henry", "Abigail", "Alex",
    "Maria", "Sergiu", "Andrei", "Elena", "Victor", "Diana", "Pavel", "Nina",
]
LAST_NAMES = [
    "Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller",
    "Davis", "Rodriguez", "Martinez", "Popescu", "Ionescu", "Volkov",
    "Petrov", "Novak", "Kowalski", "Schmidt", "Rossi", "Dubois", "Nguyen",
]
CITIES = [
    "Chisinau", "Bucharest", "Berlin", "Madrid", "Paris", "Rome", "Warsaw",
    "Vienna", "Prague", "Amsterdam", "Lisbon", "Dublin",
]

PAYMENT_METHODS = ["Card", "Cash", "Mobile"]
PAYMENT_WEIGHTS = [0.62, 0.23, 0.15]

# Most orders complete; some refunded/cancelled for realistic analytics.
STATUSES = ["completed", "refunded", "cancelled"]
STATUS_WEIGHTS = [0.90, 0.05, 0.05]


# --- Schema ---------------------------------------------------------------

SCHEMA = """
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS customers;
DROP TABLE IF EXISTS products;

CREATE TABLE products (
    id        INTEGER PRIMARY KEY,
    name      TEXT    NOT NULL,
    category  TEXT    NOT NULL,
    price     REAL    NOT NULL
);

CREATE TABLE customers (
    id          INTEGER PRIMARY KEY,
    name        TEXT    NOT NULL,
    email       TEXT    NOT NULL UNIQUE,
    city        TEXT    NOT NULL,
    created_at  TEXT    NOT NULL
);

CREATE TABLE orders (
    id              INTEGER PRIMARY KEY,
    customer_id     INTEGER NOT NULL REFERENCES customers(id),
    order_date      TEXT    NOT NULL,
    status          TEXT    NOT NULL,
    payment_method  TEXT    NOT NULL,
    total_amount    REAL    NOT NULL
);

CREATE TABLE order_items (
    id          INTEGER PRIMARY KEY,
    order_id    INTEGER NOT NULL REFERENCES orders(id),
    product_id  INTEGER NOT NULL REFERENCES products(id),
    quantity    INTEGER NOT NULL,
    unit_price  REAL    NOT NULL,
    line_total  REAL    NOT NULL
);

CREATE INDEX idx_orders_date     ON orders(order_date);
CREATE INDEX idx_orders_customer ON orders(customer_id);
CREATE INDEX idx_items_order     ON order_items(order_id);
CREATE INDEX idx_items_product   ON order_items(product_id);
"""


def build_products(conn):
    rows = [(i + 1, name, cat, price) for i, (name, cat, price) in enumerate(PRODUCTS)]
    conn.executemany(
        "INSERT INTO products (id, name, category, price) VALUES (?, ?, ?, ?)", rows
    )
    return rows


def build_customers(conn, n=150):
    rows = []
    used_emails = set()
    start = datetime.now() - timedelta(days=540)
    for cid in range(1, n + 1):
        first = random.choice(FIRST_NAMES)
        last = random.choice(LAST_NAMES)
        name = f"{first} {last}"
        base = f"{first}.{last}".lower()
        email = f"{base}@example.com"
        suffix = 1
        while email in used_emails:
            suffix += 1
            email = f"{base}{suffix}@example.com"
        used_emails.add(email)
        created = start + timedelta(days=random.randint(0, 540),
                                    seconds=random.randint(0, 86399))
        rows.append((cid, name, email, random.choice(CITIES),
                     created.strftime("%Y-%m-%d %H:%M:%S")))
    conn.executemany(
        "INSERT INTO customers (id, name, email, city, created_at) "
        "VALUES (?, ?, ?, ?, ?)", rows
    )
    return rows


def weighted_products(products):
    """Return parallel lists of products and selection weights by category."""
    weights = []
    for _, _, cat, _ in products:
        weights.append(CATEGORIES_WEIGHTS.get(cat, 0.05))
    return weights


def random_order_datetime():
    """A datetime within the last 365 days, biased toward business hours."""
    days_ago = random.randint(0, 364)
    day = datetime.now() - timedelta(days=days_ago)
    # business hours 7:00-20:00, lunch peak around 12-13
    hour = random.choices(
        population=list(range(7, 21)),
        weights=[3, 6, 7, 5, 6, 9, 10, 7, 5, 5, 6, 7, 5, 3],
    )[0]
    return day.replace(hour=hour, minute=random.randint(0, 59),
                       second=random.randint(0, 59), microsecond=0)


def build_orders(conn, products, customers):
    prod_weights = weighted_products(products)
    order_rows = []
    item_rows = []
    item_id = 0

    for oid in range(1, NUM_ORDERS + 1):
        cust = random.choice(customers)
        when = random_order_datetime()
        status = random.choices(STATUSES, STATUS_WEIGHTS)[0]
        payment = random.choices(PAYMENT_METHODS, PAYMENT_WEIGHTS)[0]

        # 1-5 distinct line items
        n_items = random.choices([1, 2, 3, 4, 5], [0.35, 0.30, 0.20, 0.10, 0.05])[0]
        chosen = random.choices(products, weights=prod_weights, k=n_items)
        seen = set()
        total = 0.0
        for prod in chosen:
            pid, _, _, price = prod
            if pid in seen:
                continue
            seen.add(pid)
            qty = random.choices([1, 2, 3, 4], [0.6, 0.25, 0.1, 0.05])[0]
            line_total = round(price * qty, 2)
            total += line_total
            item_id += 1
            item_rows.append((item_id, oid, pid, qty, price, line_total))

        total = round(total, 2)
        order_rows.append((oid, cust[0], when.strftime("%Y-%m-%d %H:%M:%S"),
                           status, payment, total))

    conn.executemany(
        "INSERT INTO orders (id, customer_id, order_date, status, "
        "payment_method, total_amount) VALUES (?, ?, ?, ?, ?, ?)", order_rows
    )
    conn.executemany(
        "INSERT INTO order_items (id, order_id, product_id, quantity, "
        "unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?)", item_rows
    )
    return order_rows, item_rows


def main():
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)

    conn = sqlite3.connect(DB_PATH)
    try:
        conn.executescript(SCHEMA)
        products = build_products(conn)
        customers = build_customers(conn)
        orders, items = build_orders(conn, products, customers)
        conn.commit()

        build_summaries(conn)  # keep dashboard rollups in sync

        rev = conn.execute(
            "SELECT ROUND(SUM(total_amount), 2) FROM orders WHERE status='completed'"
        ).fetchone()[0]
        print(f"Created {DB_PATH}")
        print(f"  products   : {len(products)}")
        print(f"  customers  : {len(customers)}")
        print(f"  orders     : {len(orders)}")
        print(f"  order_items: {len(items)}")
        print(f"  completed revenue: ${rev:,.2f}")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
