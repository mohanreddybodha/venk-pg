import { requireOwner } from "@/lib/auth";
import { AppError, getPgErrorCode, handleApiError } from "@/lib/errors";
import { createFloorSchema } from "@/lib/validation/schemas";
import { okJson } from "@/lib/settings";
import { getDb } from "@/db";
import { floors } from "@/db/schema";

export async function POST(req: Request) {
  try {
    await requireOwner(req);
    const body = await req.json();
    const parsed = createFloorSchema.parse(body);

    const db = getDb();
    const [created] = await db
      .insert(floors)
      .values({
        floorNumber: parsed.floorNumber,
        label: parsed.label,
      })
      .returning();

    return okJson({ floor: created }, 201);
  } catch (err) {
    const pg = getPgErrorCode(err);
    if (pg.code === "23505") {
      return handleApiError(
        new AppError("INVALID_STATE_TRANSITION", "A floor with this number already exists.", 409),
        { route: "POST /api/owner/floors" },
      );
    }
    return handleApiError(err, { route: "POST /api/owner/floors" });
  }
}
