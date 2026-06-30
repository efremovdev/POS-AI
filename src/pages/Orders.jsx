import OrdersTable from "../components/OrdersTable";

export default function Orders() {
  return (
    <main className="h-full overflow-y-auto">
      <div className="mx-auto max-w-7xl space-y-6 px-6 py-6">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Orders</h2>
          <p className="text-xs text-slate-400">Search and filter individual orders</p>
        </div>
        <OrdersTable />
      </div>
    </main>
  );
}
