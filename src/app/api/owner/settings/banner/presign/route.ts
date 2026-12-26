import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { handleApiError } from "@/lib/errors";
import { okJson } from "@/lib/settings";
import { buildBannerStorageKey, createPresignedPutUrl } from "@/lib/storage";

const presignBannerSchema = z.object({
  mimeType: z.enum(["image/jpeg", "image/png"]),
  sizeBytes: z.number().int().positive().max(10 * 1024 * 1024),
});

export async function POST(req: Request) {
  try {
    await requireOwner(req);
    const parsed = presignBannerSchema.parse(await req.json());

    const storageKey = buildBannerStorageKey(parsed.mimeType);
    const uploadUrl = await createPresignedPutUrl({
      storageKey,
      mimeType: parsed.mimeType,
      sizeBytes: parsed.sizeBytes,
    });

    return okJson({ storageKey, uploadUrl });
  } catch (err) {
    return handleApiError(err, { route: "POST /api/owner/settings/banner/presign" });
  }
}
