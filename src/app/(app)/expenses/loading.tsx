export default function ExpensesLoading() {
  return (
    <div role="status" className="space-y-5">
      <span className="sr-only">Loading expenses</span>
      <div className="skeleton h-14 w-2/3" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((key) => <div className="skeleton h-16" key={key} />)}
      </div>
      <div className="skeleton h-44 sm:h-24" />
      <div className="skeleton h-56" />
    </div>
  );
}
