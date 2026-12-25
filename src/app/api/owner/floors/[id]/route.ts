import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/errors";
import { okJson } from "@/lib/settings";
import { getDb } from "@/db";
import { floors, rooms } from "@/db/schema";

const uuidSchema = z.string().uuid("Invalid floor ID.");

export async function DELETE(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    await requireOwner(req);
    const { id } = await ctx.params;
    const floorId = uuidSchema.parse(id);

    const db = getDb();
    const [roomCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(rooms)
      .where(eq(rooms.floorId, floorId));

    if ((roomCount?.count ?? 0) > 0) {
      throw new AppError(
        "ROOM_HAS_ACTIVE_TENANTS",
        "Remove all rooms from this floor before deleting it.",
        409,
      );
    }

    const [deleted] = await db
      .delete(floors)
      .where(eq(floors.id, floorId))
      .returning({ id: floors.id });

    if (!deleted) {
      throw new AppError("NOT_FOUND", "Floor not found.", 404);
    }

    return okJson({ deletedId: deleted.id });
  } catch (err) {
    return handleApiError(err, { route: "DELETE /api/owner/floors/[id]" });
  }
}
