import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/errors";
import { okJson } from "@/lib/settings";
import { buildStorageKey, createPresignedPutUrl } from "@/lib/storage";
import { docKindSchema } from "@/lib/validation/schemas";
import { getDb } from "@/db";
import { tenantStays } from "@/db/schema";

const uuidSchema = z.string().uuid("Invalid tenant ID.");
const presignSchema = z.object({
  docKind: docKindSchema,
  mimeType: z.enum(["image/jpeg", "image/png"]),
  sizeBytes: z.number().int().positive().max(10 * 1024 * 1024),
});

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    await requireOwner(req);
    const { id } = await ctx.params;
    const stayId = uuidSchema.parse(id);
    const parsed = presignSchema.parse(await req.json());

    const db = getDb();
    const [stay] = await db
      .select({ id: tenantStays.id })
      .from(tenantStays)
      .where(eq(tenantStays.id, stayId))
      .limit(1);

    if (!stay) {
      throw new AppError("NOT_FOUND", "Tenant record not found.", 404);
    }

    const storageKey = buildStorageKey(parsed.docKind, parsed.mimeType);
    const uploadUrl = await createPresignedPutUrl({
      storageKey,
      mimeType: parsed.mimeType,
      sizeBytes: parsed.sizeBytes,
    });

    return okJson({ storageKey, uploadUrl });
  } catch (err) {
    return handleApiError(err, {
      route: "POST /api/owner/tenants/[id]/documents/presign",
    });
  }
}
