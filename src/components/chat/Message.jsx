import { lazy, Suspense } from "react";
import SqlDisclosure from "./SqlDisclosure";

// Lazy so Recharts isn't pulled into the chat's initial bundle — it loads the
// first time an answer actually renders a chart.
const ChartBlock = lazy(() => import("./ChartBlock"));

export default function Message({ m, isLast, onFollowup }) {
  if (m.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-indigo-600 px-4 py-2.5 text-sm text-white">
          {m.text}
        </div>
      </div>
    );
  }

  const showTyping = m.streaming && !m.text && m.vizes.length === 0 && !m.error;

  return (
    <div className="flex justify-start">
      <div className="w-full max-w-[92%] space-y-3">
        {m.tools.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {m.tools.map((t) => (
              <span
                key={t}
                className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500"
              >
                {t}
              </span>
            ))}
          </div>
        )}

        {(m.model || m.notices?.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {m.model && (
              <span
                className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500"
                title={m.tier ? `Routed as a "${m.tier}" question` : undefined}
              >
                {m.model}
              </span>
            )}
            {m.notices?.map((n, i) => (
              <span
                key={i}
                className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-amber-200"
              >
                ↻ {n.message || `Switched to ${n.to}`}
              </span>
            ))}
          </div>
        )}

        {showTyping && <Typing />}

        {m.text && (
          <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{m.text}</div>
        )}

        {m.vizes.map((v, i) => (
          <Suspense key={i} fallback={<ChartFallback />}>
            <ChartBlock spec={v} />
          </Suspense>
        ))}

        <SqlDisclosure sqls={m.sqls} />

        {m.error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {m.error}
          </div>
        )}

        {isLast && !m.streaming && m.followups?.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {m.followups.map((q) => (
              <button
                key={q}
                onClick={() => onFollowup(q)}
                className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600 transition hover:border-indigo-300 hover:text-indigo-600"
              >
                {q}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ChartFallback() {
  return <div className="h-40 animate-pulse rounded-xl border border-slate-200 bg-slate-50" />;
}

function Typing() {
  return (
    <div className="flex gap-1 py-1">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-2 w-2 animate-bounce rounded-full bg-slate-300"
          style={{ animationDelay: `${i * 0.15}s` }}
        />
      ))}
    </div>
  );
}
