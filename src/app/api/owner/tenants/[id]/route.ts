import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/errors";
import { okJson } from "@/lib/settings";
import { createPresignedGetUrl, deleteStorageObject } from "@/lib/storage";
import { getDb } from "@/db";
import { beds, floors, rooms, tenantDocuments, tenantStays } from "@/db/schema";

const uuidSchema = z.string().uuid("Invalid tenant ID.");

export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    await requireOwner(req);
    const { id } = await ctx.params;
    const stayId = uuidSchema.parse(id);

    const db = getDb();
    const [stay] = await db
      .select()
      .from(tenantStays)
      .where(eq(tenantStays.id, stayId))
      .limit(1);

    if (!stay) {
      throw new AppError("NOT_FOUND", "Tenant record not found.", 404);
    }

    const [docs, assignedBedRows, reqRoomRows] = await Promise.all([
      db.select().from(tenantDocuments).where(eq(tenantDocuments.stayId, stayId)),
      stay.assignedBedId
        ? db.select().from(beds).where(eq(beds.id, stay.assignedBedId)).limit(1)
        : Promise.resolve([]),
      db.select().from(rooms).where(eq(rooms.id, stay.requestedRoomId)).limit(1),
    ]);

    const assignedBed = assignedBedRows[0] ?? null;
    const room =
      assignedBed
        ? (await db.select().from(rooms).where(eq(rooms.id, assignedBed.roomId)).limit(1))[0] ??
          null
        : reqRoomRows[0] ?? null;
    const floor = room
      ? (await db.select().from(floors).where(eq(floors.id, room.floorId)).limit(1))[0] ?? null
      : null;

    const signedDocs = await Promise.all(
      docs.map(async (d) => ({
        docKind: d.docKind,
        mimeType: d.mimeType,
        sizeBytes: d.sizeBytes,
        url: await createPresignedGetUrl(d.storageKey).catch(() => null),
      })),
    );

    return okJson({
      tenant: {
        id: stay.id,
        status: stay.status,
        fullName: stay.fullName,
        fatherName: stay.fatherName,
        mobileNumber: stay.mobileNumber,
        email: stay.email,
        emergencyContact: stay.emergencyContact,
        joiningDate: stay.joiningDate,
        dob: stay.dob,
        workingLocation: stay.workingLocation,
        homeAddress: stay.homeAddress,
        idProofType: stay.idProofType,
        requestedRoomId: stay.requestedRoomId,
        assignedBedId: stay.assignedBedId,
        bedLabel: assignedBed?.bedLabel ?? null,
        roomNumber: room?.roomNumber ?? "—",
        roomType: room?.roomType ?? "NON_AC",
        floorLabel: floor?.label ?? "—",
        monthlyRentSnapshot: stay.monthlyRentSnapshot,
        paymentStatus: stay.paymentStatus,
        currentCycleStart: stay.currentCycleStart,
        lastPaidCycleStart: stay.lastPaidCycleStart,
        termsAcceptedAt: stay.termsAcceptedAt.toISOString(),
        termsVersion: stay.termsVersion,
        acceptedAt: stay.acceptedAt?.toISOString() ?? null,
        checkedOutAt: stay.checkedOutAt?.toISOString() ?? null,
        createdAt: stay.createdAt.toISOString(),
        documents: signedDocs,
      },
    });
  } catch (err) {
    return handleApiError(err, { route: "GET /api/owner/tenants/[id]" });
  }
}

export async function DELETE(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    await requireOwner(req);
    const { id } = await ctx.params;
    const stayId = uuidSchema.parse(id);

    const db = getDb();
    const docs = await db
      .select({ storageKey: tenantDocuments.storageKey })
      .from(tenantDocuments)
      .where(eq(tenantDocuments.stayId, stayId));

    const [deleted] = await db
      .delete(tenantStays)
      .where(and(eq(tenantStays.id, stayId), eq(tenantStays.status, "REQUESTED")))
      .returning({ id: tenantStays.id, status: tenantStays.status });

    if (!deleted) {
      throw new AppError(
        "INVALID_STATE_TRANSITION",
        "Only pending requested applications can be rejected or deleted.",
        409,
      );
    }

    // Best-effort cleanup of private storage objects
    await Promise.allSettled(docs.map((d) => deleteStorageObject(d.storageKey)));

    return okJson({ deletedId: deleted.id });
  } catch (err) {
    return handleApiError(err, { route: "DELETE /api/owner/tenants/[id]" });
  }
}
