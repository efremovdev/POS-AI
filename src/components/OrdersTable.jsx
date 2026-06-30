import { useEffect, useState } from "react";
import { getOrders } from "../api";
import { fmtMoney, fmtDate } from "../lib/format";
import Card from "./Card";

const STATUS_STYLES = {
  completed: "bg-emerald-100 text-emerald-700",
  refunded: "bg-amber-100 text-amber-700",
  cancelled: "bg-rose-100 text-rose-700",
};

const FILTERS = ["all", "completed", "refunded", "cancelled"];
const PAGE = 10;

export default function OrdersTable() {
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const t = setTimeout(() => {
      getOrders({ limit: PAGE, offset: page * PAGE, status, search })
        .then((d) => {
          if (!active) return;
          setRows(d.rows);
          setTotal(d.total);
        })
        .finally(() => active && setLoading(false));
    }, 200);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [page, status, search]);

  const pages = Math.max(1, Math.ceil(total / PAGE));
  const from = total === 0 ? 0 : page * PAGE + 1;
  const to = Math.min(total, (page + 1) * PAGE);

  const onFilter = (s) => {
    setStatus(s);
    setPage(0);
  };
  const onSearch = (e) => {
    setSearch(e.target.value);
    setPage(0);
  };

  return (
    <Card
      title="Orders"
      subtitle={`${total.toLocaleString()} matching orders`}
      action={
        <input
          value={search}
          onChange={onSearch}
          placeholder="Search customer or city…"
          className="w-56 rounded-lg border border-slate-200 px-3 py-1.5 text-sm outline-none placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
        />
      }
    >
      <div className="mb-3 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => onFilter(f)}
            className={`rounded-full px-3 py-1 text-xs font-medium capitalize transition ${
              status === f
                ? "bg-indigo-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-400">
              <th className="py-2 pr-4 font-medium">Order</th>
              <th className="py-2 pr-4 font-medium">Date</th>
              <th className="py-2 pr-4 font-medium">Customer</th>
              <th className="py-2 pr-4 font-medium">City</th>
              <th className="py-2 pr-4 font-medium">Items</th>
              <th className="py-2 pr-4 font-medium">Payment</th>
              <th className="py-2 pr-4 font-medium">Status</th>
              <th className="py-2 pr-0 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody className={loading ? "opacity-50" : ""}>
            {rows.map((o) => (
              <tr
                key={o.id}
                className="border-b border-slate-100 last:border-0 hover:bg-slate-50"
              >
                <td className="py-2.5 pr-4 font-mono text-xs text-slate-500">
                  #{o.id}
                </td>
                <td className="py-2.5 pr-4 text-slate-600">{fmtDate(o.date)}</td>
                <td className="py-2.5 pr-4 font-medium text-slate-800">
                  {o.customer}
                </td>
                <td className="py-2.5 pr-4 text-slate-600">{o.city}</td>
                <td className="py-2.5 pr-4 text-slate-600">{o.items}</td>
                <td className="py-2.5 pr-4 text-slate-600">{o.payment}</td>
                <td className="py-2.5 pr-4">
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ${
                      STATUS_STYLES[o.status] || "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {o.status}
                  </span>
                </td>
                <td className="py-2.5 pr-0 text-right font-medium text-slate-800">
                  {fmtMoney(o.total)}
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={8} className="py-10 text-center text-slate-400">
                  No orders match your filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex items-center justify-between text-sm text-slate-500">
        <span>
          Showing <strong className="text-slate-700">{from}</strong>–
          <strong className="text-slate-700">{to}</strong> of{" "}
          {total.toLocaleString()}
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={page === 0}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 disabled:cursor-not-allowed disabled:opacity-40 enabled:hover:bg-slate-50"
          >
            Prev
          </button>
          <span className="text-xs text-slate-400">
            Page {page + 1} / {pages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}
            disabled={page >= pages - 1}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 disabled:cursor-not-allowed disabled:opacity-40 enabled:hover:bg-slate-50"
          >
            Next
          </button>
        </div>
      </div>
    </Card>
  );
}
