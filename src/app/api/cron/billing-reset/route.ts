import { timingSafeEqual } from "crypto";
import { eq } from "drizzle-orm";
import { AppError, handleApiError } from "@/lib/errors";
import { evaluateBillingState, getTodayIST } from "@/lib/dates";
import { ensureSettings, okJson } from "@/lib/settings";
import { getDb } from "@/db";
import { tenantStays } from "@/db/schema";

function verifyCronSecret(header: string | null): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected || !header || !header.startsWith("Bearer ")) return false;
  const provided = header.slice("Bearer ".length).trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  try {
    if (!verifyCronSecret(req.headers.get("authorization"))) {
      throw new AppError("UNAUTHORIZED", "Invalid cron authorization.", 401);
    }

    const settings = await ensureSettings();
    const db = getDb();
    const todayIST = getTodayIST();

    const active = await db
      .select({
        id: tenantStays.id,
        joiningDate: tenantStays.joiningDate,
        currentCycleStart: tenantStays.currentCycleStart,
        paymentStatus: tenantStays.paymentStatus,
      })
      .from(tenantStays)
      .where(eq(tenantStays.status, "ACTIVE"));

    let updatedCount = 0;
    for (const s of active) {
      const next = evaluateBillingState({
        joiningDate: s.joiningDate,
        todayIST,
        currentCycleStart: s.currentCycleStart,
        paymentStatus: s.paymentStatus,
        overdueGraceDays: settings.overdueGraceDays,
      });
      if (next.changed) {
        await db
          .update(tenantStays)
          .set({
            currentCycleStart: next.cycleStart,
            paymentStatus: next.paymentStatus,
            updatedAt: new Date(),
          })
          .where(eq(tenantStays.id, s.id));
        updatedCount += 1;
      }
    }

    return okJson({ ok: true, todayIST, checked: active.length, updated: updatedCount });
  } catch (err) {
    return handleApiError(err, { route: "POST /api/cron/billing-reset" });
  }
}

export const GET = POST;
