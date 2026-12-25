import { eq } from "drizzle-orm";
import { requireOwner } from "@/lib/auth";
import { AppError, getPgErrorCode, handleApiError } from "@/lib/errors";
import { createRoomSchema } from "@/lib/validation/schemas";
import { okJson } from "@/lib/settings";
import { getPoolDb } from "@/db";
import { beds, floors, rooms } from "@/db/schema";

export async function POST(req: Request) {
  try {
    await requireOwner(req);
    const body = await req.json();
    const parsed = createRoomSchema.parse(body);

    const db = getPoolDb();
    const created = await db.transaction(async (tx) => {
      const [floor] = await tx
        .select({ id: floors.id })
        .from(floors)
        .where(eq(floors.id, parsed.floorId))
        .limit(1);

      if (!floor) {
        throw new AppError("NOT_FOUND", "Selected floor does not exist.", 404);
      }

      const [room] = await tx
        .insert(rooms)
        .values({
          floorId: parsed.floorId,
          roomNumber: parsed.roomNumber,
          roomType: parsed.roomType,
          priceOverride: parsed.priceOverride ?? null,
        })
        .returning();

      if (!room) {
        throw new Error("Failed to create room.");
      }

      const bedValues = Array.from({ length: parsed.bedCount }, (_, idx) => ({
        roomId: room.id,
        bedLabel: `Bed ${idx + 1}`,
        isActive: true,
      }));

      await tx.insert(beds).values(bedValues);
      return room;
    });

    return okJson({ room: created }, 201);
  } catch (err) {
    const pg = getPgErrorCode(err);
    if (pg.code === "23505") {
      return handleApiError(
        new AppError("INVALID_STATE_TRANSITION", "A room with this number already exists.", 409),
        { route: "POST /api/owner/rooms" },
      );
    }
    return handleApiError(err, { route: "POST /api/owner/rooms" });
  }
}
