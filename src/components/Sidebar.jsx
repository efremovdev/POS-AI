import { Link } from "../router";

const ICONS = {
  chat: "M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.77 9.77 0 0 1-4-.85L3 20l1.35-3.5A7.6 7.6 0 0 1 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8Z",
  analytics: "M4 19V5M4 19h16M8 16v-5M13 16V8M18 16v-3",
  orders: "M8 6h11M8 12h11M8 18h11M3.5 6h.01M3.5 12h.01M3.5 18h.01",
};

function Icon({ d }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5 shrink-0"
    >
      <path d={d} />
    </svg>
  );
}

const NAV = [
  { to: "/", label: "Ask AI", icon: "chat", match: (p) => p === "/" || p.startsWith("/chat") },
  {
    to: "/analytics",
    label: "Analytics",
    icon: "analytics",
    match: (p) => p.startsWith("/analytics") || p.startsWith("/dashboard"),
  },
  { to: "/orders", label: "Orders", icon: "orders", match: (p) => p.startsWith("/orders") },
];

export default function Sidebar({ path }) {
  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="flex items-center gap-3 px-5 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-base font-bold text-white">
          P
        </div>
        <div className="leading-tight">
          <p className="text-sm font-semibold text-slate-900">POS Analytics</p>
          <p className="text-[11px] text-slate-400">Coffee shop</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-2">
        {NAV.map((item) => {
          const active = item.match(path);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                active ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Icon d={ICONS[item.icon]} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-100 px-5 py-3 text-[11px] text-slate-400">
        Local SQLite · pos.db
      </div>
    </aside>
  );
}
