import { eq } from "drizzle-orm";
import { requireOwner } from "@/lib/auth";
import { handleApiError } from "@/lib/errors";
import { ownerSettingsUpdateSchema } from "@/lib/validation/schemas";
import { ensureSettings, okJson, serializeSettings } from "@/lib/settings";
import { getDb } from "@/db";
import { pgSettings } from "@/db/schema";

export async function PUT(req: Request) {
  try {
    await requireOwner(req);
    const body = await req.json();
    const parsed = ownerSettingsUpdateSchema.parse(body);

    const current = await ensureSettings();
    const db = getDb();

    const termsChanged =
      parsed.termsAndConditions !== undefined &&
      parsed.termsAndConditions !== current.termsAndConditions;

    const [updated] = await db
      .update(pgSettings)
      .set({
        ...(parsed.pgName !== undefined ? { pgName: parsed.pgName, isInitialized: true } : {}),
        ...(parsed.termsAndConditions !== undefined
          ? {
              termsAndConditions: parsed.termsAndConditions,
              termsVersion: termsChanged ? current.termsVersion + 1 : current.termsVersion,
            }
          : {}),
        ...(parsed.acPricePerBed !== undefined ? { acPricePerBed: parsed.acPricePerBed } : {}),
        ...(parsed.nonAcPricePerBed !== undefined
          ? { nonAcPricePerBed: parsed.nonAcPricePerBed }
          : {}),
        ...(parsed.overdueGraceDays !== undefined
          ? { overdueGraceDays: parsed.overdueGraceDays }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(pgSettings.id, 1))
      .returning();

    if (!updated) {
      throw new Error("Failed to update PG settings.");
    }

    return okJson({ settings: serializeSettings(updated) });
  } catch (err) {
    return handleApiError(err, { route: "PUT /api/owner/settings" });
  }
}
