import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/errors";
import { okJson } from "@/lib/settings";
import { getDb } from "@/db";
import { tenantStays } from "@/db/schema";

const uuidSchema = z.string().uuid();

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    await requireOwner(req);
    const { id } = await ctx.params;
    const stayId = uuidSchema.parse(id);

    const db = getDb();
    const [updated] = await db
      .update(tenantStays)
      .set({
        status: "CHECKED_OUT",
        checkedOutAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(tenantStays.id, stayId), eq(tenantStays.status, "ACTIVE")))
      .returning({
        id: tenantStays.id,
        status: tenantStays.status,
        checkedOutAt: tenantStays.checkedOutAt,
      });

    if (!updated) {
      throw new AppError(
        "INVALID_STATE_TRANSITION",
        "Only active tenants can be checked out.",
        409,
      );
    }

    return okJson({ tenant: updated });
  } catch (err) {
    return handleApiError(err, { route: "POST /api/owner/tenants/[id]/checkout" });
  }
}
