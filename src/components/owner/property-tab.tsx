"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BedDouble,
  ChevronDown,
  ChevronRight,
  DoorOpen,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Snowflake,
  Trash2,
  Wind,
} from "lucide-react";
import { toast } from "sonner";
import { apiJson } from "@/lib/api-client";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { SlidingCapsule } from "@/components/ui/sliding-capsule";

interface BedItem {
  id: string;
  bedLabel: string;
  isOccupied: boolean;
  occupantName: string | null;
}

interface RoomItem {
  id: string;
  floorId: string;
  roomNumber: string;
  roomType: "AC" | "NON_AC";
  priceOverride: number | null;
  effectivePrice: number;
  totalBeds: number;
  occupiedBeds: number;
  reservedBeds?: number;
  vacantBeds: number;
  isFull: boolean;
  beds: BedItem[];
}

interface FloorItem {
  id: string;
  floorNumber: number;
  label: string;
  totalRooms: number;
  totalBeds: number;
  vacantBeds: number;
  rooms: RoomItem[];
}

interface PropertyPayload {
  summary: {
    totalFloors: number;
    totalRooms: number;
    totalBeds: number;
    occupiedBeds: number;
    vacantBeds: number;
  };
  defaults: {
    acPricePerBed: number;
    nonAcPricePerBed: number;
  };
  floors: FloorItem[];
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function PropertyTab() {
  const [data, setData] = useState<PropertyPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [expandedFloors, setExpandedFloors] = useState<Record<string, boolean>>({});

  // Add Floor sheet state
  const [floorSheetOpen, setFloorSheetOpen] = useState(false);
  const [floorNumber, setFloorNumber] = useState("1");
  const [floorLabel, setFloorLabel] = useState("Floor 1");
  const [floorSaving, setFloorSaving] = useState(false);

  // Add/Edit Room sheet state
  const [roomSheetOpen, setRoomSheetOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<RoomItem | null>(null);
  const [roomFloorId, setRoomFloorId] = useState("");
  const [roomNumber, setRoomNumber] = useState("");
  const [roomType, setRoomType] = useState<"AC" | "NON_AC">("AC");
  const [bedCount, setBedCount] = useState(3);
  const [priceOverride, setPriceOverride] = useState("");
  const [roomSaving, setRoomSaving] = useState(false);

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<
    { kind: "floor"; item: FloorItem } | { kind: "room"; item: RoomItem } | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  const loadProperty = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiJson<PropertyPayload>("/api/owner/property");
      setData(res);
      setExpandedFloors((prev) => {
        const next = { ...prev };
        for (const f of res.floors) {
          if (next[f.id] === undefined) next[f.id] = true;
        }
        return next;
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load property.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProperty();
  }, [loadProperty]);

  const openAddFloor = () => {
    const nextNum = data ? data.floors.length + 1 : 1;
    setFloorNumber(String(nextNum));
    setFloorLabel(`Floor ${nextNum}`);
    setFloorSheetOpen(true);
  };

  const openAddRoom = (defaultFloorId?: string) => {
    const firstFloorId = defaultFloorId ?? data?.floors[0]?.id ?? "";
    if (!firstFloorId) {
      toast.warning("Add a floor first before creating rooms.");
      openAddFloor();
      return;
    }
    setEditingRoom(null);
    setRoomFloorId(firstFloorId);
    setRoomNumber("");
    setRoomType("AC");
    setBedCount(3);
    setPriceOverride("");
    setRoomSheetOpen(true);
  };

  const openEditRoom = (room: RoomItem) => {
    setEditingRoom(room);
    setRoomFloorId(room.floorId);
    setRoomNumber(room.roomNumber);
    setRoomType(room.roomType);
    setBedCount(room.totalBeds || 1);
    setPriceOverride(room.priceOverride !== null ? String(room.priceOverride) : "");
    setRoomSheetOpen(true);
  };

  const handleSaveFloor = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(floorNumber);
    if (!Number.isInteger(num) || num < 0 || num > 50) {
      toast.error("Enter a valid floor number (0–50).");
      return;
    }
    if (!floorLabel.trim()) {
      toast.error("Enter a floor name.");
      return;
    }
    setFloorSaving(true);
    try {
      const created = await apiJson<{
        floor: { id: string; floorNumber: number; label: string };
      }>("/api/owner/floors", {
        method: "POST",
        body: JSON.stringify({ floorNumber: num, label: floorLabel.trim() }),
      });
      setData((prev) => {
        if (!prev) return prev;
        const nextFloors = [
          ...prev.floors,
          {
            id: created.floor.id,
            floorNumber: created.floor.floorNumber,
            label: created.floor.label,
            totalRooms: 0,
            totalBeds: 0,
            vacantBeds: 0,
            rooms: [],
          },
        ].sort((a, b) => a.floorNumber - b.floorNumber);
        return {
          ...prev,
          summary: { ...prev.summary, totalFloors: nextFloors.length },
          floors: nextFloors,
        };
      });
      setExpandedFloors((prev) => ({ ...prev, [created.floor.id]: true }));
      toast.success(`${floorLabel.trim()} added.`);
      setFloorSheetOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add floor.");
    } finally {
      setFloorSaving(false);
    }
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedOverride =
      priceOverride.trim() === "" ? null : Number(priceOverride.trim());
    if (
      parsedOverride !== null &&
      (!Number.isInteger(parsedOverride) || parsedOverride < 0)
    ) {
      toast.error("Enter a valid whole-number custom rent or leave blank.");
      return;
    }

    setRoomSaving(true);
    try {
      if (editingRoom) {
        if (!roomNumber.trim()) {
          toast.error("Enter a room number or name.");
          setRoomSaving(false);
          return;
        }
        await apiJson(`/api/owner/rooms/${editingRoom.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            roomNumber: roomNumber.trim(),
            roomType,
            bedCount,
            priceOverride: parsedOverride,
          }),
        });
        toast.success(`Room ${roomNumber.trim()} updated.`);
      } else {
        if (!roomNumber.trim()) {
          toast.error("Enter a room number (e.g., 101).");
          setRoomSaving(false);
          return;
        }
        await apiJson("/api/owner/rooms", {
          method: "POST",
          body: JSON.stringify({
            floorId: roomFloorId,
            roomNumber: roomNumber.trim(),
            roomType,
            bedCount,
            priceOverride: parsedOverride,
          }),
        });
        toast.success(`Room ${roomNumber.trim()} added.`);
      }
      setRoomSheetOpen(false);
      await loadProperty();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save room.");
    } finally {
      setRoomSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    // Optimistic delete so UI feels instant
    const prevData = data;
    const saved = deleteTarget;
    if (data) {
      if (saved.kind === "floor") {
        const nextFloors = data.floors.filter((f) => f.id !== saved.item.id);
        setData({
          ...data,
          summary: {
            ...data.summary,
            totalFloors: Math.max(0, data.summary.totalFloors - 1),
          },
          floors: nextFloors,
        });
      } else {
        const nextFloors = data.floors.map((f) => {
          if (f.id !== saved.item.floorId) return f;
          const nextRooms = f.rooms.filter((r) => r.id !== saved.item.id);
          return {
            ...f,
            rooms: nextRooms,
            totalRooms: nextRooms.length,
            totalBeds: nextRooms.reduce((a, r) => a + r.totalBeds, 0),
            vacantBeds: nextRooms.reduce((a, r) => a + r.vacantBeds, 0),
          };
        });
        setData({
          ...data,
          summary: {
            ...data.summary,
            totalRooms: Math.max(0, data.summary.totalRooms - 1),
            totalBeds: Math.max(0, data.summary.totalBeds - saved.item.totalBeds),
            vacantBeds: Math.max(0, data.summary.vacantBeds - saved.item.vacantBeds),
          },
          floors: nextFloors,
        });
      }
    }
    setDeleteTarget(null);
    setDeleting(true);
    try {
      if (saved.kind === "floor") {
        await apiJson(`/api/owner/floors/${saved.item.id}`, {
          method: "DELETE",
        });
        toast.success(`${saved.item.label} deleted.`);
      } else {
        await apiJson(`/api/owner/rooms/${saved.item.id}`, {
          method: "DELETE",
        });
        toast.success(`Room ${saved.item.roomNumber} deleted.`);
      }
    } catch (err) {
      if (prevData) setData(prevData);
      toast.error(err instanceof Error ? err.message : "Could not delete item.");
    } finally {
      setDeleting(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-3 py-2" aria-label="Loading property">
        <div className="skeleton-shimmer h-20 rounded-2xl" />
        <div className="flex justify-between gap-2">
          <div className="skeleton-shimmer h-11 w-28 rounded-xl" />
          <div className="skeleton-shimmer h-11 w-28 rounded-xl" />
        </div>
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="skeleton-shimmer h-24 rounded-2xl" />
        ))}
      </div>
    );
  }

  const summary = data?.summary ?? {
    totalFloors: 0,
    totalRooms: 0,
    totalBeds: 0,
    occupiedBeds: 0,
    vacantBeds: 0,
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Compact 4-metric Summary Strip (Apple/Fluent calm tonal rhythm) */}
      <section
        aria-label="Property occupancy summary"
        className="grid grid-cols-4 divide-x divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)] py-3 text-center"
      >
        <div>
          <p className="text-lg font-semibold tabular-nums">{summary.totalFloors}</p>
          <p className="text-xs text-[var(--fg-muted)]">Floors</p>
        </div>
        <div>
          <p className="text-lg font-semibold tabular-nums">{summary.totalRooms}</p>
          <p className="text-xs text-[var(--fg-muted)]">Rooms</p>
        </div>
        <div>
          <p className="text-lg font-semibold tabular-nums text-[var(--accent)]">
            {summary.occupiedBeds}
          </p>
          <p className="text-xs text-[var(--fg-muted)]">Occupied</p>
        </div>
        <div>
          <p className="text-lg font-semibold tabular-nums">{summary.vacantBeds}</p>
          <p className="text-xs text-[var(--fg-muted)]">Vacant</p>
        </div>
      </section>

      {/* Action Row: one primary CTA + one quiet secondary */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={openAddFloor}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium transition hover:bg-[var(--surface-muted)] active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          Add Floor
        </button>
        <button
          type="button"
          onClick={() => openAddRoom()}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)] transition hover:opacity-95 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          Add Room
        </button>
      </div>

      {/* Empty State without box background */}
      {data && data.floors.length === 0 ? (
        <section className="flex min-h-[48dvh] items-center justify-center px-6">
          <div className="text-center">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-[var(--accent)]">
              <BedDouble className="h-6 w-6" />
            </div>
            <h2 className="mt-3 text-base font-semibold">No floors yet</h2>
            <p className="mt-1 text-xs text-[var(--fg-muted)]">
              Add your first floor and configure rooms so tenants can choose a room.
            </p>
            <button
              type="button"
              onClick={openAddFloor}
              className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-fg)] active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" />
              Add First Floor
            </button>
          </div>
        </section>
      ) : (
        <div className="space-y-3">
          {data?.floors.map((floor) => {
            const expanded = expandedFloors[floor.id] ?? true;
            return (
              <section
                key={floor.id}
                className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]"
              >
                {/* Floor Header */}
                <div className="flex items-center justify-between gap-2 px-4 py-3">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedFloors((prev) => ({
                        ...prev,
                        [floor.id]: !expanded,
                      }))
                    }
                    className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-left"
                    aria-expanded={expanded}
                  >
                    {expanded ? (
                      <ChevronDown className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" />
                    )}
                    <span className="truncate text-[15px] font-semibold">
                      {floor.label}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-2 text-xs tabular-nums text-[var(--fg-muted)]">
                      <span className="inline-flex items-center gap-1">
                        <DoorOpen className="h-3 w-3 text-[var(--accent)]" />
                        {floor.totalRooms}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <BedDouble className="h-3 w-3 text-[var(--accent)]" />
                        {floor.vacantBeds} open
                      </span>
                    </span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openAddRoom(floor.id)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--accent)] hover:bg-[var(--surface-muted)]"
                      aria-label={`Add room to ${floor.label}`}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ kind: "floor", item: floor })}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full text-red-500 transition hover:bg-red-500/10 active:scale-95"
                      aria-label={`Delete ${floor.label}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Room Rows */}
                {expanded && (
                  <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                    {floor.rooms.length === 0 ? (
                      <div className="px-4 py-5 text-center text-xs text-[var(--fg-muted)]">
                        No rooms on this floor yet. Tap + to add one.
                      </div>
                    ) : (
                      floor.rooms.map((room) => (
                        <div
                          key={room.id}
                          className="flex items-center justify-between gap-3 px-4 py-3.5"
                        >
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[15px] font-semibold tabular-nums">
                                <DoorOpen className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                                Room {room.roomNumber}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-medium text-[var(--fg-muted)]">
                                {room.roomType === "AC" ? (
                                  <Snowflake className="h-3 w-3 text-sky-500" />
                                ) : (
                                  <Wind className="h-3 w-3" />
                                )}
                                {room.roomType === "AC" ? "AC" : "Non-AC"}
                              </span>
                              {room.isFull ? (
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                    (room.reservedBeds ?? 0) > 0 && room.occupiedBeds < room.totalBeds
                                      ? "border-amber-500/45 text-amber-500"
                                      : "border-red-500/45 text-red-500"
                                  }`}
                                >
                                  {(room.reservedBeds ?? 0) > 0 && room.occupiedBeds < room.totalBeds
                                    ? "Reserved"
                                    : "Full"}
                                </span>
                              ) : (
                                <span className="rounded-full border border-emerald-500/45 px-2 py-0.5 text-[11px] font-semibold text-emerald-500">
                                  {room.vacantBeds} open
                                </span>
                              )}
                              {(room.reservedBeds ?? 0) > 0 && !room.isFull && (
                                <span className="rounded-full border border-amber-500/45 px-2 py-0.5 text-[11px] font-semibold text-amber-500">
                                  {room.reservedBeds} reserved
                                </span>
                              )}
                            </div>

                            {/* Visual bed dots: Teal = Occupied, Orange = Reserved (Pending), Hollow = Vacant */}
                            <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--fg-muted)]">
                              <div
                                className="inline-flex items-center gap-1"
                                aria-label={`${room.occupiedBeds} occupied, ${room.reservedBeds ?? 0} reserved, ${room.totalBeds} total`}
                              >
                                {(() => {
                                  let remainingReserved = room.reservedBeds ?? 0;
                                  return room.beds.map((bed) => {
                                    let dotClass =
                                      "border border-[var(--fg-muted)]/50 bg-transparent";
                                    let dotTitle = `${bed.bedLabel}: Open`;
                                    if (bed.isOccupied) {
                                      dotClass = "bg-[var(--accent)]";
                                      dotTitle = `${bed.bedLabel}: ${bed.occupantName}`;
                                    } else if (remainingReserved > 0) {
                                      remainingReserved -= 1;
                                      dotClass = "bg-amber-500";
                                      dotTitle = `${bed.bedLabel}: Reserved (pending request)`;
                                    }
                                    return (
                                      <span
                                        key={bed.id}
                                        title={dotTitle}
                                        className={`h-2.5 w-2.5 rounded-full ${dotClass}`}
                                      />
                                    );
                                  });
                                })()}
                                <span className="ml-1 inline-flex items-center gap-1 tabular-nums">
                                  <BedDouble className="h-3.5 w-3.5 text-[var(--accent)]" />
                                  {room.occupiedBeds}/{room.totalBeds}
                                </span>
                              </div>
                              <span className="tabular-nums font-medium text-[var(--fg)]">
                                {formatInr(room.effectivePrice)}/mo
                              </span>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditRoom(room)}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
                              aria-label={`Edit Room ${room.roomNumber}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ kind: "room", item: room })}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-red-500 transition hover:bg-red-500/10 active:scale-95"
                              aria-label={`Delete Room ${room.roomNumber}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Add Floor Bottom Sheet */}
      <BottomSheet
        open={floorSheetOpen}
        title="Add Floor"
        description="Configure a floor number and label before adding rooms."
        onClose={() => setFloorSheetOpen(false)}
      >
        <form onSubmit={handleSaveFloor} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fg-muted)]">Number</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={50}
                value={floorNumber}
                onChange={(e) => setFloorNumber(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm tabular-nums outline-none focus-visible:border-[var(--accent)]"
                required
              />
            </label>
            <label className="col-span-2 block space-y-1">
              <span className="text-xs font-medium text-[var(--fg-muted)]">Label</span>
              <input
                type="text"
                value={floorLabel}
                onChange={(e) => setFloorLabel(e.target.value)}
                maxLength={40}
                placeholder="Ground Floor / Floor 1"
                className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:border-[var(--accent)]"
                required
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={floorSaving}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] transition hover:opacity-95 active:scale-[0.98] disabled:opacity-60"
          >
            {floorSaving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Floor
          </button>
        </form>
      </BottomSheet>

      {/* Add / Edit Room Bottom Sheet */}
      <BottomSheet
        open={roomSheetOpen}
        title={editingRoom ? `Edit Room ${editingRoom.roomNumber}` : "Add Room"}
        description="Set AC/Non-AC type, bed count, and monthly rent per bed for this room."
        onClose={() => setRoomSheetOpen(false)}
      >
        <form onSubmit={handleSaveRoom} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {!editingRoom && (
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--fg-muted)]">Floor</span>
                <select
                  value={roomFloorId}
                  onChange={(e) => setRoomFloorId(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:border-[var(--accent)]"
                >
                  {data?.floors.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className={`block space-y-1 ${editingRoom ? "col-span-2" : ""}`}>
              <span className="text-xs font-medium text-[var(--fg-muted)]">
                Room Number / Name
              </span>
              <input
                type="text"
                value={roomNumber}
                onChange={(e) => setRoomNumber(e.target.value)}
                maxLength={20}
                placeholder="101"
                className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm tabular-nums outline-none focus-visible:border-[var(--accent)]"
                required
              />
            </label>
          </div>

          {/* Smooth Sliding Capsule-in-Capsule AC / Non-AC Control */}
          <div className="space-y-1">
            <span className="text-xs font-medium text-[var(--fg-muted)]">Room Type</span>
            <SlidingCapsule<"AC" | "NON_AC">
              ariaLabel="Room type"
              value={roomType}
              onChange={setRoomType}
              options={[
                { id: "AC", label: "AC" },
                { id: "NON_AC", label: "Non-AC" },
              ]}
            />
          </div>

          {/* Bed Count Stepper */}
          <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
            <div>
              <p className="text-sm font-medium">Beds in Room</p>
              <p className="text-xs text-[var(--fg-muted)]">
                Sharing capacity for this room
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setBedCount((c) => Math.max(1, c - 1))}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] active:scale-95"
                aria-label="Decrease beds"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-7 text-center text-base font-semibold tabular-nums">
                {bedCount}
              </span>
              <button
                type="button"
                onClick={() => setBedCount((c) => Math.min(12, c + 1))}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] active:scale-95"
                aria-label="Increase beds"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fg-muted)]">
              Monthly Rent / Bed (₹)
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={priceOverride}
              onChange={(e) => setPriceOverride(e.target.value)}
              placeholder={`e.g., ${
                roomType === "AC"
                  ? (data?.defaults.acPricePerBed ?? 8500)
                  : (data?.defaults.nonAcPricePerBed ?? 6500)
              }`}
              className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm tabular-nums outline-none focus-visible:border-[var(--accent)]"
            />
          </label>

          <button
            type="submit"
            disabled={roomSaving}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] transition hover:opacity-95 active:scale-[0.98] disabled:opacity-60"
          >
            {roomSaving && <Loader2 className="h-4 w-4 animate-spin" />}
            {editingRoom ? "Save Changes" : "Create Room"}
          </button>
        </form>
      </BottomSheet>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.kind === "floor"
            ? `Delete ${deleteTarget.item.label}?`
            : `Delete Room ${deleteTarget?.item.roomNumber}?`
        }
        description={
          deleteTarget?.kind === "floor"
            ? "Only empty floors with no rooms can be deleted."
            : "This removes the room and all its beds. Rooms with tenant history cannot be deleted."
        }
        confirmLabel="Delete"
        danger
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
