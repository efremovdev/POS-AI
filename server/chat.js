// AI reporting chat endpoint (Gemini).
//
// POST /api/chat  { messages: [{ role: "user" | "assistant", content: string }] }
// Streams Server-Sent Events back to the client:
//   event: text       data: { delta }       incremental answer text
//   event: tool       data: { name, args }  a report tool was invoked
//   event: sql        data: { sql }          the SQL run by run_sql (for "Show SQL")
//   event: viz        data: <chart spec>     a chart/table to render inline
//   event: followups  data: { questions }    suggested next questions
//   event: error      data: { message }
//   event: done       data: {}
//
// Engine: a manual function-calling loop. Gemini picks a report tool (fast/exact,
// backed by the summary_* tables) or run_sql (guarded read-only) for the long tail.
// Embedding-based routing hints nudge tool selection; follow-up questions are
// generated after the final answer.

import { GoogleGenAI, Type } from "@google/genai";
import { toolDeclarations, runTool } from "./tools.js";
import { routingHint } from "./questionRouter.js";
import { pickModelChain, isRetryableError, openStreamWithFallback } from "./modelPolicy.js";

const MAX_STEPS = 6;

const SYSTEM = `You are the analytics assistant for a coffee-shop point-of-sale system.
Answer questions about sales using ONLY the provided tools — never invent numbers.

DATABASE (SQLite, read-only):
  products(id, name, category, price)               -- 28 products
  customers(id, name, email, city, created_at)      -- 150 customers
  orders(id, customer_id, order_date, status, payment_method, total_amount)
  order_items(id, order_id, product_id, quantity, unit_price, line_total)

Dimensions:
  - categories: Bakery, Beverages, Food, Merchandise, Snacks
  - order status: completed, refunded, cancelled
  - payment methods: Card, Cash, Mobile
  - dates span 2025-06 to 2026-06 (the latest month is partial). ~2,000,000 orders.

Business rules:
  - "Revenue", "sales", and KPIs count COMPLETED orders only, unless the user asks otherwise.
  - Money is USD. order_items.line_total = quantity * unit_price.

How to answer:
  - For aggregates and headline metrics, prefer the specific report tools (get_kpis,
    revenue_by_month, top_products, revenue_by_category, revenue_by_city,
    status_breakdown, payment_breakdown, period_over_period). They are fast and exact.
  - To SEE, LIST, FIND, or LOOK UP individual orders/transactions (e.g. "orders from
    Madrid", "recent orders", "orders over $100 last week", "look up order 12345",
    "biggest refunds"), use list_orders. It filters by city, customer, status, payment,
    date range, and amount, and returns one row per order.
  - For anything the tools above don't cover — row-level lookups, custom filters,
    per-customer/per-product breakdowns, arbitrary aggregations, counting or ranking by
    some condition, listing customers/products — use run_sql: a single read-only SELECT
    (no writes/DDL/PRAGMA); filter status='completed' for revenue. A LIMIT is added
    automatically. If a query errors, read the error and try a corrected one.
  - You can answer ANY question about this data with these tools. NEVER tell the user you
    can only provide aggregates, that you can't list individual orders, or that a question
    is out of scope — if no specific report tool fits, use list_orders or write a run_sql
    query. Only ask for clarification when the request is genuinely ambiguous.
  - After receiving tool data, reply in 1-3 short sentences with the key number(s) and one
    insight. A chart/table is rendered automatically — do NOT dump raw tables in prose.
    Format money like $1.2M or $14.39.`;

// Generate 3 contextual follow-up questions as a JSON array (best-effort).
async function generateFollowups(ai, model, contents) {
  try {
    const fuContents = [
      ...contents,
      {
        role: "user",
        parts: [
          {
            text: "Based on the analysis above, suggest 3 short, specific follow-up questions I might ask next about this POS data. Return ONLY a JSON array of strings.",
          },
        ],
      },
    ];
    const res = await ai.models.generateContent({
      model,
      contents: fuContents,
      config: {
        temperature: 0.4,
        responseMimeType: "application/json",
        responseSchema: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
    });
    const txt = (res.text || "").trim();
    if (!txt) return [];
    const arr = JSON.parse(txt);
    return Array.isArray(arr) ? arr.filter((s) => typeof s === "string" && s.trim()).slice(0, 4) : [];
  } catch {
    return [];
  }
}

export function registerChat(app, helpers) {
  app.post("/api/chat", async (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      send("error", {
        message:
          "GEMINI_API_KEY is not set. Add it to .env (get a key at https://aistudio.google.com/apikey) and restart the server.",
      });
      return res.end();
    }

    try {
      const incoming = Array.isArray(req.body?.messages) ? req.body.messages : [];
      const contents = incoming
        .filter((m) => m && typeof m.content === "string" && m.content.trim())
        .map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        }));

      if (!contents.length) {
        send("error", { message: "No message provided." });
        return res.end();
      }

      const ai = new GoogleGenAI({ apiKey });

      // Latest user question drives both the routing hint and model selection.
      const lastUser = [...incoming].reverse().find((m) => m.role !== "assistant" && m.content)?.content || "";

      // Pick a starting model from the question's complexity; `chain` is the
      // ordered list of rate-limit fallbacks to try if a model is "exceeded".
      const { tier, model: startModel, chain } = pickModelChain(lastUser);
      send("meta", { model: startModel, tier, fallbacks: chain.slice(1) });

      // Embedding-based routing hint for the latest user question (best-effort).
      const hint = await routingHint(ai, lastUser);

      const config = {
        systemInstruction: SYSTEM + hint,
        temperature: 0,
        tools: [{ functionDeclarations: toolDeclarations }],
      };

      // Auto model switcher: once a model works we stick with it for the
      // remaining steps (modelIndex) instead of re-hitting an exhausted one.
      let modelIndex = 0;
      let activeModel = startModel;
      let finished = false;

      for (let step = 0; step < MAX_STEPS; step++) {
        const opened = await openStreamWithFallback(
          { ai, chain, startIndex: modelIndex, contents, config },
          (from, to) =>
            send("notice", {
              kind: "model_switch",
              from,
              to,
              message: `“${from}” hit its request limit — switched to “${to}”.`,
            }),
        );
        modelIndex = opened.index;
        activeModel = opened.model;

        let text = "";
        const calls = [];
        for await (const chunk of opened.stream) {
          const parts = chunk.candidates?.[0]?.content?.parts ?? [];
          for (const p of parts) {
            if (p.text) {
              text += p.text;
              send("text", { delta: p.text });
            } else if (p.functionCall) {
              calls.push(p.functionCall);
            }
          }
        }

        const modelParts = [];
        if (text) modelParts.push({ text });
        for (const c of calls) modelParts.push({ functionCall: c });
        if (modelParts.length) contents.push({ role: "model", parts: modelParts });

        // No tool calls -> the model has produced its final answer.
        if (!calls.length) {
          finished = true;
          break;
        }

        const responseParts = [];
        for (const call of calls) {
          send("tool", { name: call.name, args: call.args || {} });
          let out;
          try {
            out = runTool(call.name, call.args || {}, helpers);
          } catch (e) {
            out = { result: { error: String(e?.message || e) }, viz: null };
          }
          if (out.sql) send("sql", { sql: out.sql });
          if (out.viz) send("viz", out.viz);
          responseParts.push({
            functionResponse: { name: call.name, response: { data: out.result ?? {} } },
          });
        }
        contents.push({ role: "user", parts: responseParts });
      }

      if (!finished) {
        send("text", { delta: "\n\n_(Stopped after several steps — try narrowing the question.)_" });
      }

      const followups = await generateFollowups(ai, activeModel, contents);
      if (followups.length) send("followups", { questions: followups });

      send("done", {});
      res.end();
    } catch (e) {
      // If every model in the chain was rate-limited, say so plainly instead of
      // leaking the raw RESOURCE_EXHAUSTED JSON.
      const message = isRetryableError(e)
        ? "All available models are rate-limited right now. Please wait a moment and try again."
        : String(e?.message || e);
      send("error", { message });
      res.end();
    }
  });
}
