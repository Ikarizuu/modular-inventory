export default function LoadingSalesLog() {
  return (
    <div role="status" className="space-y-5">
      <span className="sr-only">Loading end-of-day sales</span>
      <div className="skeleton h-8 w-56" />
      <div className="skeleton h-5 w-2/3" />
      <div className="skeleton h-6 w-28" />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="divide-y divide-border rounded-[12px] border border-border bg-surface">
          <div className="p-4"><div className="skeleton mt-12 h-11" /></div>
          {[1, 2, 3, 4, 5].map((row) => (
            <div className="flex h-24 items-center justify-between px-4" key={row}>
              <div className="skeleton h-6 w-1/3" />
              <div className="skeleton h-11 w-32" />
            </div>
          ))}
        </div>
        <div className="space-y-6 rounded-[12px] border border-border bg-surface p-4">
          <div className="skeleton h-6 w-36" />
          {[1, 2, 3, 4, 5].map((row) => <div key={row} className="skeleton h-11" />)}
        </div>
      </div>
    </div>
  );
}
