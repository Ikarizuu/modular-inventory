import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "modular-inventory",
    timestamp: new Date().toISOString(),
  });
}
