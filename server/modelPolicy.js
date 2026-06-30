// Model policy: pick the right Gemini model for the question, and fall back to
// another model when one returns an "exceeded request" error.
//
// Two concerns, one place:
//   1. classifyComplexity(question) -> a difficulty tier, mapped to a starting
//      model. Cheap/fast (flash-lite) for plain lookups the report tools answer
//      directly; the capable model (pro) for multi-step analysis, comparisons,
//      "why" questions and anything that likely needs custom SQL.
//   2. isRetryableError(err) + the per-model FALLBACKS map -> when a model
//      returns 429 RESOURCE_EXHAUSTED ("exceeded request"/quota) or is
//      transiently overloaded (503/500), openStreamWithFallback walks down the
//      chain to the next model automatically.
//
// Selection is a heuristic over the question text — no extra API call, so it
// adds no latency or token cost.

// Difficulty tier -> starting model. Each is overridable via env so the mapping
// can be tuned without code changes.
export const TIER_MODELS = {
  simple: process.env.GEMINI_MODEL_SIMPLE || "gemini-2.5-flash-lite",
  standard: process.env.GEMINI_MODEL_STANDARD || "gemini-2.5-flash",
  complex: process.env.GEMINI_MODEL_COMPLEX || "gemini-2.5-pro",
};

// Ordered rate-limit / overload fallbacks for each model. Each next model has
// separate or higher quota than the one before it, so a switch is likely to
// succeed. Unknown models (e.g. a custom GEMINI_MODEL) simply have no fallback.
const FALLBACKS = {
  "gemini-2.5-pro": ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"],
  "gemini-2.5-flash": ["gemini-2.5-flash-lite", "gemini-2.0-flash", "gemini-2.0-flash-lite"],
  "gemini-2.5-flash-lite": ["gemini-2.0-flash-lite", "gemini-2.0-flash"],
  "gemini-2.0-flash": ["gemini-2.0-flash-lite", "gemini-2.5-flash-lite"],
  "gemini-2.0-flash-lite": ["gemini-2.5-flash-lite"],
};

const re = (...src) => src.map((s) => new RegExp(s, "i"));

// Phrases that imply heavier reasoning, multi-step work, or custom SQL.
const COMPLEX = re(
  "\\bcompare\\b|\\bcomparison\\b|\\bvs\\.?\\b|\\bversus\\b",
  "\\bcorrelat|\\btrend|\\bforecast|\\bpredict|\\bproject(ion|ed)?\\b|\\bgrow(th|ing)\\b",
  "\\bwhy\\b|\\bexplain\\b|\\breason|\\bdrivers?\\b|\\bcause|\\banomal",
  "\\bfor each\\b|\\bper (customer|product|city|category|month|week|day)\\b",
  "\\bcohort|\\bretention|\\bchurn|\\bsegment|\\bdistribution|\\bpercentile|\\bmedian|\\bstd ?dev|\\bvariance",
  "\\band then\\b|\\bafter that\\b|\\bstep[ -]by[ -]step\\b",
  "\\bbreak ?down\\b.*\\bby\\b.*\\band\\b", // "break down X by A and B"
);

// Quick, unambiguous lookups the specific report tools answer in one shot.
const SIMPLE = re(
  "^(what'?s|what is|how much|how many)\\b[^?]*\\b(total|revenue|sales|orders?|customers?|aov|average order)\\b[^?]*\\??$",
  "^show (me )?(the )?(kpis?|revenue|top products?|sales|dashboard)\\b[^?]*\\??$",
  "^(top|best)( \\d+)? products?\\b[^?]*\\??$",
);

// Listing / looking up INDIVIDUAL records (orders, transactions, customers).
// These go through list_orders or run_sql and benefit from at least the
// standard model — so don't let a short phrasing route them to the weakest one.
const LOOKUP = re(
  "\\b(list|show(?: me)?|give me|find|look ?up|fetch|display|search for|pull up|get(?: me)?)\\b[^?]*\\b(orders?|transactions?|receipts?|invoices?|line ?items?|customers?)\\b",
  "\\b(individual|specific|recent|latest|last|first|biggest|largest|smallest|highest|lowest|top|cheapest|priciest) (orders?|transactions?|sales)\\b",
  "\\border (id|number|#)\\b|\\border #?\\d+",
  "\\borders? (from|in|by|over|under|above|below|placed|made|with|between|worth)\\b",
);

// Classify a user question into "simple" | "standard" | "complex".
export function classifyComplexity(question) {
  const text = String(question || "").toLowerCase().trim();
  if (!text) return "standard";

  const words = text.split(/\s+/).filter(Boolean).length;
  const hits = COMPLEX.filter((r) => r.test(text)).length;
  // Compound asks ("X and Y and Z", or several questions in one turn).
  const multiPart = (text.match(/\?/g) || []).length > 1 || /\band\b.*\band\b/.test(text);

  let score = hits + (multiPart ? 1 : 0);
  if (words > 32) score += 1;
  else if (words > 18) score += 0.5;

  if (score >= 2) return "complex";
  // Only downgrade to the cheapest model when there's no analytical signal at all.
  if (hits === 0 && (words <= 8 || SIMPLE.some((r) => r.test(text)))) {
    // ...but listing/looking up individual records needs list_orders or real SQL,
    // so keep those on the standard model rather than the weakest one.
    return LOOKUP.some((r) => r.test(text)) ? "standard" : "simple";
  }
  return "standard";
}

// Build the ordered model chain for a question: the complexity-matched model
// first, then its rate-limit fallbacks (de-duplicated). An explicit GEMINI_MODEL
// pins the starting model (back-compat) but still gets fallbacks if known.
export function pickModelChain(question) {
  const tier = classifyComplexity(question);
  const start = process.env.GEMINI_MODEL || TIER_MODELS[tier];
  const chain = [...new Set([start, ...(FALLBACKS[start] || [])])];
  return { tier, model: start, chain };
}

// True for errors worth retrying on a *different* model: 429 RESOURCE_EXHAUSTED
// ("exceeded request"/quota), 503 overloaded, 500 internal, or transient text.
// The @google/genai ApiError carries the numeric HTTP status on `.status`; the
// message also embeds the canonical status string, so we check both.
export function isRetryableError(err) {
  const status = Number(err?.status ?? err?.code ?? err?.response?.status);
  if (status === 429 || status === 503 || status === 500) return true;
  const msg = String(err?.message || err || "").toLowerCase();
  return /resource_exhausted|quota|rate.?limit|too many requests|exceed|overloaded|unavailable|try again/.test(
    msg,
  );
}

// Open a streaming generation, falling back to the next model in `chain` on a
// retryable (rate-limit/overload) error. This is the moment a 429 surfaces —
// before any output is produced — so retrying here is safe and never duplicates
// streamed text. `onSwitch(from, to, err)` fires before each fallback.
//
// Returns { stream, model, index }. `index` lets the caller stick with the model
// that worked for subsequent steps instead of re-hitting the exhausted one.
export async function openStreamWithFallback(
  { ai, chain, startIndex = 0, contents, config },
  onSwitch,
) {
  let lastErr;
  for (let i = startIndex; i < chain.length; i++) {
    try {
      const stream = await ai.models.generateContentStream({ model: chain[i], contents, config });
      return { stream, model: chain[i], index: i };
    } catch (err) {
      lastErr = err;
      if (!isRetryableError(err) || i === chain.length - 1) throw err;
      onSwitch?.(chain[i], chain[i + 1], err);
    }
  }
  throw lastErr;
}
