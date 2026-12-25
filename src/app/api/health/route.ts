import { NextResponse } from "next/server";
import { getTodayIST } from "@/lib/dates";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "venk-pg",
    todayIST: getTodayIST(),
  });
}
