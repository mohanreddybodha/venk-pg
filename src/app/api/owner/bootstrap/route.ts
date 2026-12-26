import { sql } from "drizzle-orm";
import { requireOwner } from "@/lib/auth";
import { handleApiError } from "@/lib/errors";
import { ensureSettings, okJson, serializeSettings } from "@/lib/settings";
import { createPresignedGetUrl } from "@/lib/storage";
import { getDb } from "@/db";
import { tenantStays } from "@/db/schema";

export async function GET(req: Request) {
  try {
    const owner = await requireOwner(req);
    const settings = await ensureSettings();
    const db = getDb();

    const [rows, bannerUrl] = await Promise.all([
      db
        .select({
          status: tenantStays.status,
          count: sql<number>`count(*)::int`,
        })
        .from(tenantStays)
        .groupBy(tenantStays.status),
      settings.bannerStorageKey
        ? createPresignedGetUrl(settings.bannerStorageKey).catch(() => null)
        : Promise.resolve(null),
    ]);

    const counts = { requested: 0, active: 0, checkedOut: 0 };
    for (const r of rows) {
      if (r.status === "REQUESTED") counts.requested = r.count;
      if (r.status === "ACTIVE") counts.active = r.count;
      if (r.status === "CHECKED_OUT") counts.checkedOut = r.count;
    }

    return okJson({
      owner: { email: owner.email },
      settings: { ...serializeSettings(settings), bannerUrl },
      counts,
    });
  } catch (err) {
    return handleApiError(err, { route: "GET /api/owner/bootstrap" });
  }
}
