export async function getDashboard() {
  const res = await fetch("/api/dashboard");
  if (!res.ok) throw new Error(`Failed to load dashboard (${res.status})`);
  return res.json();
}

export async function getOrders({ limit, offset, status, search } = {}) {
  const params = new URLSearchParams();
  if (limit != null) params.set("limit", limit);
  if (offset != null) params.set("offset", offset);
  if (status && status !== "all") params.set("status", status);
  if (search) params.set("search", search);

  const res = await fetch(`/api/orders?${params.toString()}`);
  if (!res.ok) throw new Error(`Failed to load orders (${res.status})`);
  return res.json();
}

// Stream a chat turn. `handlers` maps SSE event names (text, tool, sql, viz,
// error, done) to callbacks. Resolves when the stream ends.
export async function streamChat(messages, handlers = {}, signal) {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages }),
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`Chat request failed (${res.status})`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const dispatch = (event, data) => handlers[event]?.(data);

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sep;
    while ((sep = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);

      let event = "message";
      const dataLines = [];
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
      }
      if (!dataLines.length) continue;
      let payload = {};
      try {
        payload = JSON.parse(dataLines.join("\n"));
      } catch {
        payload = {};
      }
      dispatch(event, payload);
    }
  }
}
