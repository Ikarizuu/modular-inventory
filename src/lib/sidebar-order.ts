export function readOrder(value: string | null): string[] {
  try {
    const parsed: unknown = JSON.parse(value ?? "[]");
    return Array.isArray(parsed) ? [...new Set(parsed.filter((key): key is string => typeof key === "string"))] : [];
  } catch {
    return [];
  }
}

// Only sort links already allowed by the user's role and enabled modules.
export function orderedLinks<T extends { href: string }>(links: T[], order: string[]): T[] {
  const ranks = new Map(order.map((href, index) => [href, index]));
  return [...links].sort((a, b) => (ranks.get(a.href) ?? order.length) - (ranks.get(b.href) ?? order.length));
}

// Retain positions of temporarily disabled modules when editing other links.
export function mergeOrder(previous: string[], visible: string[]): string[] {
  const active = new Set(visible);
  let index = 0;
  const merged = previous.map(href => active.has(href) ? visible[index++]! : href);
  return merged.concat(visible.slice(index));
}
