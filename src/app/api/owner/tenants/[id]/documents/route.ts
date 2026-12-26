import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/errors";
import { okJson } from "@/lib/settings";
import {
  createPresignedGetUrl,
  deleteStorageObject,
  verifyUploadedObject,
} from "@/lib/storage";
import { docKindSchema } from "@/lib/validation/schemas";
import { getDb } from "@/db";
import { tenantDocuments, tenantStays } from "@/db/schema";

const uuidSchema = z.string().uuid("Invalid tenant ID.");
const replaceSchema = z.object({
  docKind: docKindSchema,
  storageKey: z.string().trim().min(5).max(300),
  mimeType: z.enum(["image/jpeg", "image/png"]),
  sizeBytes: z.number().int().positive().max(10 * 1024 * 1024),
});

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    await requireOwner(req);
    const { id } = await ctx.params;
    const stayId = uuidSchema.parse(id);
    const parsed = replaceSchema.parse(await req.json());

    if (!parsed.storageKey.startsWith("stays/uploads/")) {
      throw new AppError("UPLOAD_INVALID", "Invalid uploaded document reference.", 400);
    }

    const db = getDb();
    const [stay] = await db
      .select({ id: tenantStays.id })
      .from(tenantStays)
      .where(eq(tenantStays.id, stayId))
      .limit(1);

    if (!stay) {
      throw new AppError("NOT_FOUND", "Tenant record not found.", 404);
    }

    const head = await verifyUploadedObject(parsed.storageKey);
    if (!head.exists) {
      throw new AppError(
        "UPLOAD_INVALID",
        "Uploaded image was not found in storage. Please try again.",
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

    const [existingDoc] = await db
      .select({ id: tenantDocuments.id, storageKey: tenantDocuments.storageKey })
      .from(tenantDocuments)
      .where(
        and(
          eq(tenantDocuments.stayId, stayId),
          eq(tenantDocuments.docKind, parsed.docKind),
        ),
      )
      .limit(1);

    if (existingDoc) {
      await db
        .update(tenantDocuments)
        .set({
          storageKey: parsed.storageKey,
          mimeType: parsed.mimeType,
          sizeBytes: parsed.sizeBytes,
        })
        .where(eq(tenantDocuments.id, existingDoc.id));

      // Best-effort cleanup of the replaced file
      if (existingDoc.storageKey !== parsed.storageKey) {
        void deleteStorageObject(existingDoc.storageKey).catch(() => {});
      }
    } else {
      await db.insert(tenantDocuments).values({
        stayId,
        docKind: parsed.docKind,
        storageKey: parsed.storageKey,
        mimeType: parsed.mimeType,
        sizeBytes: parsed.sizeBytes,
      });
    }

    const signedUrl = await createPresignedGetUrl(parsed.storageKey);

    return okJson({
      document: {
        docKind: parsed.docKind,
        mimeType: parsed.mimeType,
        sizeBytes: parsed.sizeBytes,
        url: signedUrl,
      },
    });
  } catch (err) {
    return handleApiError(err, { route: "PATCH /api/owner/tenants/[id]/documents" });
  }
}
