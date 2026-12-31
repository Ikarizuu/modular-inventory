export default function LoadingWorkspace() {
  return (
    <div role="status" className="space-y-4 py-3">
      <span className="sr-only">Loading workspace</span>
      <div aria-hidden className="skeleton h-8 w-44" />
      <div aria-hidden className="skeleton h-11" />
      <div aria-hidden className="space-y-2">
        {[1, 2, 3, 4].map(row => <div key={row} className="skeleton h-16" />)}
      </div>
    </div>
  );
}
