import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/errors";
import { okJson } from "@/lib/settings";
import { paymentStatusSchema } from "@/lib/validation/schemas";
import { getDb } from "@/db";
import { tenantStays } from "@/db/schema";

const uuidSchema = z.string().uuid();
const bodySchema = z.object({
  paymentStatus: paymentStatusSchema,
});

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    await requireOwner(req);
    const { id } = await ctx.params;
    const stayId = uuidSchema.parse(id);
    const { paymentStatus } = bodySchema.parse(await req.json());

    const db = getDb();
    const [existing] = await db
      .select({
        id: tenantStays.id,
        status: tenantStays.status,
        currentCycleStart: tenantStays.currentCycleStart,
      })
      .from(tenantStays)
      .where(eq(tenantStays.id, stayId))
      .limit(1);

    if (!existing) {
      throw new AppError("NOT_FOUND", "Tenant not found.", 404);
    }
    if (existing.status !== "ACTIVE") {
      throw new AppError(
        "INVALID_STATE_TRANSITION",
        "Payment status can only be changed for active tenants.",
        409,
      );
    }

    const [updated] = await db
      .update(tenantStays)
      .set({
        paymentStatus,
        ...(paymentStatus === "PAID" && existing.currentCycleStart
          ? { lastPaidCycleStart: existing.currentCycleStart }
          : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(tenantStays.id, stayId), eq(tenantStays.status, "ACTIVE")))
      .returning({
        id: tenantStays.id,
        paymentStatus: tenantStays.paymentStatus,
      });

    return okJson({ tenant: updated });
  } catch (err) {
    return handleApiError(err, { route: "PATCH /api/owner/tenants/[id]/payment" });
  }
}
