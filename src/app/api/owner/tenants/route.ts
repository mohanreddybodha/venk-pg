import { desc, eq, inArray, sql } from "drizzle-orm";
import { requireOwner } from "@/lib/auth";
import { evaluateBillingState, getTodayIST } from "@/lib/dates";
import { handleApiError } from "@/lib/errors";
import { ensureSettings, okJson } from "@/lib/settings";
import { createPresignedGetUrl } from "@/lib/storage";
import { stayStatusSchema } from "@/lib/validation/schemas";
import { getDb } from "@/db";
import { beds, floors, rooms, tenantDocuments, tenantStays } from "@/db/schema";

export async function GET(req: Request) {
  try {
    await requireOwner(req);
    const url = new URL(req.url);
    const status = stayStatusSchema.parse(url.searchParams.get("status") ?? "REQUESTED");
    const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
    const paymentFilter = (url.searchParams.get("payment") ?? "ALL").toUpperCase();
    const roomTypeFilter = (url.searchParams.get("roomType") ?? "ALL").toUpperCase();
    const occupancyFilter = (url.searchParams.get("occupancy") ?? "ALL").toUpperCase();

    const settings = await ensureSettings();
    const db = getDb();
    const todayIST = getTodayIST();

    const [stayRows, roomRows, floorRows, bedRows, activeOccupancyRows, countRows] =
      await Promise.all([
        db
          .select()
          .from(tenantStays)
          .where(eq(tenantStays.status, status))
          .orderBy(desc(tenantStays.createdAt)),
        db.select().from(rooms),
        db.select().from(floors),
        db.select().from(beds).where(eq(beds.isActive, true)),
        db
          .select({ assignedBedId: tenantStays.assignedBedId })
          .from(tenantStays)
          .where(eq(tenantStays.status, "ACTIVE")),
        db
          .select({
            status: tenantStays.status,
            count: sql<number>`count(*)::int`,
          })
          .from(tenantStays)
          .groupBy(tenantStays.status),
      ]);

    // Sync billing cycle state for ACTIVE tenants lazily so statuses never go stale
    if (status === "ACTIVE") {
      for (const s of stayRows) {
        const next = evaluateBillingState({
          joiningDate: s.joiningDate,
          todayIST,
          currentCycleStart: s.currentCycleStart,
          paymentStatus: s.paymentStatus,
          overdueGraceDays: settings.overdueGraceDays,
        });
        if (next.changed) {
          s.currentCycleStart = next.cycleStart;
          s.paymentStatus = next.paymentStatus;
          await db
            .update(tenantStays)
            .set({
              currentCycleStart: next.cycleStart,
              paymentStatus: next.paymentStatus,
              updatedAt: new Date(),
            })
            .where(eq(tenantStays.id, s.id));
        }
      }
    }

    const floorById = new Map(floorRows.map((f) => [f.id, f]));
    const roomById = new Map(roomRows.map((r) => [r.id, r]));
    const bedById = new Map(bedRows.map((b) => [b.id, b]));
    const occupiedBedSet = new Set(
      activeOccupancyRows
        .map((r) => r.assignedBedId)
        .filter((v): v is string => Boolean(v)),
    );

    const roomOccStats = new Map<string, { total: number; occupied: number }>();
    for (const b of bedRows) {
      const stat = roomOccStats.get(b.roomId) ?? { total: 0, occupied: 0 };
      stat.total += 1;
      if (occupiedBedSet.has(b.id)) stat.occupied += 1;
      roomOccStats.set(b.roomId, stat);
    }

    // Fetch avatar PHOTO keys in one query
    const stayIds = stayRows.map((s) => s.id);
    const photoDocs =
      stayIds.length > 0
        ? await db
            .select({ stayId: tenantDocuments.stayId, storageKey: tenantDocuments.storageKey })
            .from(tenantDocuments)
            .where(inArray(tenantDocuments.stayId, stayIds))
        : [];

    const photoKeyByStay = new Map<string, string>();
    for (const d of photoDocs) {
      if (d.storageKey.includes("/photo-")) {
        photoKeyByStay.set(d.stayId, d.storageKey);
      }
    }

    const filtered = stayRows.filter((s) => {
      const assignedBed = s.assignedBedId ? bedById.get(s.assignedBedId) : undefined;
      const room =
        (assignedBed ? roomById.get(assignedBed.roomId) : undefined) ??
        roomById.get(s.requestedRoomId);

      if (q) {
        const matchesName = s.fullName.toLowerCase().includes(q);
        const matchesMobile = s.mobileNumber.includes(q);
        const matchesRoom = (room?.roomNumber ?? "").toLowerCase().includes(q);
        if (!matchesName && !matchesMobile && !matchesRoom) return false;
      }

      if (status === "ACTIVE" && paymentFilter !== "ALL" && s.paymentStatus !== paymentFilter) {
        return false;
      }

      if (roomTypeFilter !== "ALL" && room?.roomType !== roomTypeFilter) {
        return false;
      }

      if (occupancyFilter !== "ALL" && room) {
        const stat = roomOccStats.get(room.id) ?? { total: 0, occupied: 0 };
        const isFull = stat.total > 0 && stat.occupied >= stat.total;
        const isVacant = stat.occupied === 0;
        if (occupancyFilter === "FULL" && !isFull) return false;
        if (occupancyFilter === "VACANT" && !isVacant) return false;
        if (occupancyFilter === "OCCUPIED" && (isVacant || isFull)) return false;
      }

      return true;
    });

    const items = await Promise.all(
      filtered.map(async (s) => {
        const assignedBed = s.assignedBedId ? bedById.get(s.assignedBedId) : undefined;
        const room =
          (assignedBed ? roomById.get(assignedBed.roomId) : undefined) ??
          roomById.get(s.requestedRoomId);
        const floor = room ? floorById.get(room.floorId) : undefined;
        const photoKey = photoKeyByStay.get(s.id);
        let avatarUrl: string | null = null;
        if (photoKey) {
          avatarUrl = await createPresignedGetUrl(photoKey).catch(() => null);
        }

        return {
          id: s.id,
          status: s.status,
          fullName: s.fullName,
          mobileNumber: s.mobileNumber,
          joiningDate: s.joiningDate,
          paymentStatus: s.paymentStatus,
          monthlyRentSnapshot: s.monthlyRentSnapshot,
          roomId: room?.id ?? s.requestedRoomId,
          roomNumber: room?.roomNumber ?? "—",
          roomType: room?.roomType ?? "NON_AC",
          floorLabel: floor?.label ?? "—",
          bedLabel: assignedBed?.bedLabel ?? null,
          avatarUrl,
          checkedOutAt: s.checkedOutAt?.toISOString() ?? null,
          createdAt: s.createdAt.toISOString(),
        };
      }),
    );

    const counts = { requested: 0, active: 0, checkedOut: 0 };
    for (const c of countRows) {
      if (c.status === "REQUESTED") counts.requested = c.count;
      if (c.status === "ACTIVE") counts.active = c.count;
      if (c.status === "CHECKED_OUT") counts.checkedOut = c.count;
    }

    return okJson({ counts, tenants: items });
  } catch (err) {
    return handleApiError(err, { route: "GET /api/owner/tenants" });
  }
}
