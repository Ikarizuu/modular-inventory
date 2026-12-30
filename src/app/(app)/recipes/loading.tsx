export default function LoadingRecipes() {
  return (
    <div role="status" className="max-w-4xl space-y-5 motion-safe:animate-pulse">
      <span className="sr-only">Loading recipes</span>
      <div className="h-8 w-40 rounded-[6px] bg-mist" />
      <div className="h-11 rounded-[6px] border border-border bg-surface" />
      <div className="divide-y divide-border rounded-[12px] border border-border bg-surface">
        {[1, 2, 3].map((key) => (
          <div key={key} className="space-y-3 p-4">
            <div className="h-5 w-1/3 rounded-[6px] bg-mist" />
            <div className="h-4 w-1/2 rounded-[6px] bg-mist" />
            <div className="h-6 w-24 rounded-[6px] bg-mist" />
          </div>
        ))}
      </div>
    </div>
  );
}
