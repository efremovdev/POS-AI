// Question-router embeddings.
//
// The data is structured (so no vector DB over the rows), but a small embedding
// index over EXAMPLE QUESTIONS lets us give the model few-shot routing hints:
// "questions like this one were answered by tool X". This is RAG over the question
// catalog, not the data. It is entirely best-effort — if embeddings fail (e.g. the
// API key lacks access), routingHint() returns "" and the chat works unchanged.

const EMBED_MODEL = process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";

// Curated examples tagged with the tool that best answers them.
const EXAMPLES = [
  { q: "What's our total revenue?", tool: "get_kpis" },
  { q: "How many orders and customers do we have?", tool: "get_kpis" },
  { q: "What's the average order value?", tool: "get_kpis" },
  { q: "Show revenue over time", tool: "revenue_by_month" },
  { q: "What's the monthly sales trend?", tool: "revenue_by_month" },
  { q: "Which months were strongest?", tool: "revenue_by_month" },
  { q: "What are our best selling products?", tool: "top_products" },
  { q: "Top products by revenue", tool: "top_products" },
  { q: "Which drinks sell best?", tool: "top_products" },
  { q: "Revenue by category", tool: "revenue_by_category" },
  { q: "How do Beverages compare to Food?", tool: "revenue_by_category" },
  { q: "Which cities buy the most?", tool: "revenue_by_city" },
  { q: "Sales by location", tool: "revenue_by_city" },
  { q: "How many orders were refunded or cancelled?", tool: "status_breakdown" },
  { q: "Break down orders by status", tool: "status_breakdown" },
  { q: "How do customers pay?", tool: "payment_breakdown" },
  { q: "Card vs cash vs mobile revenue", tool: "payment_breakdown" },
  { q: "How does this month compare to last month?", tool: "period_over_period" },
  { q: "Is revenue growing month over month?", tool: "period_over_period" },
  { q: "Show me the orders from Madrid", tool: "list_orders" },
  { q: "List individual orders", tool: "list_orders" },
  { q: "Show me the most recent orders", tool: "list_orders" },
  { q: "Find orders over $100", tool: "list_orders" },
  { q: "What were the biggest orders?", tool: "list_orders" },
  { q: "Look up order 12345", tool: "list_orders" },
  { q: "Show refunded orders in Paris", tool: "list_orders" },
  { q: "What's the average product price in a category?", tool: "run_sql" },
  { q: "How many products are in each category?", tool: "run_sql" },
  { q: "Which single customer spent the most?", tool: "run_sql" },
  { q: "Which customer placed the most orders?", tool: "run_sql" },
  { q: "List the customers in Berlin", tool: "run_sql" },
  { q: "What's the average number of items per order?", tool: "run_sql" },
];

let indexPromise = null; // cached Promise<number[][]> of example embeddings

async function embed(ai, texts) {
  const res = await ai.models.embedContent({ model: EMBED_MODEL, contents: texts });
  return (res.embeddings || []).map((e) => e.values);
}

function cosine(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

// Build (once) a hint string of the most similar examples for `question`.
export async function routingHint(ai, question, k = 3) {
  if (!question) return "";
  try {
    if (!indexPromise) indexPromise = embed(ai, EXAMPLES.map((e) => e.q));
    const vectors = await indexPromise;
    if (!vectors.length) return "";

    const [qv] = await embed(ai, [question]);
    if (!qv) return "";

    const scored = EXAMPLES.map((ex, i) => ({ ex, score: cosine(qv, vectors[i]) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, k)
      .filter((s) => s.score > 0.5);

    if (!scored.length) return "";
    const lines = scored.map((s) => `- "${s.ex.q}" → ${s.ex.tool}`);
    return `\n\nRouting hints — questions similar to the user's, and the tool that answered them (guidance, not a rule):\n${lines.join("\n")}`;
  } catch {
    indexPromise = null; // allow a retry on the next request
    return "";
  }
}
