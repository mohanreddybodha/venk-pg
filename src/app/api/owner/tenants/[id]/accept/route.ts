import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { computeCycleStart, getTodayIST } from "@/lib/dates";
import { AppError, handleApiError } from "@/lib/errors";
import { ensureSettings, okJson } from "@/lib/settings";
import { getPoolDb } from "@/db";
import { rooms, tenantStays } from "@/db/schema";

const uuidSchema = z.string().uuid();
const acceptSchema = z.object({
  bedId: z.string().uuid("Please select a valid bed."),
});

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    await requireOwner(req);
    const { id } = await ctx.params;
    const stayId = uuidSchema.parse(id);
    const body = await req.json();
    const { bedId } = acceptSchema.parse(body);

    const settings = await ensureSettings();
    const todayIST = getTodayIST();
    const db = getPoolDb();

    const updated = await db.transaction(async (tx) => {
      // 1. Lock the stay row and ensure it is still REQUESTED
      const lockedStay = await tx.execute(
        sql`SELECT id, status, joining_date FROM tenant_stays WHERE id = ${stayId} FOR UPDATE`,
      );
      const stayRow = lockedStay.rows[0] as
        | { id: string; status: string; joining_date: string }
        | undefined;
      if (!stayRow) {
        throw new AppError("NOT_FOUND", "Tenant application not found.", 404);
      }
      if (stayRow.status !== "REQUESTED") {
        throw new AppError(
          "INVALID_STATE_TRANSITION",
          "This tenant has already been processed.",
          409,
        );
      }

      // 2. Lock the bed row & verify no active tenant occupies it
      const lockedBed = await tx.execute(
        sql`SELECT id, room_id, is_active FROM beds WHERE id = ${bedId} FOR UPDATE`,
      );
      const bedRow = lockedBed.rows[0] as
        | { id: string; room_id: string; is_active: boolean }
        | undefined;
      if (!bedRow || !bedRow.is_active) {
        throw new AppError("NOT_FOUND", "Selected bed is not available.", 404);
      }

      const [existingOcc] = await tx
        .select({ id: tenantStays.id })
        .from(tenantStays)
        .where(
          and(eq(tenantStays.status, "ACTIVE"), eq(tenantStays.assignedBedId, bedId)),
        )
        .limit(1);

      if (existingOcc) {
        throw new AppError(
          "BED_ALREADY_OCCUPIED",
          "This bed was just assigned to another tenant. Please pick a different bed.",
          409,
        );
      }

      const [roomRow] = await tx
        .select({ roomType: rooms.roomType, priceOverride: rooms.priceOverride })
        .from(rooms)
        .where(eq(rooms.id, bedRow.room_id))
        .limit(1);

      const defaultPrice =
        roomRow?.roomType === "AC" ? settings.acPricePerBed : settings.nonAcPricePerBed;
      const rentSnapshot = roomRow?.priceOverride ?? defaultPrice;
      const cycleStart = computeCycleStart(String(stayRow.joining_date).slice(0, 10), todayIST);

      const [res] = await tx
        .update(tenantStays)
        .set({
          status: "ACTIVE",
          assignedBedId: bedId,
          monthlyRentSnapshot: rentSnapshot,
          currentCycleStart: cycleStart,
          paymentStatus: "PENDING",
          acceptedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(eq(tenantStays.id, stayId), eq(tenantStays.status, "REQUESTED")))
        .returning({
          id: tenantStays.id,
          status: tenantStays.status,
          monthlyRentSnapshot: tenantStays.monthlyRentSnapshot,
        });

      return res;
    });

    return okJson({ tenant: updated });
  } catch (err) {
    return handleApiError(err, { route: "POST /api/owner/tenants/[id]/accept" });
  }
}
