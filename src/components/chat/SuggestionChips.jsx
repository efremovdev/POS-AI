const STARTERS = [
  "What's our total revenue and order count?",
  "Show revenue by month",
  "Top 5 products by revenue",
  "How does this month compare to last month?",
  "Revenue by category",
  "Which cities sell the most?",
];

export default function SuggestionChips({ onPick }) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {STARTERS.map((s) => (
        <button
          key={s}
          onClick={() => onPick(s)}
          className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-sm text-slate-600 shadow-sm transition hover:border-indigo-300 hover:text-indigo-600"
        >
          {s}
        </button>
      ))}
    </div>
  );
}
