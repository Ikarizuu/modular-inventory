export default function LoadingBatches() {
  return (
    <div role="status" className="space-y-5">
      <span className="sr-only">Loading batch balances</span>
      <div className="space-y-3 pt-3" aria-hidden>
        <div className="skeleton h-5 w-24" />
        <div className="skeleton h-8 w-64" />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-[2fr_1.2fr_1fr]" aria-hidden>
        <div className="skeleton col-span-2 mt-6 h-11 md:col-span-1" />
        <div className="skeleton mt-6 h-11" />
        <div className="skeleton mt-6 h-11" />
      </div>
      <div className="skeleton h-24 md:h-11" aria-hidden />
      <div className="divide-y divide-border rounded-[12px] border border-border bg-surface" aria-hidden>
        {[1, 2, 3, 4].map((row) => (
          <div key={row} className="flex h-24 items-center justify-between px-4 md:h-16">
            <div className="skeleton h-8 w-2/5" />
            <div className="skeleton h-5 w-1/5" />
          </div>
        ))}
      </div>
    </div>
  );
}
