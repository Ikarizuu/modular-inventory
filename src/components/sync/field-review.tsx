import type { reviewSelection } from "@/lib/sheets/review";
import type { Cell, Choices, FieldDiff, Resolution, SheetReview } from "@/types/sync";

function Value({ value }: { value: Cell }) {
  if (value === null || value === "") return <span className="italic text-ink-muted">Empty</span>;
  return <span className="tabular whitespace-pre-wrap [overflow-wrap:anywhere]">
    {typeof value === "boolean" ? (value ? "TRUE" : "FALSE") : String(value)}
  </span>;
}

interface Decisions {
  choices: Choices;
  choose: (key: string, source: Resolution) => void;
  pending: boolean;
}

function count(n: number, label: string) {
  return n + " " + label + (n === 1 ? "" : "s");
}

function Fields({ fields, choices, choose, pending }: Decisions & { fields: FieldDiff[] }) {
  return (
    <table className="block w-full table-fixed text-left text-sm md:table">
      <thead className="hidden bg-mist text-ink-muted md:table-header-group">
        <tr>
          <th className="w-[30%] p-3 font-medium">Field</th>
          <th className="p-3 font-medium">App value</th>
          <th className="p-3 font-medium">Sheet value</th>
          <th className="w-40 p-3 font-medium">Action</th>
        </tr>
      </thead>
      <tbody className="block divide-y divide-border md:table-row-group">
        {fields.map((entry) => {
          const conflict = entry.action === "conflict";
          const choice = choices[entry.key];
          return (
            <tr key={entry.key} className="grid grid-cols-2 gap-3 p-3 align-top md:table-row md:p-0">
              <th scope="row" className="col-span-2 font-normal [overflow-wrap:anywhere] md:p-3">
                <span className="block text-xs font-medium text-ink-muted">Row {entry.row} · {entry.name}</span>
                <span className="font-semibold">{entry.field}</span>
                {conflict && <span className="mt-1 block text-xs font-medium text-ink-muted">
                  Last sync · <Value value={entry.previous} />
                </span>}
              </th>
              {(["app", "sheet"] as const).map((side) => (
                <td key={side} className={"min-w-0 rounded-[6px] p-2 md:p-3 " +
                  (choice === side ? "bg-accent-soft font-semibold" : "bg-mist md:bg-transparent")}>
                  <span className="mb-1 block text-xs font-medium text-ink-muted md:hidden">
                    {side === "app" ? "App value" : "Sheet value"}
                  </span>
                  <Value value={entry[side]} />
                </td>
              ))}
              <td className="col-span-2 md:p-3">
                {conflict ? (
                  <fieldset disabled={pending} className="flex flex-wrap gap-x-4 md:block">
                    <legend className="sr-only">Choose a value for {entry.field}, row {entry.row}, {entry.name}</legend>
                    {(["app", "sheet"] as const).map((side) => (
                      <label key={side} className="flex min-h-11 cursor-pointer items-center gap-2 font-medium">
                        <input type="radio" name={entry.key} value={side} checked={choice === side}
                          className="size-4 accent-accent" onChange={() => choose(entry.key, side)} />
                        {side === "app" ? "Keep app" : "Keep sheet"}
                      </label>
                    ))}
                  </fieldset>
                ) : <span className="font-medium">{entry.action === "import" ? "Update inventory" : "Update sheet"}</span>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function FieldReview({ review, selection, ...decisions }: Decisions & {
  review: SheetReview; selection: ReturnType<typeof reviewSelection>;
}) {
  const { imports, exports, issues, conflicts, unresolved } = selection;
  const automatic = review.fields.filter((field) => field.action !== "conflict");
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h3 className="font-semibold">{review.initial ? "Create three new tabs" : "Review changes"}</h3>
        <p className="tabular text-sm">{count(review.itemCount, "item")} · {count(review.stockCount, "stock balance")} · {count(review.ledgerCount, "transaction")}</p>
        <p className="tabular text-sm" aria-live="polite">
          To Sheets · {count(review.newRows, "new row")} and {count(exports, "field update")}<br />
          To inventory · {count(imports, "field update")}
        </p>
      </div>

      {issues.length > 0 && (
        <div role="alert" className="rounded-[6px] border border-danger bg-danger-soft p-3 text-sm">
          <h4 className="font-semibold">Fix {issues.length} {issues.length === 1 ? "issue" : "issues"} before applying</h4>
          <p>Check your choices or correct the Items tab and review again. No changes have been applied.</p>
          <ul className="mt-2 max-h-64 divide-y divide-border overflow-y-auto">
            {issues.map((issue, index) => (
              <li key={index} className="py-2 [overflow-wrap:anywhere]">
                <p className="font-semibold">
                  {issue.row && "Row " + issue.row + " · "}{issue.name && issue.name + " · "}{issue.field}
                </p>
                {issue.value !== undefined && <p>Value · <Value value={issue.value} /></p>}
                <p>{issue.message}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {conflicts.length > 0 && (
        <section className="overflow-hidden rounded-[6px] border border-border-strong">
          <div className={"p-3 text-sm " + (unresolved ? "bg-warn-soft" : "bg-accent-soft")}>
            <h4 className="font-semibold" aria-live="polite">
              {unresolved ? "Conflicts to resolve · " + unresolved + " of " + conflicts.length : "All conflicts resolved"}
            </h4>
            <p>Both copies changed since the last sync. The value you keep will replace the other one when you apply.</p>
          </div>
          <Fields fields={conflicts} {...decisions} />
        </section>
      )}
      {automatic.length > 0 && (
        <details open={!conflicts.length} className="overflow-hidden rounded-[6px] border border-border">
          <summary className="min-h-11 cursor-pointer p-3 text-sm font-semibold">Changes without conflicts ({automatic.length})</summary>
          <div className="max-h-96 overflow-y-auto"><Fields fields={automatic} {...decisions} /></div>
        </details>
      )}
      {!review.initial && !review.fields.length && !issues.length && !review.newRows && (
        <p className="text-sm text-ink-muted">Item values match. Applying refreshes the stock and transaction reports.</p>
      )}
    </div>
  );
}
