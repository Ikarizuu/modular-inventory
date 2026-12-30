export default function LoadingCounts() {
  return (
    <div role="status" className="space-y-5">
      <span className="sr-only">Loading stock counts</span>
      <div aria-hidden className="space-y-6 pt-3">
        <div className="skeleton h-5 w-24" />
        <div className="skeleton h-8 w-48" />
        <div className="skeleton h-6 w-28" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="skeleton mt-6 h-11" />
          <div className="skeleton mt-6 h-11" />
          <div className="skeleton mt-6 h-11 sm:col-span-2 lg:col-span-1" />
        </div>
        <div className="skeleton h-5 w-2/3" />
        <div className="divide-y divide-border rounded-[12px] border border-border bg-surface">
          {[1, 2, 3, 4].map((row) => (
            <div className="flex h-28 items-center justify-between px-4 md:h-[72px]" key={row}>
              <div className="skeleton h-8 w-1/3" />
              <div className="skeleton h-11 w-1/4" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
