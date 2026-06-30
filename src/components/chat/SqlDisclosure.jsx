export default function SqlDisclosure({ sqls }) {
  if (!sqls?.length) return null;
  return (
    <details className="group rounded-lg border border-slate-200 bg-white">
      <summary className="cursor-pointer select-none list-none px-3 py-2 text-xs font-medium text-slate-500 hover:text-slate-700">
        <span className="group-open:hidden">▸ Show SQL</span>
        <span className="hidden group-open:inline">▾ Hide SQL</span>
        <span className="ml-1 text-slate-400">
          ({sqls.length} quer{sqls.length > 1 ? "ies" : "y"})
        </span>
      </summary>
      <div className="space-y-2 border-t border-slate-100 p-3">
        {sqls.map((q, i) => (
          <pre
            key={i}
            className="overflow-x-auto rounded-md bg-slate-900 px-3 py-2 text-xs leading-relaxed text-slate-100"
          >
            <code>{q}</code>
          </pre>
        ))}
      </div>
    </details>
  );
}
