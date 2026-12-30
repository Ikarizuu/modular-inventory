"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { SheetReview } from "@/types/sync";

const button = "min-h-11 rounded-[6px] bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-60";

export function ItemSync({ version }: { version: string }) {
  const router = useRouter();
  const [review, setReview] = useState<SheetReview | null>(null);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submit(apply: boolean) {
    if (pending || (apply && (!review || review.issues.length))) return;
    setError("");
    setMessage("");
    setPending(apply ? "Checking changes and updating both copies…" : "Comparing inventory and spreadsheet rows…");
    try {
      const response = await fetch("/api/sync/google/" + (apply ? "run" : "preview"), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version, fingerprint: apply ? review?.fingerprint : undefined }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        setError(data.error ?? "Could not confirm the update. Review again.");
        setReview(null);
      } else if (apply) {
        setMessage("Items, stock on hand and transaction ledger updated.");
        setReview(null);
      } else {
        setReview(data.review);
      }
    } catch {
      setReview(null);
      setError("Connection interrupted. Check both copies and review again.");
    } finally {
      if (apply) router.refresh();
      setPending("");
    }
  }

  return (
    <section className="space-y-4 border-t border-border pt-4">
      <h2 className="text-base font-semibold">Inventory tabs</h2>
      <dl className="divide-y divide-border rounded-[6px] border border-border text-sm">
        <div className="p-3">
          <dt className="font-semibold">Items · Editable</dt>
          <dd className="mt-1 text-ink-muted">Edit existing item details. Create new items in Inventory. Keep the header and hidden IDs intact.</dd>
        </div>
        <div className="p-3">
          <dt className="font-semibold">Stock on hand and Transaction ledger · Read-only</dt>
          <dd className="mt-1 text-ink-muted">Each update replaces both reports from inventory records. Changes to these tabs never change stock in the app.</dd>
        </div>
      </dl>
      <p className="rounded-[6px] bg-warn-soft p-3 text-sm">Anyone who can view this file can see unit costs, suppliers and ledger notes. Check file sharing before publishing.</p>
      {review && (
        <div className="space-y-3">
          <h3 className="font-semibold">{review.initial ? "Create three new tabs" : "Review changes"}</h3>
          <p className="tabular text-sm">{review.itemCount} items · {review.stockCount} stock balances · {review.ledgerCount} transactions</p>
          <p className="tabular text-sm">To Sheets · {review.newRows} new item rows and {review.exports} updated fields</p>
          <p className="tabular text-sm">To inventory · {review.imports.length} field changes</p>
          {review.imports.length > 0 && (
            <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-[6px] border border-border text-sm">
              {review.imports.map((entry) => (
                <li className="break-words p-3" key={entry.row + ":" + entry.field}>
                  <p className="font-medium">Row {entry.row} · {entry.name} · {entry.field}</p>
                  <dl className="mt-2 grid grid-cols-2 gap-3">
                    <div><dt className="text-xs font-medium text-ink-muted">App value</dt><dd>{String(entry.before ?? "Empty")}</dd></div>
                    <div><dt className="text-xs font-medium text-ink-muted">Sheet value</dt><dd>{String(entry.after ?? "Empty")}</dd></div>
                  </dl>
                </li>
              ))}
            </ul>
          )}
          {review.issues.length > 0 && <div role="alert" className="rounded-[6px] bg-warn-soft p-3 text-sm">
            <p className="font-semibold">Fix these rows and review again. No changes were applied.</p>
            <ul className="mt-2 max-h-56 space-y-2 overflow-y-auto">{review.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>
          </div>}
        </div>
      )}
      {error && <p role="alert" className="text-danger">{error}</p>}
      {(pending || message) && <p role="status" className="font-medium text-accent">{pending || message}</p>}
      <div className="flex flex-wrap gap-2">
        {review && <button type="button" className="min-h-11 rounded-[6px] px-4 font-medium hover:bg-mist"
          disabled={!!pending} onClick={() => setReview(null)}>Cancel</button>}
        {review && !review.issues.length ? (
          <button type="button" className={button} disabled={!!pending} onClick={() => submit(true)}>
            {review.initial ? "Create and fill tabs" : "Apply changes"}
          </button>
        ) : (
          <button type="button" className={button} disabled={!!pending} onClick={() => submit(false)}>
            {review ? "Review again" : "Review inventory tabs"}
          </button>
        )}
      </div>
    </section>
  );
}
