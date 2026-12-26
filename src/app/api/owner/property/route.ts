import { asc, eq } from "drizzle-orm";
import { requireOwner } from "@/lib/auth";
import { handleApiError } from "@/lib/errors";
import { ensureSettings, okJson } from "@/lib/settings";
import { getDb } from "@/db";
import { beds, floors, rooms, tenantStays } from "@/db/schema";

export async function GET(req: Request) {
  try {
    await requireOwner(req);
    const settings = await ensureSettings();
    const db = getDb();

    const [floorRows, roomRows, bedRows, activeStays, requestedStays] = await Promise.all([
      db.select().from(floors).orderBy(asc(floors.floorNumber)),
      db.select().from(rooms).orderBy(asc(rooms.roomNumber)),
      db
        .select()
        .from(beds)
        .where(eq(beds.isActive, true))
        .orderBy(asc(beds.bedLabel)),
      db
        .select({
          assignedBedId: tenantStays.assignedBedId,
          fullName: tenantStays.fullName,
        })
        .from(tenantStays)
        .where(eq(tenantStays.status, "ACTIVE")),
      db
        .select({ requestedRoomId: tenantStays.requestedRoomId })
        .from(tenantStays)
        .where(eq(tenantStays.status, "REQUESTED")),
    ]);

    const reservedByRoom = new Map<string, number>();
    for (const reqStay of requestedStays) {
      reservedByRoom.set(
        reqStay.requestedRoomId,
        (reservedByRoom.get(reqStay.requestedRoomId) ?? 0) + 1,
      );
    }

    const occupantByBed = new Map<string, string>();
    for (const s of activeStays) {
      if (s.assignedBedId) {
        occupantByBed.set(s.assignedBedId, s.fullName);
      }
    }

    const bedsByRoom = new Map<
      string,
      Array<{ id: string; bedLabel: string; isOccupied: boolean; occupantName: string | null }>
    >();
    let totalBeds = 0;
    let occupiedBeds = 0;

    for (const b of bedRows) {
      const occupantName = occupantByBed.get(b.id) ?? null;
      const isOccupied = occupantName !== null;
      totalBeds += 1;
      if (isOccupied) occupiedBeds += 1;
      const list = bedsByRoom.get(b.roomId) ?? [];
      list.push({ id: b.id, bedLabel: b.bedLabel, isOccupied, occupantName });
      bedsByRoom.set(b.roomId, list);
    }

    const roomsByFloor = new Map<
      string,
      Array<{
        id: string;
        floorId: string;
        roomNumber: string;
        roomType: "AC" | "NON_AC";
        priceOverride: number | null;
        effectivePrice: number;
        totalBeds: number;
        occupiedBeds: number;
        reservedBeds: number;
        vacantBeds: number;
        isFull: boolean;
        beds: Array<{ id: string; bedLabel: string; isOccupied: boolean; occupantName: string | null }>;
      }>
    >();

    for (const r of roomRows) {
      const rBeds = bedsByRoom.get(r.id) ?? [];
      const rOccupied = rBeds.filter((b) => b.isOccupied).length;
      const rReserved = Math.min(
        Math.max(0, rBeds.length - rOccupied),
        reservedByRoom.get(r.id) ?? 0,
      );
      const rVacant = Math.max(0, rBeds.length - rOccupied - rReserved);
      const defaultPrice =
        r.roomType === "AC" ? settings.acPricePerBed : settings.nonAcPricePerBed;
      const effectivePrice = r.priceOverride ?? defaultPrice;

      const list = roomsByFloor.get(r.floorId) ?? [];
      list.push({
        id: r.id,
        floorId: r.floorId,
        roomNumber: r.roomNumber,
        roomType: r.roomType,
        priceOverride: r.priceOverride,
        effectivePrice,
        totalBeds: rBeds.length,
        occupiedBeds: rOccupied,
        reservedBeds: rReserved,
        vacantBeds: rVacant,
        isFull: rBeds.length > 0 && rOccupied + rReserved >= rBeds.length,
        beds: rBeds,
      });
      roomsByFloor.set(r.floorId, list);
    }

    const resultFloors = floorRows.map((f) => {
      const fRooms = roomsByFloor.get(f.id) ?? [];
      const fVacant = fRooms.reduce((acc, r) => acc + r.vacantBeds, 0);
      const fTotal = fRooms.reduce((acc, r) => acc + r.totalBeds, 0);
      return {
        id: f.id,
        floorNumber: f.floorNumber,
        label: f.label,
        totalRooms: fRooms.length,
        totalBeds: fTotal,
        vacantBeds: fVacant,
        rooms: fRooms,
      };
    });

    return okJson({
      summary: {
        totalFloors: floorRows.length,
        totalRooms: roomRows.length,
        totalBeds,
        occupiedBeds,
        vacantBeds: Math.max(0, totalBeds - occupiedBeds),
      },
      defaults: {
        acPricePerBed: settings.acPricePerBed,
        nonAcPricePerBed: settings.nonAcPricePerBed,
      },
      floors: resultFloors,
    });
  } catch (err) {
    return handleApiError(err, { route: "GET /api/owner/property" });
  }
}
