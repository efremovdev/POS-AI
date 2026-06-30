import { useEffect, useRef, useState } from "react";
import { streamChat } from "../api";
import Composer from "../components/chat/Composer";
import SuggestionChips from "../components/chat/SuggestionChips";
import Message from "../components/chat/Message";

let idSeq = 0;
const uid = () => `m${++idSeq}`;

const GREETING =
  "Ask me anything about your sales — revenue, top products, trends, comparisons. I'll pull the numbers from your live database and chart them.";

export default function Chat() {
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const patch = (id, updater) =>
    setMessages((ms) => ms.map((m) => (m.id === id ? updater(m) : m)));

  async function send(text) {
    const q = text.trim();
    if (!q || busy) return;

    // Replay prior text turns for multi-turn context (tool calls are re-derived).
    const history = messages
      .filter((m) => m.text && !m.error)
      .map((m) => ({ role: m.role, content: m.text }));
    history.push({ role: "user", content: q });

    const userMsg = { id: uid(), role: "user", text: q };
    const aId = uid();
    const aMsg = {
      id: aId,
      role: "assistant",
      text: "",
      vizes: [],
      sqls: [],
      tools: [],
      followups: [],
      notices: [],
      model: null,
      tier: null,
      streaming: true,
    };
    setMessages((ms) => [...ms, userMsg, aMsg]);
    setBusy(true);

    try {
      await streamChat(history, {
        meta: ({ model, tier }) => patch(aId, (m) => ({ ...m, model, tier })),
        text: ({ delta }) => patch(aId, (m) => ({ ...m, text: m.text + (delta || "") })),
        tool: ({ name }) =>
          patch(aId, (m) => (m.tools.includes(name) ? m : { ...m, tools: [...m.tools, name] })),
        sql: ({ sql }) => patch(aId, (m) => ({ ...m, sqls: [...m.sqls, sql] })),
        viz: (spec) => patch(aId, (m) => ({ ...m, vizes: [...m.vizes, spec] })),
        notice: (n) => patch(aId, (m) => ({ ...m, notices: [...m.notices, n], model: n.to || m.model })),
        followups: ({ questions }) => patch(aId, (m) => ({ ...m, followups: questions || [] })),
        error: ({ message }) => patch(aId, (m) => ({ ...m, error: message, streaming: false })),
      });
    } catch (e) {
      patch(aId, (m) => ({ ...m, error: m.error || String(e.message || e), streaming: false }));
    } finally {
      patch(aId, (m) => ({ ...m, streaming: false }));
      setBusy(false);
    }
  }

  const empty = messages.length === 0;

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col px-4">
      <div ref={scrollRef} className="flex-1 space-y-5 overflow-y-auto py-6">
        {empty ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-600 text-xl font-bold text-white">
              P
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-800">POS reporting assistant</h2>
            <p className="mt-1 max-w-md text-sm text-slate-500">{GREETING}</p>
            <div className="mt-6 w-full max-w-xl">
              <SuggestionChips onPick={send} />
            </div>
          </div>
        ) : (
          messages.map((m, i) => (
            <Message key={m.id} m={m} isLast={i === messages.length - 1} onFollowup={send} />
          ))
        )}
      </div>

      <div className="border-t border-slate-200 bg-slate-50/80 py-3">
        <Composer onSend={send} busy={busy} />
        <p className="mt-2 text-center text-[11px] text-slate-400">
          Answers come from your live pos.db. AI can make mistakes — use “Show SQL” to verify.
        </p>
      </div>
    </div>
  );
}
