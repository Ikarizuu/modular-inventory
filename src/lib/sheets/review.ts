import type { Choices, FieldDiff, SheetReview } from "@/types/sync";

export function sourceFor(field: FieldDiff, choices: Choices) {
  if (field.action === "conflict") return choices[field.key];
  return field.action === "import" ? "sheet" : "app";
}

// Both the preview and the server check the final purchase unit and factor
// together. Two individually valid choices can make an invalid pair.
export function reviewSelection(review: SheetReview, choices: Choices) {
  const conflicts = review.fields.filter((field) => field.action === "conflict");
  const unresolved = conflicts.filter((field) => !choices[field.key]).length;
  const imports = review.fields.filter((field) => sourceFor(field, choices) === "sheet").length;
  const exports = review.fields.length - imports - unresolved;
  const issues = [...review.issues];
  const byKey = new Map(review.fields.map((field) => [field.key, field]));
  for (const unit of review.units) {
    const purchase = byKey.get(unit.id + ":purchase_unit");
    const factor = byKey.get(unit.id + ":conversion_factor");
    if ((purchase && !sourceFor(purchase, choices)) || (factor && !sourceFor(factor, choices))) continue;
    const label = purchase && sourceFor(purchase, choices) === "sheet" ? purchase.sheet : unit.purchase;
    const amount = factor && sourceFor(factor, choices) === "sheet" ? factor.sheet : unit.factor;
    if (!label && amount !== 1) {
      issues.push({ row: unit.row, name: unit.name, field: "Conversion factor", value: amount,
        message: "Set a purchase unit or use a conversion factor of 1." });
    }
  }
  const ready = !unresolved && !issues.length && Object.keys(choices).length === conflicts.length;
  const canAutoSync = ready && !review.initial && conflicts.length === 0;
  return { ready, canAutoSync, conflicts, unresolved, imports, exports, issues };
}
