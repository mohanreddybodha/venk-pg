import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/errors";
import { updateRoomSchema } from "@/lib/validation/schemas";
import { okJson } from "@/lib/settings";
import { getPoolDb } from "@/db";
import { beds, rooms, tenantStays } from "@/db/schema";

const uuidSchema = z.string().uuid("Invalid room ID.");

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    await requireOwner(req);
    const { id } = await ctx.params;
    const roomId = uuidSchema.parse(id);
    const body = await req.json();
    const parsed = updateRoomSchema.parse(body);

    const db = getPoolDb();
    const updated = await db.transaction(async (tx) => {
      // Lock the room row to prevent races with concurrent tenant approvals
      const locked = await tx.execute(
        sql`SELECT id, room_type, price_override FROM rooms WHERE id = ${roomId} FOR UPDATE`,
      );
      if (locked.rows.length === 0) {
        throw new AppError("NOT_FOUND", "Room not found.", 404);
      }

      if (
        parsed.roomNumber !== undefined ||
        parsed.roomType !== undefined ||
        parsed.priceOverride !== undefined
      ) {
        await tx
          .update(rooms)
          .set({
            ...(parsed.roomNumber !== undefined ? { roomNumber: parsed.roomNumber } : {}),
            ...(parsed.roomType !== undefined ? { roomType: parsed.roomType } : {}),
            ...(parsed.priceOverride !== undefined
              ? { priceOverride: parsed.priceOverride }
              : {}),
          })
          .where(eq(rooms.id, roomId));
      }

      if (parsed.bedCount !== undefined) {
        const currentBeds = await tx
          .select()
          .from(beds)
          .where(and(eq(beds.roomId, roomId), eq(beds.isActive, true)))
          .orderBy(asc(beds.bedLabel));

        const occupiedRows = await tx
          .select({ bedId: tenantStays.assignedBedId })
          .from(tenantStays)
          .where(eq(tenantStays.status, "ACTIVE"));

        const occupiedSet = new Set(
          occupiedRows.map((r) => r.bedId).filter((v): v is string => Boolean(v)),
        );

        const currentOccupiedInRoom = currentBeds.filter((b) => occupiedSet.has(b.id)).length;
        if (parsed.bedCount < currentOccupiedInRoom) {
          throw new AppError(
            "ROOM_HAS_ACTIVE_TENANTS",
            `Cannot reduce beds below ${currentOccupiedInRoom} because active tenants are assigned.`,
            409,
          );
        }

        const diff = parsed.bedCount - currentBeds.length;
        if (diff > 0) {
          const existingLabels = new Set(currentBeds.map((b) => b.bedLabel));
          const toInsert: Array<{ roomId: string; bedLabel: string; isActive: boolean }> = [];
          let candidateNum = 1;
          while (toInsert.length < diff) {
            const label = `Bed ${candidateNum}`;
            if (!existingLabels.has(label)) {
              toInsert.push({ roomId, bedLabel: label, isActive: true });
            }
            candidateNum += 1;
          }
          await tx.insert(beds).values(toInsert);
        } else if (diff < 0) {
          const removable = currentBeds
            .filter((b) => !occupiedSet.has(b.id))
            .slice(diff); // take last N vacant beds
          const removableIds = removable.map((b) => b.id);
          if (removableIds.length > 0) {
            await tx.delete(beds).where(inArray(beds.id, removableIds));
          }
        }
      }

      const [finalRoom] = await tx
        .select()
        .from(rooms)
        .where(eq(rooms.id, roomId))
        .limit(1);
      return finalRoom;
    });

    return okJson({ room: updated });
  } catch (err) {
    return handleApiError(err, { route: "PATCH /api/owner/rooms/[id]" });
  }
}

export async function DELETE(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    await requireOwner(req);
    const { id } = await ctx.params;
    const roomId = uuidSchema.parse(id);

    const db = getPoolDb();
    await db.transaction(async (tx) => {
      const locked = await tx.execute(
        sql`SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE`,
      );
      if (locked.rows.length === 0) {
        throw new AppError("NOT_FOUND", "Room not found.", 404);
      }

      const [stayCount] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(tenantStays)
        .where(eq(tenantStays.requestedRoomId, roomId));

      if ((stayCount?.count ?? 0) > 0) {
        throw new AppError(
          "ROOM_HAS_ACTIVE_TENANTS",
          "This room has tenant applications or history and cannot be deleted.",
          409,
        );
      }

      await tx.delete(rooms).where(eq(rooms.id, roomId));
    });

    return okJson({ deletedId: roomId });
  } catch (err) {
    return handleApiError(err, { route: "DELETE /api/owner/rooms/[id]" });
  }
}
