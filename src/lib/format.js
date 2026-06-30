const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export const fmtCurrency = (n) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n || 0);

export const fmtMoney = (n) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(n || 0);

export const fmtNumber = (n) => new Intl.NumberFormat("en-US").format(n || 0);

// Compact currency for axis ticks: 1600000 -> "$1.6M", 400000 -> "$400K".
export const fmtCompact = (n) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n || 0);

export const fmtMonth = (m) => {
  if (!m || !m.includes("-")) return m;
  const [y, mm] = m.split("-");
  return `${MONTHS[Number(mm) - 1]} '${y.slice(2)}`;
};

export const fmtDate = (s) => {
  if (!s) return "";
  const d = new Date(s.replace(" ", "T"));
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};
