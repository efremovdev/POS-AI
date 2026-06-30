// Run: node --test server/modelPolicy.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classifyComplexity,
  pickModelChain,
  isRetryableError,
  openStreamWithFallback,
} from "./modelPolicy.js";

test("classifyComplexity: simple lookups (one direct tool call)", () => {
  for (const q of [
    "What's our total revenue?",
    "How many customers do we have?",
    "Show me top products",
    "Break down revenue by category",
    "Revenue by city",
    "revenue?",
  ]) {
    assert.equal(classifyComplexity(q), "simple", q);
  }
});

test("classifyComplexity: standard questions", () => {
  for (const q of [
    "How does this month compare to last month?", // single comparison the tools cover
    "Which payment method is most popular among customers in Seattle",
    "What's the revenue breakdown by category and payment method last quarter",
  ]) {
    assert.equal(classifyComplexity(q), "standard", q);
  }
});

test("classifyComplexity: complex / multi-step analysis", () => {
  for (const q of [
    "Why did revenue drop in March and how does it compare across cities?",
    "Forecast next quarter revenue by category and segment customers by city",
    "Compare retention between cohorts and explain the churn drivers",
    "Show the median order value per customer and then break it down by city and category",
  ]) {
    assert.equal(classifyComplexity(q), "complex", q);
  }
});

test("classifyComplexity: listing/looking up individual records -> not the weakest model", () => {
  // These reach for list_orders / run_sql, so they must not route to "simple"
  // (the weakest model that tends to give up and answer with an aggregate).
  for (const q of [
    "Show me orders from Madrid",
    "List individual orders",
    "Look up order 12345",
    "Find orders over $100",
    "show recent transactions",
    "biggest orders",
    "list the customers in Berlin",
  ]) {
    assert.notEqual(classifyComplexity(q), "simple", q);
  }
});

test("classifyComplexity: aggregate lookups stay simple (not misread as listing)", () => {
  // Regression guard for the LOOKUP signal: these are aggregate one-shots.
  for (const q of ["Revenue by city", "Show me top products", "Break down revenue by category"]) {
    assert.equal(classifyComplexity(q), "simple", q);
  }
});

test("classifyComplexity: empty -> standard", () => {
  assert.equal(classifyComplexity(""), "standard");
  assert.equal(classifyComplexity(null), "standard");
});

test("pickModelChain: maps tier -> starting model with fallbacks", () => {
  delete process.env.GEMINI_MODEL;
  const simple = pickModelChain("What's our total revenue?");
  assert.equal(simple.tier, "simple");
  assert.equal(simple.model, "gemini-2.5-flash-lite");
  assert.ok(simple.chain.length > 1, "has fallbacks");
  assert.equal(new Set(simple.chain).size, simple.chain.length, "chain is de-duplicated");

  const complex = pickModelChain("Compare cohort retention and explain churn drivers");
  assert.equal(complex.tier, "complex");
  assert.equal(complex.model, "gemini-2.5-pro");
  assert.equal(complex.chain[0], "gemini-2.5-pro");
});

test("pickModelChain: explicit GEMINI_MODEL pins the start", () => {
  process.env.GEMINI_MODEL = "gemini-2.5-flash";
  const { model, chain } = pickModelChain("anything complex compare forecast churn");
  assert.equal(model, "gemini-2.5-flash");
  assert.equal(chain[0], "gemini-2.5-flash");
  delete process.env.GEMINI_MODEL;
});

test("isRetryableError: rate-limit / overload errors", () => {
  assert.ok(isRetryableError({ status: 429 }));
  assert.ok(isRetryableError({ status: 503 }));
  assert.ok(isRetryableError({ status: 500 }));
  assert.ok(
    isRetryableError(new Error('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED"}}')),
  );
  assert.ok(isRetryableError(new Error("The model is overloaded. Please try again later.")));
});

test("isRetryableError: real bugs are not retried", () => {
  assert.ok(!isRetryableError({ status: 400 }));
  assert.ok(!isRetryableError({ status: 404 }));
  assert.ok(!isRetryableError(new Error("Invalid argument")));
  assert.ok(!isRetryableError(null));
});

// --- openStreamWithFallback (the auto switcher) ---------------------------

const fakeAi = (behaviors) => ({
  models: {
    generateContentStream: async ({ model }) => {
      const b = behaviors[model];
      if (b instanceof Error) throw b;
      return b; // a stand-in "stream"
    },
  },
});

const err = (status) => Object.assign(new Error(`status ${status}`), { status });

test("openStreamWithFallback: switches to the next model on 429", async () => {
  const chain = ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-2.5-flash-lite"];
  const ai = fakeAi({
    "gemini-2.5-pro": err(429),
    "gemini-2.5-flash": "STREAM_OK",
  });
  const switches = [];
  const out = await openStreamWithFallback(
    { ai, chain, contents: [], config: {} },
    (from, to) => switches.push([from, to]),
  );
  assert.equal(out.model, "gemini-2.5-flash");
  assert.equal(out.index, 1);
  assert.equal(out.stream, "STREAM_OK");
  assert.deepEqual(switches, [["gemini-2.5-pro", "gemini-2.5-flash"]]);
});

test("openStreamWithFallback: walks the whole chain, then throws", async () => {
  const chain = ["a", "b", "c"];
  const ai = fakeAi({ a: err(429), b: err(503), c: err(429) });
  await assert.rejects(
    openStreamWithFallback({ ai, chain, contents: [], config: {} }),
    /status 429/,
  );
});

test("openStreamWithFallback: non-retryable error is not retried", async () => {
  const chain = ["a", "b"];
  let calls = 0;
  const ai = {
    models: {
      generateContentStream: async () => {
        calls++;
        throw err(400);
      },
    },
  };
  await assert.rejects(openStreamWithFallback({ ai, chain, contents: [], config: {} }), /status 400/);
  assert.equal(calls, 1, "should not try the second model on a 400");
});

test("openStreamWithFallback: honours startIndex (sticks with working model)", async () => {
  const chain = ["a", "b", "c"];
  const ai = fakeAi({ b: "FROM_B" });
  const out = await openStreamWithFallback({ ai, chain, startIndex: 1, contents: [], config: {} });
  assert.equal(out.model, "b");
  assert.equal(out.index, 1);
});
