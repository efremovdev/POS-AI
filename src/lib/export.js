// Turn a chart/table viz spec into tabular data, plus CSV / clipboard helpers.

export function specToTable(spec) {
  if (!spec) return { headers: [], rows: [] };
  switch (spec.kind) {
    case "table":
      return { headers: spec.columns || [], rows: spec.rows || [] };
    case "kpi":
      return { headers: ["Metric", "Value"], rows: (spec.items || []).map((it) => [it.label, it.value]) };
    case "line":
    case "bar":
    case "donut":
      return { headers: ["Label", "Value"], rows: (spec.data || []).map((d) => [d.label, d.value]) };
    default:
      return { headers: [], rows: [] };
  }
}

const esc = (v) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv({ headers, rows }) {
  const lines = [];
  if (headers.length) lines.push(headers.map(esc).join(","));
  for (const r of rows) lines.push(r.map(esc).join(","));
  return lines.join("\n");
}

export function downloadCsv(filename, csv) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function copyTable({ headers, rows }) {
  const tsv = [headers.join("\t"), ...rows.map((r) => r.join("\t"))].filter(Boolean).join("\n");
  try {
    await navigator.clipboard.writeText(tsv);
    return true;
  } catch {
    return false;
  }
}
