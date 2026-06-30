import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { useState } from "react";
import { PALETTE } from "../charts";
import { fmtCurrency, fmtMoney, fmtNumber, fmtCompact } from "../../lib/format";
import { specToTable, toCsv, downloadCsv, copyTable } from "../../lib/export";

const fmtValue = (v, fmt) => {
  if (fmt === "currency") return fmtCurrency(v);
  if (fmt === "money") return fmtMoney(v);
  if (fmt === "percent") return `${v >= 0 ? "+" : ""}${Number(v).toFixed(1)}%`;
  return fmtNumber(v);
};

const tickFmt = (fmt) => (v) => (fmt === "currency" ? fmtCompact(v) : fmtNumber(v));

const axis = { stroke: "#94a3b8", fontSize: 11, tickLine: false, axisLine: false };
const grid = { strokeDasharray: "3 3", stroke: "#e2e8f0" };
const tip = {
  contentStyle: { borderRadius: 10, border: "1px solid #e2e8f0", fontSize: 12 },
};

export default function ChartBlock({ spec }) {
  const [copied, setCopied] = useState(false);
  if (!spec) return null;

  const slug =
    (spec.title || spec.kind || "report").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") ||
    "report";

  const onCopy = async () => {
    if (await copyTable(specToTable(spec))) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    }
  };
  const onCsv = () => downloadCsv(`${slug}.csv`, toCsv(specToTable(spec)));

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold text-slate-700">{spec.title || "Result"}</h4>
        <div className="flex items-center gap-1">
          <button
            onClick={onCopy}
            className="rounded-md px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
          >
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            onClick={onCsv}
            className="rounded-md px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
          >
            CSV
          </button>
        </div>
      </div>
      <Body spec={spec} />
    </div>
  );
}

function Body({ spec }) {
  switch (spec.kind) {
    case "kpi":
      return <Kpis items={spec.items} />;
    case "line":
      return <Line data={spec.data} fmt={spec.valueFmt} />;
    case "bar":
      return <Bars data={spec.data} fmt={spec.valueFmt} horizontal={spec.horizontal} />;
    case "donut":
      return <DonutChart data={spec.data} fmt={spec.valueFmt} />;
    case "table":
      return <Table spec={spec} />;
    default:
      return null;
  }
}

function Kpis({ items = [] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {items.map((it) => (
        <div key={it.label} className="rounded-lg bg-slate-50 p-3">
          <div className="flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${it.accent || "bg-indigo-500"}`} />
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
              {it.label}
            </p>
          </div>
          <p className="mt-1.5 text-lg font-semibold text-slate-900">
            {fmtValue(it.value, it.fmt)}
          </p>
        </div>
      ))}
    </div>
  );
}

function Line({ data = [], fmt }) {
  return (
    <ResponsiveContainer width="100%" height={240} minWidth={0}>
      <AreaChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
        <defs>
          <linearGradient id="cbLine" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#6366f1" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid {...grid} vertical={false} />
        <XAxis dataKey="label" {...axis} />
        <YAxis tickFormatter={tickFmt(fmt)} {...axis} width={56} />
        <Tooltip formatter={(v) => fmtValue(v, fmt)} {...tip} />
        <Area type="monotone" dataKey="value" stroke="#6366f1" strokeWidth={2.5} fill="url(#cbLine)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function Bars({ data = [], fmt, horizontal }) {
  if (horizontal) {
    return (
      <ResponsiveContainer width="100%" height={Math.max(200, data.length * 34)} minWidth={0}>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid {...grid} horizontal={false} />
          <XAxis type="number" tickFormatter={tickFmt(fmt)} {...axis} />
          <YAxis
            type="category"
            dataKey="label"
            width={130}
            {...axis}
            tick={{ fontSize: 11, fill: "#475569" }}
          />
          <Tooltip formatter={(v) => fmtValue(v, fmt)} {...tip} />
          <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={16}>
            {data.map((_, i) => (
              <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    );
  }

  const rotate = data.length > 5;
  return (
    <ResponsiveContainer width="100%" height={240} minWidth={0}>
      <BarChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
        <CartesianGrid {...grid} vertical={false} />
        <XAxis
          dataKey="label"
          {...axis}
          interval={0}
          angle={rotate ? -20 : 0}
          textAnchor={rotate ? "end" : "middle"}
          height={rotate ? 50 : 30}
        />
        <YAxis tickFormatter={tickFmt(fmt)} {...axis} width={56} />
        <Tooltip formatter={(v) => fmtValue(v, fmt)} {...tip} />
        <Bar dataKey="value" radius={[6, 6, 0, 0]}>
          {data.map((_, i) => (
            <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function DonutChart({ data = [], fmt }) {
  return (
    <ResponsiveContainer width="100%" height={240} minWidth={0}>
      <PieChart>
        <Pie
          data={data}
          dataKey="value"
          nameKey="label"
          innerRadius={55}
          outerRadius={85}
          paddingAngle={2}
          stroke="none"
        >
          {data.map((_, i) => (
            <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
          ))}
        </Pie>
        <Tooltip formatter={(v, n) => [fmtValue(v, fmt), n]} {...tip} />
        <Legend
          iconType="circle"
          formatter={(value) => <span className="text-xs capitalize text-slate-600">{value}</span>}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}

function Table({ spec }) {
  const { columns = [], rows = [], truncated, total } = spec;
  if (!columns.length) return <p className="text-sm text-slate-500">No rows returned.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-400">
            {columns.map((c) => (
              <th key={c} className="py-2 pr-4 font-medium">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-slate-100 last:border-0">
              {r.map((cell, j) => (
                <td key={j} className="py-2 pr-4 text-slate-700">
                  {formatCell(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {truncated && (
        <p className="mt-2 text-xs text-slate-400">
          Showing {rows.length} of {fmtNumber(total)} rows.
        </p>
      )}
    </div>
  );
}

function formatCell(v) {
  if (v == null) return "—";
  if (typeof v === "number")
    return Number.isInteger(v) ? fmtNumber(v) : v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return String(v);
}
