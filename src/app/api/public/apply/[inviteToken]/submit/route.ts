import { and, eq, sql } from "drizzle-orm";
import { AppError, handleApiError } from "@/lib/errors";
import { assertSameOrigin, enforceRateLimit, safeTokenEqual } from "@/lib/rate-limit";
import { ensureSettings, okJson } from "@/lib/settings";
import { verifyUploadedObject } from "@/lib/storage";
import { sendNewApplicationEmail } from "@/lib/email";
import { tenantApplicationSchema } from "@/lib/validation/schemas";
import { getPoolDb } from "@/db";
import { beds, tenantDocuments, tenantStays } from "@/db/schema";

const MIN_HUMAN_SUBMIT_MS = 4000;

export async function POST(
  req: Request,
  ctx: { params: Promise<{ inviteToken: string }> },
) {
  try {
    assertSameOrigin(req);
    await enforceRateLimit({ req, bucket: "public-submit", limit: 5, windowSeconds: 300 });
    const { inviteToken } = await ctx.params;
    const settings = await ensureSettings();

    if (!safeTokenEqual(inviteToken, settings.inviteToken)) {
      throw new AppError(
        "INVITE_INVALID",
        "This invite link is no longer active. Please scan the latest QR code at the PG.",
        404,
      );
    }

    const body = await req.json();
    const parsed = tenantApplicationSchema.parse(body);

    // Bot mitigation: honeypot field must stay empty
    if (parsed.website && parsed.website.length > 0) {
      throw new AppError("VALIDATION_ERROR", "Unable to submit application.", 400);
    }
    // Bot mitigation: reject implausibly fast automated submissions
    if (
      typeof parsed.formOpenedAt === "number" &&
      Date.now() - parsed.formOpenedAt < MIN_HUMAN_SUBMIT_MS
    ) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Please review your details before submitting.",
        400,
      );
    }

    // Ensure every storage key is inside our controlled prefix and is a verified real image
    for (const doc of parsed.documents) {
      if (!doc.storageKey.startsWith("stays/uploads/")) {
        throw new AppError("UPLOAD_INVALID", "Invalid uploaded document reference.", 400);
      }
      const head = await verifyUploadedObject(doc.storageKey);
      if (!head.exists) {
        throw new AppError(
          "UPLOAD_INVALID",
          "One or more uploaded images did not finish uploading. Please retry.",
          400,
        );
      }
      if (!head.validImage) {
        throw new AppError(
          "UPLOAD_INVALID",
          "Only valid JPG or PNG images (max 10 MB) are accepted.",
          400,
        );
      }
    }

    const db = getPoolDb();
    const result = await db.transaction(async (tx) => {
      // Lock the requested room row to avoid race conditions on the last vacant bed
      const lockedRoom = await tx.execute(
        sql`SELECT id, room_number, room_type FROM rooms WHERE id = ${parsed.requestedRoomId} FOR UPDATE`,
      );
      const roomRow = lockedRoom.rows[0] as
        | { id: string; room_number: string; room_type: "AC" | "NON_AC" }
        | undefined;

      if (!roomRow) {
        throw new AppError(
          "NOT_FOUND",
          "Selected room is no longer available. Please choose another room.",
          404,
        );
      }

      const [bedTotalRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(beds)
        .where(and(eq(beds.roomId, parsed.requestedRoomId), eq(beds.isActive, true)));

      const occupiedResult = await tx.execute(
        sql`
          SELECT count(*)::int AS cnt
          FROM tenant_stays ts
          INNER JOIN beds b ON b.id = ts.assigned_bed_id
          WHERE ts.status = 'ACTIVE' AND b.room_id = ${parsed.requestedRoomId}
        `,
      );
      const reservedResult = await tx.execute(
        sql`
          SELECT count(*)::int AS cnt
          FROM tenant_stays ts
          WHERE ts.status = 'REQUESTED' AND ts.requested_room_id = ${parsed.requestedRoomId}
        `,
      );
      const totalBeds = bedTotalRow?.count ?? 0;
      const occupiedBeds = Number(
        (occupiedResult.rows[0] as { cnt?: number } | undefined)?.cnt ?? 0,
      );
      const reservedBeds = Number(
        (reservedResult.rows[0] as { cnt?: number } | undefined)?.cnt ?? 0,
      );

      if (totalBeds === 0 || occupiedBeds + reservedBeds >= totalBeds) {
        throw new AppError(
          "ROOM_FULL",
          occupiedBeds >= totalBeds
            ? `Room ${roomRow.room_number} is now full. Please select another available room.`
            : `All remaining beds in Room ${roomRow.room_number} are reserved by pending requests. Please select another room.`,
          409,
        );
      }

      // Insert stay — partial unique index idx_unique_live_mobile enforces uniqueness atomically
      const [stay] = await tx
        .insert(tenantStays)
        .values({
          status: "REQUESTED",
          fullName: parsed.fullName,
          fatherName: parsed.fatherName,
          mobileNumber: parsed.mobileNumber,
          email: parsed.email,
          emergencyContact: parsed.emergencyContact,
          joiningDate: parsed.joiningDate,
          dob: parsed.dob,
          workingLocation: parsed.workingLocation,
          homeAddress: parsed.homeAddress,
          idProofType: parsed.idProofType,
          requestedRoomId: parsed.requestedRoomId,
          paymentStatus: "PENDING",
          termsAcceptedAt: new Date(),
          termsVersion: settings.termsVersion,
        })
        .returning({ id: tenantStays.id, createdAt: tenantStays.createdAt });

      if (!stay) {
        throw new Error("Failed to save tenant application.");
      }

      await tx.insert(tenantDocuments).values(
        parsed.documents.map((doc) => ({
          stayId: stay.id,
          docKind: doc.docKind,
          storageKey: doc.storageKey,
          mimeType: doc.mimeType,
          sizeBytes: doc.sizeBytes,
        })),
      );

      return {
        stayId: stay.id,
        createdAt: stay.createdAt.toISOString(),
        roomNumber: roomRow.room_number,
        roomType: roomRow.room_type,
      };
    });

    // Non-blocking Resend alert email
    await sendNewApplicationEmail({
      pgName: settings.pgName,
      tenantName: parsed.fullName,
      mobileNumber: parsed.mobileNumber,
      roomNumber: result.roomNumber,
      roomType: result.roomType,
      joiningDate: parsed.joiningDate,
      stayId: result.stayId,
    });

    return okJson(
      {
        stayId: result.stayId,
        referenceCode: result.stayId.slice(0, 8).toUpperCase(),
        submittedAt: result.createdAt,
        pgName: settings.pgName,
        roomNumber: result.roomNumber,
      },
      201,
    );
  } catch (err) {
    return handleApiError(err, { route: "POST /api/public/apply/[inviteToken]/submit" });
  }
}
