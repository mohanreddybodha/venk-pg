import { NextResponse } from "next/server";
import { AppError, handleApiError } from "@/lib/errors";
import { enforceRateLimit, safeTokenEqual } from "@/lib/rate-limit";
import { ensureSettings } from "@/lib/settings";
import { getStorageImageObject } from "@/lib/storage";

/**
 * Same-origin cached branding banner endpoint.
 * - Keeps the S3 bucket 100% private (reads server-side only).
 * - Gated by active inviteToken (revoked links return 404).
 * - Strict image magic-byte check + nosniff header.
 * - Immutable HTTP caching keyed by `?v=<bannerVersion>` so repeat opens paint in 0ms.
 */
export async function GET(
  req: Request,
  ctx: { params: Promise<{ inviteToken: string }> },
) {
  try {
    await enforceRateLimit({
      req,
      bucket: "public-banner-get",
      limit: 30,
      windowSeconds: 60,
    });
    const { inviteToken } = await ctx.params;
    const settings = await ensureSettings();

    if (!safeTokenEqual(inviteToken, settings.inviteToken)) {
      throw new AppError("INVITE_INVALID", "This invite link is no longer active.", 404);
    }

    if (!settings.bannerStorageKey || !settings.bannerStorageKey.startsWith("branding/banner-")) {
      throw new AppError("NOT_FOUND", "No banner configured.", 404);
    }

    const image = await getStorageImageObject(settings.bannerStorageKey);
    if (!image) {
      throw new AppError("NOT_FOUND", "Banner image unavailable.", 404);
    }

    return new NextResponse(Buffer.from(image.bytes), {
      status: 200,
      headers: {
        "Content-Type": image.contentType,
        "Content-Length": String(image.bytes.byteLength),
        "Cache-Control": "public, max-age=604800, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return handleApiError(err, { route: "GET /api/public/apply/[inviteToken]/banner" });
  }
}
