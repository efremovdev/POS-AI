import { useEffect, useState } from "react";
import { getDashboard } from "../api";
import { fmtCurrency, fmtMoney, fmtNumber } from "../lib/format";
import KpiCard from "../components/KpiCard";
import Card from "../components/Card";
import {
  RevenueAreaChart,
  CategoryBarChart,
  TopProductsBar,
  CityBarChart,
  StatusDonut,
  PaymentDonut,
} from "../components/charts";

export default function Analytics() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    getDashboard().then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <CenterMessage title="Couldn't load data" body={error} />;
  if (!data) return <CenterMessage title="Loading analytics…" />;

  const { kpis } = data;

  return (
    <main className="h-full overflow-y-auto">
      <div className="mx-auto max-w-7xl space-y-6 px-6 py-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Sales overview</h2>
            <p className="text-xs text-slate-400">Last 12 months</p>
          </div>
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-600">
            {fmtNumber(kpis.orders)} completed orders
          </span>
        </div>

        {/* KPI cards */}
        <section className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
          <KpiCard
            label="Revenue"
            value={fmtCurrency(kpis.revenue)}
            sublabel="Completed orders"
            accent="bg-indigo-500"
          />
          <KpiCard
            label="Orders"
            value={fmtNumber(kpis.orders)}
            sublabel="Completed"
            accent="bg-sky-500"
          />
          <KpiCard
            label="Avg Order"
            value={fmtMoney(kpis.avgOrder)}
            sublabel="Per completed order"
            accent="bg-emerald-500"
          />
          <KpiCard
            label="Units Sold"
            value={fmtNumber(kpis.units)}
            sublabel="Line-item quantity"
            accent="bg-amber-500"
          />
          <KpiCard
            label="Customers"
            value={fmtNumber(kpis.customers)}
            sublabel="Total registered"
            accent="bg-violet-500"
          />
        </section>

        {/* Charts */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card
            title="Revenue over time"
            subtitle="Monthly, completed orders"
            className="lg:col-span-2"
          >
            <div className="h-72">
              <RevenueAreaChart data={data.revenueByMonth} />
            </div>
          </Card>

          <Card title="Orders by status">
            <div className="h-72">
              <StatusDonut data={data.statusBreakdown} />
            </div>
          </Card>

          <Card title="Top products" subtitle="By revenue" className="lg:col-span-2">
            <div className="h-72">
              <TopProductsBar data={data.topProducts} />
            </div>
          </Card>

          <Card title="Revenue by payment">
            <div className="h-72">
              <PaymentDonut data={data.paymentBreakdown} />
            </div>
          </Card>

          <Card title="Revenue by category" className="lg:col-span-2">
            <div className="h-72">
              <CategoryBarChart data={data.revenueByCategory} />
            </div>
          </Card>

          <Card title="Top cities" subtitle="By revenue">
            <div className="h-72">
              <CityBarChart data={data.revenueByCity} />
            </div>
          </Card>
        </section>

        <footer className="pb-4 pt-2 text-center text-xs text-slate-400">
          Data from local SQLite (pos.db)
        </footer>
      </div>
    </main>
  );
}

function CenterMessage({ title, body }) {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="text-center">
        <p className="text-base font-medium text-slate-700">{title}</p>
        {body && <p className="mt-1 text-sm text-slate-400">{body}</p>}
      </div>
    </div>
  );
}
