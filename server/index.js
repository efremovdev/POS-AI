import express from "express";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { existsSync } from "node:fs";
import { registerChat } from "./chat.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const DB_PATH = join(ROOT, "pos.db");

// Load .env (Node >= 20.12) so GEMINI_API_KEY etc. are available; ignore if absent.
try {
  process.loadEnvFile(join(ROOT, ".env"));
} catch {}

if (!existsSync(DB_PATH)) {
  console.error(`\n  pos.db not found at ${DB_PATH}`);
  console.error("  Generate it first:  python3 seed.py\n");
  process.exit(1);
}

const db = new DatabaseSync(DB_PATH, { readOnly: true });
const all = (sql, ...params) => db.prepare(sql).all(...params);
const one = (sql, ...params) => db.prepare(sql).get(...params);

const app = express();
app.use(express.json({ limit: "1mb" }));
const PORT = process.env.API_PORT || 3001;

const hasSummaries = () =>
  !!one(
    "SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name='summary_kpis'",
  );

// Fast path: read the pre-aggregated summary_* tables (see build_summaries.py).
function summaryDashboard() {
  return {
    kpis: one("SELECT * FROM summary_kpis"),
    revenueByMonth: all("SELECT month, revenue, orders FROM summary_revenue_by_month ORDER BY month"),
    revenueByCategory: all("SELECT category, revenue, units FROM summary_revenue_by_category ORDER BY revenue DESC"),
    topProducts: all("SELECT name, units, revenue FROM summary_top_products ORDER BY revenue DESC"),
    statusBreakdown: all("SELECT status, orders, revenue FROM summary_status ORDER BY orders DESC"),
    paymentBreakdown: all("SELECT method, orders, revenue FROM summary_payment ORDER BY revenue DESC"),
    revenueByCity: all("SELECT city, revenue, orders FROM summary_city ORDER BY revenue DESC"),
  };
}

// Fallback: aggregate live (fine for small datasets without summary tables).
function liveDashboard() {
  const kpis = one(`
    SELECT COUNT(*)               AS orders,
           ROUND(SUM(total_amount), 2) AS revenue,
           ROUND(AVG(total_amount), 2) AS avgOrder
    FROM orders WHERE status = 'completed'`);
  kpis.customers = one("SELECT COUNT(*) AS c FROM customers").c;
  kpis.units = one(`
    SELECT SUM(oi.quantity) AS units
    FROM order_items oi JOIN orders o ON o.id = oi.order_id
    WHERE o.status = 'completed'`).units;

  return {
    kpis,
    revenueByMonth: all(`
      SELECT strftime('%Y-%m', order_date) AS month,
             ROUND(SUM(total_amount), 2)   AS revenue,
             COUNT(*)                      AS orders
      FROM orders WHERE status = 'completed'
      GROUP BY month ORDER BY month`),
    revenueByCategory: all(`
      SELECT p.category AS category, ROUND(SUM(oi.line_total), 2) AS revenue,
             SUM(oi.quantity) AS units
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      JOIN products p ON p.id = oi.product_id
      WHERE o.status = 'completed'
      GROUP BY p.category ORDER BY revenue DESC`),
    topProducts: all(`
      SELECT p.name AS name, SUM(oi.quantity) AS units,
             ROUND(SUM(oi.line_total), 2) AS revenue
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      JOIN products p ON p.id = oi.product_id
      WHERE o.status = 'completed'
      GROUP BY p.id ORDER BY revenue DESC LIMIT 8`),
    statusBreakdown: all(`
      SELECT status, COUNT(*) AS orders, ROUND(SUM(total_amount), 2) AS revenue
      FROM orders GROUP BY status ORDER BY orders DESC`),
    paymentBreakdown: all(`
      SELECT payment_method AS method, COUNT(*) AS orders,
             ROUND(SUM(total_amount), 2) AS revenue
      FROM orders WHERE status = 'completed'
      GROUP BY payment_method ORDER BY revenue DESC`),
    revenueByCity: all(`
      SELECT c.city AS city, ROUND(SUM(o.total_amount), 2) AS revenue,
             COUNT(*) AS orders
      FROM orders o JOIN customers c ON c.id = o.customer_id
      WHERE o.status = 'completed'
      GROUP BY c.city ORDER BY revenue DESC LIMIT 8`),
  };
}

// --- Aggregate analytics for the dashboard cards & charts ----------------
const USE_SUMMARIES = hasSummaries();
app.get("/api/dashboard", (_req, res) => {
  res.json(USE_SUMMARIES ? summaryDashboard() : liveDashboard());
});

// --- Paginated / filterable order list -----------------------------------
app.get("/api/orders", (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 10, 100);
  const offset = Math.max(parseInt(req.query.offset) || 0, 0);
  const status = req.query.status || "all";
  const search = (req.query.search || "").trim();

  const where = [];
  const params = [];
  if (status !== "all") {
    where.push("o.status = ?");
    params.push(status);
  }
  if (search) {
    where.push("(c.name LIKE ? OR c.city LIKE ?)");
    params.push(`%${search}%`, `%${search}%`);
  }
  const whereSql = where.length ? "WHERE " + where.join(" AND ") : "";

  // Only join customers for the count when actually filtering on customer.
  const total = search
    ? one(
        `SELECT COUNT(*) AS c
         FROM orders o JOIN customers c ON c.id = o.customer_id ${whereSql}`,
        ...params,
      ).c
    : one(
        `SELECT COUNT(*) AS c FROM orders o ${whereSql}`,
        ...params,
      ).c;

  const rows = all(
    `SELECT o.id, o.order_date AS date, c.name AS customer, c.city,
            o.status, o.payment_method AS payment, o.total_amount AS total,
            (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS items
     FROM orders o JOIN customers c ON c.id = o.customer_id
     ${whereSql}
     ORDER BY o.order_date DESC
     LIMIT ? OFFSET ?`,
    ...params,
    limit,
    offset,
  );

  res.json({ total, limit, offset, rows });
});

// --- AI reporting chat (Gemini) -------------------------------------------
registerChat(app, { all, one });

// --- Serve the production build if it exists ------------------------------
const dist = join(ROOT, "dist");
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res, next) => {
    if (req.method === "GET" && !req.path.startsWith("/api")) {
      return res.sendFile(join(dist, "index.html"));
    }
    next();
  });
}

const server = app.listen(PORT, () => {
  console.log(`  POS API listening on http://localhost:${PORT}`);
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`\n  Port ${PORT} is already in use — is another server / 'npm run dev' running?`);
    console.error(`  Stop it, or pick another port:  API_PORT=3002 npm run server\n`);
  } else {
    console.error(err);
  }
  process.exit(1);
});
