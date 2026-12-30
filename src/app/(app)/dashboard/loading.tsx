export default function DashboardLoading() {
  return (
    <div className="space-y-4" role="status">
      <span className="sr-only">Loading dashboard</span>
      <div className="skeleton h-8 w-48" />
      <div className="skeleton h-28 sm:h-14" />
      <div className="skeleton h-5 w-2/3" />
      <div className="grid grid-cols-2 gap-1 md:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton h-24" />)}
      </div>
      <div className="skeleton h-96" />
    </div>
  );
}
