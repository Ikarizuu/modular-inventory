import { z } from "zod";

export const moduleFlagsSchema = z.object({
  recipes: z.boolean(),
  unit_conversions: z.boolean(),
  waste: z.boolean(),
  transfers: z.boolean(),
  expiration: z.boolean(),
  prep_batches: z.boolean(),
  cost_margin: z.boolean(),
  eod_sales_log: z.boolean(),
  pos: z.boolean(),
  expenses: z.boolean(),
  sheets_sync: z.boolean(),
});
