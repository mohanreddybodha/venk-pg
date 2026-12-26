import { asc, eq } from "drizzle-orm";
import { AppError, handleApiError } from "@/lib/errors";
import { enforceRateLimit, safeTokenEqual } from "@/lib/rate-limit";
import { getTodayIST } from "@/lib/dates";
import { ensureSettings, okJson } from "@/lib/settings";
import { getDb } from "@/db";
import { beds, floors, rooms, tenantStays } from "@/db/schema";

/**
 * Public read endpoint gated by inviteToken.
 * NEVER exposes any tenant names, phone numbers, emails, or KYC documents.
 */
export async function GET(
  req: Request,
  ctx: { params: Promise<{ inviteToken: string }> },
) {
  try {
    await enforceRateLimit({ req, bucket: "public-apply-get", limit: 15, windowSeconds: 60 });
    const { inviteToken } = await ctx.params;
    const settings = await ensureSettings();

    if (!safeTokenEqual(inviteToken, settings.inviteToken)) {
      throw new AppError(
        "INVITE_INVALID",
        "This invite link is no longer active. Please scan the latest QR code at the PG.",
        404,
      );
    }

    const db = getDb();
    const [floorRows, roomRows, bedRows, activeStays, requestedStays] = await Promise.all([
      db.select().from(floors).orderBy(asc(floors.floorNumber)),
      db.select().from(rooms).orderBy(asc(rooms.roomNumber)),
      db.select({ id: beds.id, roomId: beds.roomId }).from(beds).where(eq(beds.isActive, true)),
      db
        .select({ assignedBedId: tenantStays.assignedBedId })
        .from(tenantStays)
        .where(eq(tenantStays.status, "ACTIVE")),
      db
        .select({ requestedRoomId: tenantStays.requestedRoomId })
        .from(tenantStays)
        .where(eq(tenantStays.status, "REQUESTED")),
    ]);

    const occupiedBedIds = new Set(
      activeStays.map((s) => s.assignedBedId).filter((v): v is string => Boolean(v)),
    );

    const reservedByRoom = new Map<string, number>();
    for (const reqStay of requestedStays) {
      reservedByRoom.set(
        reqStay.requestedRoomId,
        (reservedByRoom.get(reqStay.requestedRoomId) ?? 0) + 1,
      );
    }

    const bedStats = new Map<string, { total: number; occupied: number }>();
    for (const b of bedRows) {
      const stat = bedStats.get(b.roomId) ?? { total: 0, occupied: 0 };
      stat.total += 1;
      if (occupiedBedIds.has(b.id)) stat.occupied += 1;
      bedStats.set(b.roomId, stat);
    }

    const roomsByFloor = new Map<
      string,
      Array<{
        id: string;
        roomNumber: string;
        roomType: "AC" | "NON_AC";
        effectivePrice: number;
        totalBeds: number;
        occupiedBeds: number;
        reservedBeds: number;
        vacantBeds: number;
        isReservedFull: boolean;
        isFull: boolean;
      }>
    >();

    for (const r of roomRows) {
      const stat = bedStats.get(r.id) ?? { total: 0, occupied: 0 };
      const reservedBeds = reservedByRoom.get(r.id) ?? 0;
      const vacantBeds = Math.max(0, stat.total - stat.occupied - reservedBeds);
      const isOccupiedFull = stat.total === 0 || stat.occupied >= stat.total;
      const isReservedFull = !isOccupiedFull && vacantBeds === 0;
      const defaultPrice =
        r.roomType === "AC" ? settings.acPricePerBed : settings.nonAcPricePerBed;

      const list = roomsByFloor.get(r.floorId) ?? [];
      list.push({
        id: r.id,
        roomNumber: r.roomNumber,
        roomType: r.roomType,
        effectivePrice: r.priceOverride ?? defaultPrice,
        totalBeds: stat.total,
        occupiedBeds: stat.occupied,
        reservedBeds,
        vacantBeds,
        isReservedFull,
        isFull: isOccupiedFull || isReservedFull,
      });
      roomsByFloor.set(r.floorId, list);
    }

    const bannerVersion = settings.bannerStorageKey
      ? settings.bannerStorageKey.replace(/^branding\/banner-/, "").replace(/\.[^.]+$/, "")
      : null;
    const bannerUrl = bannerVersion
      ? `/api/public/apply/${encodeURIComponent(inviteToken)}/banner?v=${encodeURIComponent(bannerVersion)}`
      : null;

    return okJson({
      pgName: settings.pgName,
      bannerUrl,
      termsAndConditions: settings.termsAndConditions,
      termsVersion: settings.termsVersion,
      todayIST: getTodayIST(),
      floors: floorRows.map((f) => ({
        id: f.id,
        label: f.label,
        rooms: roomsByFloor.get(f.id) ?? [],
      })),
    });
  } catch (err) {
    return handleApiError(err, { route: "GET /api/public/apply/[inviteToken]" });
  }
}
