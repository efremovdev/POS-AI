import { lazy, Suspense } from "react";
import { usePath } from "./router";
import Sidebar from "./components/Sidebar";

// Code-split the pages so Recharts (the heavy dependency) only loads when a
// chart-bearing page is actually shown, keeping the initial bundle small.
const Chat = lazy(() => import("./pages/Chat"));
const Analytics = lazy(() => import("./pages/Analytics"));
const Orders = lazy(() => import("./pages/Orders"));

export default function App() {
  const path = usePath();

  let Page;
  if (path.startsWith("/analytics") || path.startsWith("/dashboard")) Page = Analytics;
  else if (path.startsWith("/orders")) Page = Orders;
  else Page = Chat;

  return (
    <div className="flex h-full">
      <Sidebar path={path} />
      <div className="min-h-0 flex-1">
        <Suspense fallback={<PageLoading />}>
          <Page />
        </Suspense>
      </div>
    </div>
  );
}

function PageLoading() {
  return (
    <div className="flex h-full items-center justify-center">
      <p className="text-sm text-slate-400">Loading…</p>
    </div>
  );
}
