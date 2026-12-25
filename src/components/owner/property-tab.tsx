"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Snowflake,
  Trash2,
  Wind,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { apiJson } from "@/lib/api-client";
import { ConfirmModal } from "@/components/confirm-modal";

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
      await apiJson("/api/owner/floors", {
        method: "POST",
        body: JSON.stringify({ floorNumber: num, label: floorLabel.trim() }),
      });
      toast.success(`${floorLabel.trim()} added.`);
      setFloorSheetOpen(false);
      await loadProperty();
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
        await apiJson(`/api/owner/rooms/${editingRoom.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            roomType,
            bedCount,
            priceOverride: parsedOverride,
          }),
        });
        toast.success(`Room ${editingRoom.roomNumber} updated.`);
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
    setDeleting(true);
    try {
      if (deleteTarget.kind === "floor") {
        await apiJson(`/api/owner/floors/${deleteTarget.item.id}`, {
          method: "DELETE",
        });
        toast.success(`${deleteTarget.item.label} deleted.`);
      } else {
        await apiJson(`/api/owner/rooms/${deleteTarget.item.id}`, {
          method: "DELETE",
        });
        toast.success(`Room ${deleteTarget.item.roomNumber} deleted.`);
      }
      setDeleteTarget(null);
      await loadProperty();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete item.");
    } finally {
      setDeleting(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-3 py-2">
        <div className="h-20 animate-pulse rounded-2xl bg-[var(--surface)]" />
        <div className="h-28 animate-pulse rounded-2xl bg-[var(--surface)]" />
        <div className="h-28 animate-pulse rounded-2xl bg-[var(--surface)]" />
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
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm font-medium transition hover:bg-[var(--surface-muted)] active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          Add Floor
        </button>
        <button
          type="button"
          onClick={() => openAddRoom()}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)] transition hover:opacity-95 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          Add Room
        </button>
      </div>

      {/* Empty State */}
      {data && data.floors.length === 0 ? (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-[var(--accent)]">
            <Building2 className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-base font-semibold">No floors configured yet</h2>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">
            Add your first floor and rooms so tenants can pick a room when they
            scan your QR code.
          </p>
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
                    <span className="shrink-0 text-xs tabular-nums text-[var(--fg-muted)]">
                      {floor.totalRooms} {floor.totalRooms === 1 ? "room" : "rooms"} •{" "}
                      {floor.vacantBeds} vacant
                    </span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openAddRoom(floor.id)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--accent)] hover:bg-[var(--surface-muted)]"
                      aria-label={`Add room to ${floor.label}`}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ kind: "floor", item: floor })}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-red-500/10 hover:text-red-500"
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
                              <span className="text-[15px] font-semibold tabular-nums">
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
                                <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-semibold text-red-500">
                                  Full
                                </span>
                              ) : (
                                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                                  {room.vacantBeds} vacant
                                </span>
                              )}
                            </div>

                            {/* Visual bed dots + rent */}
                            <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--fg-muted)]">
                              <div
                                className="inline-flex items-center gap-1"
                                aria-label={`${room.occupiedBeds} of ${room.totalBeds} beds occupied`}
                              >
                                {room.beds.map((bed) => (
                                  <span
                                    key={bed.id}
                                    title={
                                      bed.isOccupied
                                        ? `${bed.bedLabel}: ${bed.occupantName}`
                                        : `${bed.bedLabel}: Vacant`
                                    }
                                    className={`h-2.5 w-2.5 rounded-full ${
                                      bed.isOccupied
                                        ? "bg-[var(--accent)]"
                                        : "border border-[var(--fg-muted)]/50 bg-transparent"
                                    }`}
                                  />
                                ))}
                                <span className="ml-1 tabular-nums">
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
                              className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
                              aria-label={`Edit Room ${room.roomNumber}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ kind: "room", item: room })}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[var(--fg-muted)] hover:bg-red-500/10 hover:text-red-500"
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
      {floorSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="floor-sheet-title"
        >
          <form
            onSubmit={handleSaveFloor}
            className="w-full max-w-md space-y-4 rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5"
          >
            <div className="flex items-center justify-between">
              <h2 id="floor-sheet-title" className="text-base font-semibold">
                Add Floor
              </h2>
              <button
                type="button"
                onClick={() => setFloorSheetOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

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
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] transition hover:opacity-95 active:scale-[0.98] disabled:opacity-60"
            >
              {floorSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Floor
            </button>
          </form>
        </div>
      )}

      {/* Add / Edit Room Bottom Sheet */}
      {roomSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="room-sheet-title"
        >
          <form
            onSubmit={handleSaveRoom}
            className="w-full max-w-md space-y-4 rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5"
          >
            <div className="flex items-center justify-between">
              <h2 id="room-sheet-title" className="text-base font-semibold">
                {editingRoom ? `Edit Room ${editingRoom.roomNumber}` : "Add Room"}
              </h2>
              <button
                type="button"
                onClick={() => setRoomSheetOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!editingRoom && (
              <div className="grid grid-cols-2 gap-3">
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
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[var(--fg-muted)]">
                    Room Number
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
            )}

            {/* Segmented AC / Non-AC Control */}
            <div className="space-y-1">
              <span className="text-xs font-medium text-[var(--fg-muted)]">Room Type</span>
              <div className="grid grid-cols-2 rounded-xl bg-[var(--surface-muted)] p-1">
                {(["AC", "NON_AC"] as const).map((t) => {
                  const active = roomType === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setRoomType(t)}
                      aria-pressed={active}
                      className={`min-h-10 rounded-lg text-sm font-semibold transition ${
                        active
                          ? "bg-[var(--surface)] text-[var(--fg)] shadow-xs"
                          : "text-[var(--fg-muted)]"
                      }`}
                    >
                      {t === "AC" ? "AC" : "Non-AC"}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bed Count Stepper */}
            <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
              <div>
                <p className="text-sm font-medium">Beds in Room</p>
                <p className="text-xs text-[var(--fg-muted)]">
                  Default rent:{" "}
                  <span className="tabular-nums">
                    {formatInr(
                      roomType === "AC"
                        ? (data?.defaults.acPricePerBed ?? 8500)
                        : (data?.defaults.nonAcPricePerBed ?? 6500),
                    )}
                    /mo
                  </span>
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
                Custom Rent Override (₹/mo, optional)
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={priceOverride}
                onChange={(e) => setPriceOverride(e.target.value)}
                placeholder="Leave blank to use Settings default"
                className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm tabular-nums outline-none focus-visible:border-[var(--accent)]"
              />
            </label>

            <button
              type="submit"
              disabled={roomSaving}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] transition hover:opacity-95 active:scale-[0.98] disabled:opacity-60"
            >
              {roomSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingRoom ? "Save Changes" : "Create Room"}
            </button>
          </form>
        </div>
      )}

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
