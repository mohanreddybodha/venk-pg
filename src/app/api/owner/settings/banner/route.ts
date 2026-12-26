import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/errors";
import { ensureSettings, okJson, serializeSettings } from "@/lib/settings";
import {
  createPresignedGetUrl,
  deleteStorageObject,
  verifyUploadedObject,
} from "@/lib/storage";
import { getDb } from "@/db";
import { pgSettings } from "@/db/schema";

const saveBannerSchema = z.object({
  storageKey: z.string().trim().min(10).max(300),
});

export async function PATCH(req: Request) {
  try {
    await requireOwner(req);
    const { storageKey } = saveBannerSchema.parse(await req.json());

    if (!storageKey.startsWith("branding/banner-")) {
      throw new AppError("UPLOAD_INVALID", "Invalid banner image reference.", 400);
    }

    const head = await verifyUploadedObject(storageKey);
    if (!head.exists) {
      throw new AppError(
        "UPLOAD_INVALID",
        "Banner upload did not finish. Please try again.",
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

    const current = await ensureSettings();
    const db = getDb();

    const [updated] = await db
      .update(pgSettings)
      .set({
        bannerStorageKey: storageKey,
        updatedAt: new Date(),
      })
      .where(eq(pgSettings.id, 1))
      .returning();

    if (!updated) {
      throw new Error("Failed to save banner.");
    }

    // Best-effort cleanup of the previous banner image
    if (current.bannerStorageKey && current.bannerStorageKey !== storageKey) {
      void deleteStorageObject(current.bannerStorageKey).catch(() => {});
    }

    const bannerUrl = await createPresignedGetUrl(storageKey).catch(() => null);
    return okJson({
      settings: { ...serializeSettings(updated), bannerUrl },
    });
  } catch (err) {
    return handleApiError(err, { route: "PATCH /api/owner/settings/banner" });
  }
}

export async function DELETE(req: Request) {
  try {
    await requireOwner(req);
    const current = await ensureSettings();
    const db = getDb();

    const [updated] = await db
      .update(pgSettings)
      .set({
        bannerStorageKey: null,
        updatedAt: new Date(),
      })
      .where(eq(pgSettings.id, 1))
      .returning();

    if (!updated) {
      throw new Error("Failed to remove banner.");
    }

    if (current.bannerStorageKey) {
      void deleteStorageObject(current.bannerStorageKey).catch(() => {});
    }

    return okJson({
      settings: { ...serializeSettings(updated), bannerUrl: null },
    });
  } catch (err) {
    return handleApiError(err, { route: "DELETE /api/owner/settings/banner" });
  }
}
