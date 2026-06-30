// Report tools exposed to Gemini (the "hybrid" engine).
//
// Each runner returns { result, viz }:
//   result -> JSON handed back to the model so it can write its summary
//   viz    -> chart/table spec streamed to the client (or null)
//
// The hot-path tools read the tiny pre-aggregated summary_* tables, so they are
// instant and exact. run_sql is the guarded, read-only escape hatch for anything
// the report tools don't cover.

import { Type } from "@google/genai";

export const toolDeclarations = [
  {
    name: "get_kpis",
    description:
      "Headline KPIs across all data: total revenue, completed orders, average order value, units sold, and customer count.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "revenue_by_month",
    description:
      "Monthly completed-order revenue and order counts across the full date range. Use for trends or any 'over time' question.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "top_products",
    description: "Best-selling products ranked by revenue.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.INTEGER, description: "How many products to return (1-20, default 8)." },
      },
    },
  },
  {
    name: "revenue_by_category",
    description:
      "Revenue and units sold per product category (Bakery, Beverages, Food, Merchandise, Snacks).",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "revenue_by_city",
    description: "Revenue and order counts grouped by customer city.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.INTEGER, description: "How many cities to return (1-20, default 8)." },
      },
    },
  },
  {
    name: "status_breakdown",
    description: "Order counts and revenue by order status (completed, refunded, cancelled).",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "payment_breakdown",
    description: "Orders and revenue by payment method (Card, Cash, Mobile).",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "period_over_period",
    description:
      "Compare the two most recent months for a metric and return the % change. Note: the latest month may be partial.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        metric: { type: Type.STRING, description: "'revenue' or 'orders' (default revenue)." },
      },
    },
  },
  {
    name: "list_orders",
    description:
      "List or look up INDIVIDUAL orders — one row per order (id, date, customer, city, status, payment, total, item count). Use this whenever the user wants to SEE, LIST, FIND, or LOOK UP specific orders/transactions/receipts rather than an aggregate: e.g. 'show me orders from Madrid', 'recent orders', 'orders over $100 last week', 'biggest orders', 'refunded orders', 'look up order 12345'. Supports filtering and sorting; results are capped and rendered as a table.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        order_id: { type: Type.INTEGER, description: "Return a single order by its numeric id." },
        city: { type: Type.STRING, description: "Customer city, exact name, case-insensitive (e.g. 'Madrid')." },
        customer: { type: Type.STRING, description: "Customer name or part of it (substring match)." },
        status: { type: Type.STRING, description: "Order status: completed, refunded, or cancelled." },
        payment_method: { type: Type.STRING, description: "Payment method: Card, Cash, or Mobile." },
        start_date: { type: Type.STRING, description: "Earliest order date, YYYY-MM-DD (inclusive)." },
        end_date: { type: Type.STRING, description: "Latest order date, YYYY-MM-DD (inclusive)." },
        min_total: { type: Type.NUMBER, description: "Minimum order total in USD." },
        max_total: { type: Type.NUMBER, description: "Maximum order total in USD." },
        sort: {
          type: Type.STRING,
          description: "Result order: 'recent' (default, newest first), 'oldest', 'highest', or 'lowest' by total.",
        },
        limit: { type: Type.INTEGER, description: "How many orders to return (1-100, default 20)." },
      },
    },
  },
  {
    name: "run_sql",
    description:
      "Run a single READ-ONLY SQLite SELECT for questions the other tools don't cover (custom filters, per-customer breakdowns, arbitrary aggregations, listing customers/products, etc.). No writes/DDL/PRAGMA. A LIMIT is added automatically. Filter status='completed' for revenue.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: "A single SELECT (or WITH) statement." },
        title: { type: Type.STRING, description: "Short title for the result table." },
      },
      required: ["query"],
    },
  },
];

const FORBIDDEN =
  /\b(insert|update|delete|drop|alter|create|replace|truncate|attach|detach|pragma|vacuum|reindex|grant|revoke)\b/i;

// Validate + lightly normalize a model-supplied query before it touches the DB.
// node:sqlite is synchronous, so an unbounded query on millions of rows would
// block the whole server — hence the forced LIMIT and SELECT-only gate. The
// connection is also opened read-only as a backstop.
export function safeSql(raw) {
  let q = String(raw || "").trim().replace(/;+\s*$/g, "").trim();
  if (!q) throw new Error("Empty query.");
  if (q.includes(";")) throw new Error("Only a single statement is allowed.");
  if (!/^(select|with)\b/i.test(q)) throw new Error("Only SELECT / WITH queries are allowed.");
  if (FORBIDDEN.test(q)) throw new Error("Only read-only SELECT queries are allowed.");
  if (!/\blimit\b/i.test(q)) q += " LIMIT 1000";
  return q;
}

const clampLimit = (n, def, max = 20) => {
  const v = Number.parseInt(n, 10);
  if (!Number.isFinite(v) || v <= 0) return def;
  return Math.min(v, max);
};

// Allow-lists for list_orders, so user/model input never reaches SQL unchecked.
const ORDER_SORTS = {
  recent: "o.order_date DESC",
  oldest: "o.order_date ASC",
  highest: "o.total_amount DESC",
  lowest: "o.total_amount ASC",
};
const ORDER_STATUSES = new Set(["completed", "refunded", "cancelled"]);
const PAYMENT_METHODS = { card: "Card", cash: "Cash", mobile: "Mobile" };
const isNum = (v) => v != null && v !== "" && Number.isFinite(Number(v));

export function runTool(name, args = {}, { all, one }) {
  switch (name) {
    case "get_kpis": {
      const k = one("SELECT * FROM summary_kpis");
      return {
        result: k,
        viz: {
          kind: "kpi",
          title: "Key metrics",
          items: [
            { label: "Revenue", value: k.revenue, fmt: "currency", accent: "bg-indigo-500" },
            { label: "Orders", value: k.orders, fmt: "number", accent: "bg-sky-500" },
            { label: "Avg order", value: k.avgOrder, fmt: "money", accent: "bg-emerald-500" },
            { label: "Units", value: k.units, fmt: "number", accent: "bg-amber-500" },
            { label: "Customers", value: k.customers, fmt: "number", accent: "bg-violet-500" },
          ],
        },
      };
    }
    case "revenue_by_month": {
      const rows = all("SELECT month, revenue, orders FROM summary_revenue_by_month ORDER BY month");
      return {
        result: rows,
        viz: {
          kind: "line",
          title: "Revenue by month",
          valueFmt: "currency",
          data: rows.map((r) => ({ label: r.month, value: r.revenue })),
        },
      };
    }
    case "top_products": {
      const limit = clampLimit(args.limit, 8);
      const rows = all(
        "SELECT name, units, revenue FROM summary_top_products ORDER BY revenue DESC LIMIT ?",
        limit,
      );
      return {
        result: rows,
        viz: {
          kind: "bar",
          title: `Top ${rows.length} products by revenue`,
          valueFmt: "currency",
          horizontal: true,
          data: rows.map((r) => ({ label: r.name, value: r.revenue })),
        },
      };
    }
    case "revenue_by_category": {
      const rows = all("SELECT category, revenue, units FROM summary_revenue_by_category ORDER BY revenue DESC");
      return {
        result: rows,
        viz: {
          kind: "bar",
          title: "Revenue by category",
          valueFmt: "currency",
          data: rows.map((r) => ({ label: r.category, value: r.revenue })),
        },
      };
    }
    case "revenue_by_city": {
      const limit = clampLimit(args.limit, 8);
      const rows = all("SELECT city, revenue, orders FROM summary_city ORDER BY revenue DESC LIMIT ?", limit);
      return {
        result: rows,
        viz: {
          kind: "bar",
          title: `Top ${rows.length} cities by revenue`,
          valueFmt: "currency",
          data: rows.map((r) => ({ label: r.city, value: r.revenue })),
        },
      };
    }
    case "status_breakdown": {
      const rows = all("SELECT status, orders, revenue FROM summary_status ORDER BY orders DESC");
      return {
        result: rows,
        viz: {
          kind: "donut",
          title: "Orders by status",
          valueFmt: "number",
          data: rows.map((r) => ({ label: r.status, value: r.orders })),
        },
      };
    }
    case "payment_breakdown": {
      const rows = all("SELECT method, orders, revenue FROM summary_payment ORDER BY revenue DESC");
      return {
        result: rows,
        viz: {
          kind: "donut",
          title: "Revenue by payment method",
          valueFmt: "currency",
          data: rows.map((r) => ({ label: r.method, value: r.revenue })),
        },
      };
    }
    case "period_over_period": {
      const metric = args.metric === "orders" ? "orders" : "revenue";
      const rows = all("SELECT month, revenue, orders FROM summary_revenue_by_month ORDER BY month DESC LIMIT 2");
      if (rows.length < 2) return { result: { error: "Not enough months to compare." }, viz: null };
      const [latest, prev] = rows;
      const change = prev[metric] ? (latest[metric] - prev[metric]) / prev[metric] : null;
      const fmt = metric === "revenue" ? "currency" : "number";
      return {
        result: {
          metric,
          latest,
          previous: prev,
          change_pct: change == null ? null : +(change * 100).toFixed(1),
          note: "The latest month may be partial, so a drop can be expected.",
        },
        viz: {
          kind: "kpi",
          title: `${metric === "revenue" ? "Revenue" : "Orders"}: ${latest.month} vs ${prev.month}`,
          items: [
            { label: latest.month, value: latest[metric], fmt, accent: "bg-indigo-500" },
            { label: prev.month, value: prev[metric], fmt, accent: "bg-slate-400" },
            {
              label: "Change",
              value: change == null ? 0 : change * 100,
              fmt: "percent",
              accent: change != null && change >= 0 ? "bg-emerald-500" : "bg-rose-500",
            },
          ],
        },
      };
    }
    case "list_orders": {
      // Build a fully parameterized WHERE from validated filters. Column-name
      // pieces (sort, LIMIT) come only from allow-lists / clamped integers.
      const where = [];
      const params = [];
      const applied = {};

      if (isNum(args.order_id)) {
        where.push("o.id = ?");
        params.push(Number.parseInt(args.order_id, 10));
        applied.order_id = Number.parseInt(args.order_id, 10);
      }
      if (args.city && String(args.city).trim()) {
        where.push("c.city = ? COLLATE NOCASE");
        params.push(String(args.city).trim());
        applied.city = String(args.city).trim();
      }
      if (args.customer && String(args.customer).trim()) {
        where.push("c.name LIKE ?");
        params.push(`%${String(args.customer).trim()}%`);
        applied.customer = String(args.customer).trim();
      }
      if (args.status && ORDER_STATUSES.has(String(args.status).toLowerCase())) {
        where.push("o.status = ?");
        params.push(String(args.status).toLowerCase());
        applied.status = String(args.status).toLowerCase();
      }
      if (args.payment_method && PAYMENT_METHODS[String(args.payment_method).toLowerCase()]) {
        const pm = PAYMENT_METHODS[String(args.payment_method).toLowerCase()];
        where.push("o.payment_method = ?");
        params.push(pm);
        applied.payment_method = pm;
      }
      if (args.start_date && /^\d{4}-\d{2}-\d{2}/.test(String(args.start_date))) {
        const d = String(args.start_date).slice(0, 10);
        where.push("o.order_date >= ?");
        params.push(d);
        applied.start_date = d;
      }
      if (args.end_date && /^\d{4}-\d{2}-\d{2}/.test(String(args.end_date))) {
        const d = String(args.end_date).slice(0, 10);
        where.push("o.order_date <= ?");
        params.push(d + " 23:59:59");
        applied.end_date = d;
      }
      if (isNum(args.min_total)) {
        where.push("o.total_amount >= ?");
        params.push(Number(args.min_total));
        applied.min_total = Number(args.min_total);
      }
      if (isNum(args.max_total)) {
        where.push("o.total_amount <= ?");
        params.push(Number(args.max_total));
        applied.max_total = Number(args.max_total);
      }

      const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
      const orderBy = ORDER_SORTS[String(args.sort || "").toLowerCase()] || ORDER_SORTS.recent;
      const limit = clampLimit(args.limit, 20, 100);

      const sql = `SELECT o.id, o.order_date AS date, c.name AS customer, c.city,
       o.status, o.payment_method AS payment, o.total_amount AS total,
       (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS items
FROM orders o JOIN customers c ON c.id = o.customer_id
${whereSql ? whereSql + "\n" : ""}ORDER BY ${orderBy}
LIMIT ${limit}`;

      let rows;
      try {
        rows = all(sql, ...params);
      } catch (e) {
        return { result: { error: String(e?.message || e), sql }, viz: null, sql };
      }

      const bits = [];
      if (applied.order_id) bits.push(`#${applied.order_id}`);
      if (applied.city) bits.push(`in ${applied.city}`);
      if (applied.customer) bits.push(`for "${applied.customer}"`);
      if (applied.status) bits.push(applied.status);
      if (applied.payment_method) bits.push(applied.payment_method);
      const title = `Orders${bits.length ? " " + bits.join(" · ") : ""}`;

      return {
        result: { filters: applied, sort: orderBy, row_count: rows.length, rows, sql },
        viz: rows.length
          ? {
              kind: "table",
              title,
              sql,
              columns: ["ID", "Date", "Customer", "City", "Status", "Payment", "Total", "Items"],
              rows: rows.map((r) => [r.id, r.date, r.customer, r.city, r.status, r.payment, r.total, r.items]),
              truncated: false,
              total: rows.length,
            }
          : null,
        sql,
      };
    }
    case "run_sql": {
      const sql = safeSql(args.query);
      let rows;
      try {
        rows = all(sql);
      } catch (e) {
        // Hand the error back to the model so it can self-correct on the next step.
        return { result: { error: String(e?.message || e), sql }, viz: null, sql };
      }
      const columns = rows.length ? Object.keys(rows[0]) : [];
      const MAX = 50;
      const shown = rows.slice(0, MAX);
      return {
        result: { sql, row_count: rows.length, rows: shown, truncated: rows.length > MAX },
        viz: {
          kind: "table",
          title: args.title || "Query result",
          sql,
          columns,
          rows: shown.map((r) => columns.map((c) => r[c])),
          truncated: rows.length > MAX,
          total: rows.length,
        },
        sql,
      };
    }
    default:
      return { result: { error: `Unknown tool: ${name}` }, viz: null };
  }
}
