import { requireOwner } from "@/lib/auth";
import { handleApiError } from "@/lib/errors";
import { okJson, rotateInviteToken, serializeSettings } from "@/lib/settings";

export async function POST(req: Request) {
  try {
    await requireOwner(req);
    const updated = await rotateInviteToken();
    return okJson({ settings: serializeSettings(updated) });
  } catch (err) {
    return handleApiError(err, { route: "POST /api/owner/invite/regenerate" });
  }
}
