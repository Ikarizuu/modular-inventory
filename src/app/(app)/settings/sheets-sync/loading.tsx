export default function SheetsLoading() {
  return (
    <div role="status" className="mx-auto max-w-3xl space-y-5">
      <span className="sr-only">Checking Google Sheets connection</span>
      <div className="skeleton h-10 w-24" />
      <div className="skeleton h-14 w-2/3" />
      <div className="skeleton h-48" />
    </div>
  );
}
