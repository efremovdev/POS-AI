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
import { fmtCurrency, fmtNumber, fmtMonth, fmtCompact } from "../lib/format";

export const PALETTE = [
  "#6366f1", "#0ea5e9", "#10b981", "#f59e0b",
  "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6",
];

const axis = { stroke: "#94a3b8", fontSize: 12, tickLine: false, axisLine: false };
const grid = { strokeDasharray: "3 3", stroke: "#e2e8f0" };

const tooltipStyle = {
  contentStyle: {
    borderRadius: 10,
    border: "1px solid #e2e8f0",
    fontSize: 12,
    boxShadow: "0 4px 12px rgba(15,23,42,0.08)",
  },
};

export function RevenueAreaChart({ data }) {
  return (
    <ResponsiveContainer width="100%" height={280} minWidth={0}>
      <AreaChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
        <defs>
          <linearGradient id="revGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#6366f1" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid {...grid} vertical={false} />
        <XAxis dataKey="month" tickFormatter={fmtMonth} {...axis} />
        <YAxis tickFormatter={fmtCompact} {...axis} width={56} />
        <Tooltip
          formatter={(v) => [fmtCurrency(v), "Revenue"]}
          labelFormatter={fmtMonth}
          {...tooltipStyle}
        />
        <Area
          type="monotone"
          dataKey="revenue"
          stroke="#6366f1"
          strokeWidth={2.5}
          fill="url(#revGradient)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function CategoryBarChart({ data }) {
  return (
    <ResponsiveContainer width="100%" height={280} minWidth={0}>
      <BarChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
        <CartesianGrid {...grid} vertical={false} />
        <XAxis dataKey="category" {...axis} />
        <YAxis tickFormatter={fmtCompact} {...axis} width={56} />
        <Tooltip formatter={(v) => [fmtCurrency(v), "Revenue"]} {...tooltipStyle} />
        <Bar dataKey="revenue" radius={[6, 6, 0, 0]}>
          {data.map((_, i) => (
            <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TopProductsBar({ data }) {
  return (
    <ResponsiveContainer width="100%" height={280} minWidth={0}>
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
      >
        <CartesianGrid {...grid} horizontal={false} />
        <XAxis type="number" tickFormatter={fmtCompact} {...axis} />
        <YAxis
          type="category"
          dataKey="name"
          width={130}
          {...axis}
          tick={{ fontSize: 11, fill: "#475569" }}
        />
        <Tooltip formatter={(v) => [fmtCurrency(v), "Revenue"]} {...tooltipStyle} />
        <Bar dataKey="revenue" fill="#0ea5e9" radius={[0, 6, 6, 0]} barSize={16} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CityBarChart({ data }) {
  return (
    <ResponsiveContainer width="100%" height={280} minWidth={0}>
      <BarChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
        <CartesianGrid {...grid} vertical={false} />
        <XAxis dataKey="city" {...axis} interval={0} angle={-25} textAnchor="end" height={56} />
        <YAxis tickFormatter={fmtCompact} {...axis} width={56} />
        <Tooltip formatter={(v) => [fmtCurrency(v), "Revenue"]} {...tooltipStyle} />
        <Bar dataKey="revenue" fill="#10b981" radius={[6, 6, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function Donut({ data, dataKey, nameKey, valueFormatter }) {
  return (
    <ResponsiveContainer width="100%" height={280} minWidth={0}>
      <PieChart>
        <Pie
          data={data}
          dataKey={dataKey}
          nameKey={nameKey}
          innerRadius={55}
          outerRadius={85}
          paddingAngle={2}
          stroke="none"
        >
          {data.map((_, i) => (
            <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
          ))}
        </Pie>
        <Tooltip formatter={(v, n) => [valueFormatter(v), n]} {...tooltipStyle} />
        <Legend
          iconType="circle"
          formatter={(value) => (
            <span className="text-xs capitalize text-slate-600">{value}</span>
          )}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function StatusDonut({ data }) {
  return (
    <Donut data={data} dataKey="orders" nameKey="status" valueFormatter={fmtNumber} />
  );
}

export function PaymentDonut({ data }) {
  return (
    <Donut data={data} dataKey="revenue" nameKey="method" valueFormatter={fmtCurrency} />
  );
}
