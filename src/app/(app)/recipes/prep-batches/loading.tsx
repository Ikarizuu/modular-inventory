export default function LoadingPrep() {
  return (
    <div role="status" className="space-y-5">
      <span className="sr-only">Loading prep batches</span>
      <div className="h-8 w-48 skeleton" />
      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-5 rounded-[12px] border border-border bg-surface p-4 sm:p-6">
          {[1, 2, 3, 4].map((key) => <div key={key} className="h-12 skeleton" />)}
        </div>
        <div className="divide-y divide-border">
          {[1, 2, 3].map((key) => <div key={key} className="py-4"><div className="h-10 skeleton" /></div>)}
        </div>
      </div>
    </div>
  );
}
