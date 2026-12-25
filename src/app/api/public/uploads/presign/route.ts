import { AppError, handleApiError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { ensureSettings, okJson } from "@/lib/settings";
import { buildStorageKey, createPresignedPutUrl } from "@/lib/storage";
import { presignUploadSchema } from "@/lib/validation/schemas";

export async function POST(req: Request) {
  try {
    await enforceRateLimit({ req, bucket: "public-presign", limit: 30, windowSeconds: 60 });
    const body = await req.json();
    const parsed = presignUploadSchema.parse(body);

    const settings = await ensureSettings();
    if (parsed.inviteToken !== settings.inviteToken) {
      throw new AppError(
        "INVITE_INVALID",
        "This invite link is no longer active. Please scan the latest QR code.",
        404,
      );
    }

    const storageKey = buildStorageKey(parsed.docKind, parsed.mimeType);
    const uploadUrl = await createPresignedPutUrl({
      storageKey,
      mimeType: parsed.mimeType,
      sizeBytes: parsed.sizeBytes,
    });

    return okJson({ storageKey, uploadUrl });
  } catch (err) {
    return handleApiError(err, { route: "POST /api/public/uploads/presign" });
  }
}
