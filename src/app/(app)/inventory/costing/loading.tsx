export default function LoadingCosting() {
  return (
    <div className="space-y-5 motion-safe:animate-pulse" role="status">
      <span className="sr-only">Loading current costs</span>
      <div className="mt-11 h-8 w-56 rounded-[6px] bg-mist" />
      <div className="h-11 max-w-lg rounded-[6px] border border-border bg-surface" />
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_1.1fr]">
        {[1, 2].map((key) => (
          <div key={key} className="space-y-4 rounded-[12px] border border-border bg-surface p-5">
            <div className="h-6 w-1/2 rounded-[6px] bg-mist" />
            {[1, 2, 3, 4].map((row) => <div key={row} className="h-11 rounded-[6px] bg-mist" />)}
          </div>
        ))}
      </div>
    </div>
  );
}
