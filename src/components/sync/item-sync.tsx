"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { reviewSelection } from "@/lib/sheets/review";
import { FieldReview } from "./field-review";
import type { Choices, SheetReview } from "@/types/sync";

const button = "min-h-11 rounded-[6px] bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-60";

export function ItemSync({ version, initialized }: { version: string; initialized: boolean }) {
  const router = useRouter();
  const [review, setReview] = useState<SheetReview | null>(null);
  const [choices, setChoices] = useState<Choices>({});
  const selection = review && reviewSelection(review, choices);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submit(mode: "preview" | "now" | "apply") {
    const apply = mode === "apply";
    const preview = mode === "preview";
    if (pending || (apply && !selection?.ready)) return;
    if (!apply) setChoices({});
    setError("");
    setMessage("");
    setPending(preview ? "Comparing inventory and spreadsheet rows…" : "Checking changes and updating both copies…");
    try {
      const response = await fetch("/api/sync/google/" + (preview ? "preview" : "run"), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(apply ? { version, fingerprint: review?.fingerprint, choices }
          : preview ? { version } : { version, now: true }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        setError(data.error ?? "Could not confirm the update. Review again.");
        setReview(null);
      } else if (data.ok) {
        setMessage("Items, stock on hand and transaction ledger updated.");
        setReview(null);
      } else {
        setReview(data.review);
      }
    } catch {
      setReview(null);
      setError("Connection interrupted. Check both copies and review again.");
    } finally {
      if (!preview) router.refresh();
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
      {initialized && !review && <p className="text-sm text-ink-muted">Sync now applies changes in both directions. If any field conflicts or needs correction, you’ll see a review before anything is saved.</p>}
      {review && selection && (
        <FieldReview review={review} selection={selection} choices={choices} pending={!!pending}
          choose={(key, side) => setChoices((current) => ({ ...current, [key]: side }))} />
      )}
      {error && <p role="alert" className="text-danger">{error}</p>}
      {(pending || message) && <p role="status" className="font-medium text-accent">{pending || message}</p>}
      <div className="flex flex-wrap gap-2">
        {initialized && !review && <button type="button" className={button} disabled={!!pending}
          onClick={() => submit("now")}>Sync now</button>}
        {review && <button type="button" className="min-h-11 rounded-[6px] px-4 font-medium hover:bg-mist"
          disabled={!!pending} onClick={() => setReview(null)}>Cancel</button>}
        {review && selection && !selection.issues.length ? (
          <button type="button" className={button} disabled={!!pending || !selection.ready} onClick={() => submit("apply")}>
            {review.initial ? "Create and fill tabs" : "Apply changes"}
          </button>
        ) : (
          <button type="button" className={initialized && !review
            ? "min-h-11 rounded-[6px] border border-border px-4 font-medium hover:bg-mist disabled:opacity-60" : button}
            disabled={!!pending} onClick={() => submit("preview")}>
            {review ? "Review again" : "Review inventory tabs"}
          </button>
        )}
      </div>
    </section>
  );
}
