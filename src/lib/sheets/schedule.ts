import "server-only";

import { timingSafeEqual } from "node:crypto";

export function cronConfigured() {
  const secret = process.env.CRON_SECRET;
  return !!secret && /^[!-~]{16,}$/.test(secret) && secret !== "replace-with-random-long-string";
}

export function authorizedCron(request: Request) {
  if (!cronConfigured()) return false;
  const expected = Buffer.from("Bearer " + process.env.CRON_SECRET);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
