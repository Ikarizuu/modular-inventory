import { handleSheets } from "@/lib/sheets/handler";

export function POST(request: Request) {
  return handleSheets(request, false);
}
