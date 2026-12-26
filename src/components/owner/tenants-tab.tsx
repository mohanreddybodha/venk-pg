"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import imageCompression from "browser-image-compression";
import {
  BedDouble,
  Check,
  DoorOpen,
  Loader2,
  Pencil,
  QrCode,
  Save,
  Search,
  SlidersHorizontal,
  Snowflake,
  Trash2,
  Users,
  Wind,
} from "lucide-react";

/** Open-source Heroicons-style solid filled Phone & Mail SVGs */
function SolidPhoneIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M1.5 4.5a3 3 0 0 1 3-3h1.372c.86 0 1.61.586 1.819 1.42l1.105 4.423a1.875 1.875 0 0 1-.694 1.955l-1.293.97c-.135.101-.164.249-.126.352a11.285 11.285 0 0 0 6.697 6.697c.103.038.25.009.352-.126l.97-1.293a1.875 1.875 0 0 1 1.955-.694l4.423 1.105c.834.209 1.42.959 1.42 1.82V19.5a3 3 0 0 1-3 3h-2.25C8.552 22.5 1.5 15.448 1.5 6.75V4.5Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function SolidMailIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M1.5 8.67v8.58a3 3 0 0 0 3 3h15a3 3 0 0 0 3-3V8.67l-8.928 5.493a3 3 0 0 1-3.144 0L1.5 8.67Z" />
      <path d="M22.5 6.908V6.75a3 3 0 0 0-3-3h-15a3 3 0 0 0-3 3v.158l9.714 5.978a1.5 1.5 0 0 0 1.572 0L22.5 6.908Z" />
    </svg>
  );
}
import { toast } from "sonner";
import { apiJson } from "@/lib/api-client";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { ThemedSelect } from "@/components/ui/themed-select";
import { SlidingCapsule } from "@/components/ui/sliding-capsule";

type StayStatus = "REQUESTED" | "ACTIVE" | "CHECKED_OUT";
type PaymentStatus = "PAID" | "PENDING" | "OVERDUE" | "PARTIAL";

interface TenantListItem {
  id: string;
  status: StayStatus;
  fullName: string;
  mobileNumber: string;
  joiningDate: string;
  paymentStatus: PaymentStatus;
  monthlyRentSnapshot: number | null;
  roomId: string;
  roomNumber: string;
  roomType: "AC" | "NON_AC";
  floorLabel: string;
  bedLabel: string | null;
  avatarUrl: string | null;
  checkedOutAt: string | null;
  createdAt: string;
}

interface TenantDetail {
  id: string;
  status: StayStatus;
  fullName: string;
  fatherName: string;
  mobileNumber: string;
  email: string;
  emergencyContact: string;
  joiningDate: string;
  dob: string;
  workingLocation: string;
  homeAddress: string;
  idProofType: "AADHAAR" | "PAN" | "DRIVING_LICENSE";
  requestedRoomId: string;
  assignedBedId: string | null;
  bedLabel: string | null;
  roomNumber: string;
  roomType: "AC" | "NON_AC";
  floorLabel: string;
  monthlyRentSnapshot: number | null;
  paymentStatus: PaymentStatus;
  currentCycleStart: string | null;
  termsAcceptedAt: string;
  termsVersion: number;
  acceptedAt: string | null;
  checkedOutAt: string | null;
  documents: Array<{
    docKind: "PHOTO" | "ID_FRONT" | "ID_BACK" | "SIGNATURE";
    mimeType: string;
    sizeBytes: number;
    url: string | null;
  }>;
}

interface PropertyBedOption {
  floorLabel: string;
  roomId: string;
  roomNumber: string;
  roomType: "AC" | "NON_AC";
  effectivePrice: number;
  bedId: string;
  bedLabel: string;
}

const PAYMENT_LABELS: Record<PaymentStatus, string> = {
  PAID: "Paid",
  PENDING: "Pending",
  OVERDUE: "Overdue",
  PARTIAL: "Partial",
};

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

function formatTimeAgo(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "1 day ago";
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  return months === 1 ? "1 mo ago" : `${months} mos ago`;
}

function formatShortDate(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function TenantsTab({
  onCountsChange,
  onOpenQr,
}: {
  onCountsChange: (counts: { requested: number; active: number; checkedOut: number }) => void;
  onOpenQr: () => void;
}) {
  // Store callback in a ref so parent re-renders never trigger infinite fetch loops
  const onCountsChangeRef = useRef(onCountsChange);
  onCountsChangeRef.current = onCountsChange;

  const [status, setStatus] = useState<StayStatus>("REQUESTED");
  const [counts, setCounts] = useState({ requested: 0, active: 0, checkedOut: 0 });
  const [search, setSearch] = useState("");

  // Applied filters
  const [paymentFilter, setPaymentFilter] = useState("ALL");
  const [roomTypeFilter, setRoomTypeFilter] = useState("ALL");
  const [floorFilter, setFloorFilter] = useState("ALL");
  const [floorOptions, setFloorOptions] = useState<Array<{ id: string; label: string }>>([]);

  // Filter BottomSheet draft state
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftPayment, setDraftPayment] = useState("ALL");
  const [draftRoomType, setDraftRoomType] = useState("ALL");
  const [draftFloor, setDraftFloor] = useState("ALL");

  // Per-status cache so switching Requests <-> Active <-> Out NEVER shows stale/wrong tab data
  const [cacheByStatus, setCacheByStatus] = useState<Record<StayStatus, TenantListItem[]>>({
    REQUESTED: [],
    ACTIVE: [],
    CHECKED_OUT: [],
  });
  const [loadedByStatus, setLoadedByStatus] = useState<Record<StayStatus, boolean>>({
    REQUESTED: false,
    ACTIVE: false,
    CHECKED_OUT: false,
  });
  const [loading, setLoading] = useState(true);
  const requestSeqRef = useRef(0);
  const tenants = cacheByStatus[status];
  const currentTabLoaded = loadedByStatus[status];

  const updateCurrentList = useCallback(
    (updater: (prev: TenantListItem[]) => TenantListItem[], targetStatus: StayStatus = status) => {
      setCacheByStatus((prev) => {
        const nextList = updater(prev[targetStatus]);
        return { ...prev, [targetStatus]: nextList };
      });
    },
    [status],
  );

  // Instant avatar preview from list item while full profile loads
  const [profileHeaderFallback, setProfileHeaderFallback] = useState<{
    fullName: string;
    floorLabel: string;
    roomNumber: string;
    bedLabel: string | null;
    status: StayStatus;
    avatarUrl: string | null;
  } | null>(null);

  // Profile sheet state
  const [selectedProfile, setSelectedProfile] = useState<TenantDetail | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [replacingDocKind, setReplacingDocKind] = useState<
    "PHOTO" | "ID_FRONT" | "ID_BACK" | "SIGNATURE" | null
  >(null);

  const handleReplaceDocument = async (
    docKind: "PHOTO" | "ID_FRONT" | "ID_BACK" | "SIGNATURE",
    rawFile: File,
  ) => {
    if (!selectedProfile) return;
    if (!["image/jpeg", "image/png"].includes(rawFile.type)) {
      toast.error("Only JPG and PNG images are allowed.");
      return;
    }
    if (rawFile.size > 15 * 1024 * 1024) {
      toast.error("Image is too large (max 15 MB).");
      return;
    }

    setReplacingDocKind(docKind);
    try {
      const keepPng = docKind === "SIGNATURE" && rawFile.type === "image/png";
      const fileToUpload = keepPng
        ? rawFile
        : await imageCompression(rawFile, {
            maxSizeMB: 0.9,
            maxWidthOrHeight: 1600,
            useWebWorker: true,
            fileType: "image/jpeg",
            initialQuality: 0.82,
          });
      const mimeType: "image/jpeg" | "image/png" =
        fileToUpload.type === "image/png" ? "image/png" : "image/jpeg";

      const { storageKey, uploadUrl } = await apiJson<{
        storageKey: string;
        uploadUrl: string;
      }>(`/api/owner/tenants/${selectedProfile.id}/documents/presign`, {
        method: "POST",
        body: JSON.stringify({
          docKind,
          mimeType,
          sizeBytes: fileToUpload.size,
        }),
      });

      const putRes = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "content-type": mimeType },
        body: fileToUpload,
      });
      if (!putRes.ok) {
        throw new Error("Image upload failed. Please try again.");
      }

      const { document } = await apiJson<{
        document: {
          docKind: "PHOTO" | "ID_FRONT" | "ID_BACK" | "SIGNATURE";
          mimeType: string;
          sizeBytes: number;
          url: string;
        };
      }>(`/api/owner/tenants/${selectedProfile.id}/documents`, {
        method: "PATCH",
        body: JSON.stringify({
          docKind,
          storageKey,
          mimeType,
          sizeBytes: fileToUpload.size,
        }),
      });

      const localPreview = URL.createObjectURL(fileToUpload);
      setSelectedProfile((prev) => {
        if (!prev) return prev;
        const exists = prev.documents.some((d) => d.docKind === docKind);
        const nextDocs = exists
          ? prev.documents.map((d) =>
              d.docKind === docKind ? { ...document, url: localPreview } : d,
            )
          : [...prev.documents, { ...document, url: localPreview }];
        return { ...prev, documents: nextDocs };
      });

      if (docKind === "PHOTO") {
        setProfileHeaderFallback((prev) =>
          prev ? { ...prev, avatarUrl: localPreview } : prev,
        );
        updateCurrentList(
          (prev) =>
            prev.map((item) =>
              item.id === selectedProfile.id
                ? { ...item, avatarUrl: localPreview }
                : item,
            ),
          selectedProfile.status,
        );
      }

      toast.success("Image updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update image.");
    } finally {
      setReplacingDocKind(null);
    }
  };

  // Accept & Assign Bed sheet
  const [acceptTarget, setAcceptTarget] = useState<{
    id: string;
    fullName: string;
    requestedRoomId: string;
  } | null>(null);
  const [vacantBeds, setVacantBeds] = useState<PropertyBedOption[]>([]);
  const [chosenBedId, setChosenBedId] = useState("");
  const [acceptLoading, setAcceptLoading] = useState(false);

  // Confirm Reject / Checkout
  const [rejectTarget, setRejectTarget] = useState<{ id: string; fullName: string } | null>(null);
  const [checkoutTarget, setCheckoutTarget] = useState<{
    id: string;
    fullName: string;
    roomNumber: string;
    bedLabel: string | null;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Edit Active Tenant sheet
  const [editSheetOpen, setEditSheetOpen] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    fullName: "",
    fatherName: "",
    mobileNumber: "",
    emergencyContact: "",
    email: "",
    dob: "",
    joiningDate: "",
    workingLocation: "",
    homeAddress: "",
  });

  const openEditTenant = (t: TenantDetail) => {
    setEditForm({
      fullName: t.fullName,
      fatherName: t.fatherName,
      mobileNumber: t.mobileNumber,
      emergencyContact: t.emergencyContact,
      email: t.email,
      dob: t.dob,
      joiningDate: t.joiningDate,
      workingLocation: t.workingLocation,
      homeAddress: t.homeAddress,
    });
    setEditSheetOpen(true);
  };

  const handleSaveEditTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProfile) return;
    if (editForm.mobileNumber.trim() === editForm.emergencyContact.trim()) {
      toast.error("Emergency contact must be different from mobile number.");
      return;
    }
    setEditSaving(true);
    try {
      await apiJson(`/api/owner/tenants/${selectedProfile.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          fullName: editForm.fullName.trim(),
          fatherName: editForm.fatherName.trim(),
          mobileNumber: editForm.mobileNumber.trim(),
          emergencyContact: editForm.emergencyContact.trim(),
          email: editForm.email.trim().toLowerCase(),
          dob: editForm.dob,
          joiningDate: editForm.joiningDate,
          workingLocation: editForm.workingLocation.trim(),
          homeAddress: editForm.homeAddress.trim(),
        }),
      });
      // Update profile & list immediately
      setSelectedProfile((prev) => (prev ? { ...prev, ...editForm } : prev));
      updateCurrentList((prev) =>
        prev.map((item) =>
          item.id === selectedProfile.id
            ? {
                ...item,
                fullName: editForm.fullName.trim(),
                mobileNumber: editForm.mobileNumber.trim(),
                joiningDate: editForm.joiningDate,
              }
            : item,
        ),
      );
      setEditSheetOpen(false);
      toast.success("Tenant details updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update tenant details.");
    } finally {
      setEditSaving(false);
    }
  };

  const hasActiveFilter =
    (status === "ACTIVE" && paymentFilter !== "ALL") ||
    roomTypeFilter !== "ALL" ||
    floorFilter !== "ALL";

  const fetchStatus = useCallback(
    async (
      targetStatus: StayStatus,
      opts?: { silent?: boolean; forceSeq?: number },
    ) => {
      const seq = opts?.forceSeq ?? ++requestSeqRef.current;
      if (!opts?.silent) setLoading(true);
      try {
        const qs = new URLSearchParams({ status: targetStatus });
        if (search.trim()) qs.set("q", search.trim());
        if (targetStatus === "ACTIVE" && paymentFilter !== "ALL")
          qs.set("payment", paymentFilter);
        if (roomTypeFilter !== "ALL") qs.set("roomType", roomTypeFilter);
        if (floorFilter !== "ALL") qs.set("floorId", floorFilter);

        const res = await apiJson<{
          counts: { requested: number; active: number; checkedOut: number };
          floors: Array<{ id: string; label: string }>;
          tenants: TenantListItem[];
        }>(`/api/owner/tenants?${qs.toString()}`);

        // Ignore stale out-of-order responses
        if (!opts?.silent && seq !== requestSeqRef.current) return;

        setCacheByStatus((prev) => ({ ...prev, [targetStatus]: res.tenants }));
        setLoadedByStatus((prev) => ({ ...prev, [targetStatus]: true }));
        setCounts(res.counts);
        setFloorOptions(res.floors ?? []);
        onCountsChangeRef.current(res.counts);
      } catch (err) {
        if (!opts?.silent && seq === requestSeqRef.current) {
          toast.error(err instanceof Error ? err.message : "Could not load tenants.");
        }
      } finally {
        if (!opts?.silent && seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [search, paymentFilter, roomTypeFilter, floorFilter],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchStatus(status);
    }, search ? 180 : 0);
    return () => clearTimeout(timer);
  }, [status, search, fetchStatus]);

  // Silently preload the other 2 tabs once so switching tabs is 0ms instant
  useEffect(() => {
    if (!loadedByStatus.REQUESTED) return;
    if (!search && paymentFilter === "ALL" && roomTypeFilter === "ALL" && floorFilter === "ALL") {
      (["ACTIVE", "CHECKED_OUT"] as StayStatus[]).forEach((st) => {
        if (!loadedByStatus[st]) {
          void fetchStatus(st, { silent: true });
        }
      });
    }
  }, [loadedByStatus, search, paymentFilter, roomTypeFilter, floorFilter, fetchStatus]);

  // Keep Neon compute scale-to-zero friendly: NO background polling interval.
  // Owner gets fresh data on page load or manual refresh.

  const openFilterSheet = () => {
    setDraftPayment(paymentFilter);
    setDraftRoomType(roomTypeFilter);
    setDraftFloor(floorFilter);
    setFilterOpen(true);
  };

  const applyFilters = () => {
    setPaymentFilter(draftPayment);
    setRoomTypeFilter(draftRoomType);
    setFloorFilter(draftFloor);
    setFilterOpen(false);
  };

  const clearFilters = () => {
    setDraftPayment("ALL");
    setDraftRoomType("ALL");
    setDraftFloor("ALL");
    setPaymentFilter("ALL");
    setRoomTypeFilter("ALL");
    setFloorFilter("ALL");
    setFilterOpen(false);
  };

  const openProfile = async (item: TenantListItem) => {
    setProfileHeaderFallback({
      fullName: item.fullName,
      floorLabel: item.floorLabel,
      roomNumber: item.roomNumber,
      bedLabel: item.bedLabel,
      status: item.status,
      avatarUrl: item.avatarUrl,
    });
    setProfileLoading(true);
    try {
      const res = await apiJson<{ tenant: TenantDetail }>(`/api/owner/tenants/${item.id}`);
      setSelectedProfile(res.tenant);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load tenant profile.");
      setProfileHeaderFallback(null);
    } finally {
      setProfileLoading(false);
    }
  };

  const openAcceptModal = async (target: {
    id: string;
    fullName: string;
    requestedRoomId: string;
  }) => {
    setAcceptTarget(target);
    setChosenBedId("");
    try {
      const prop = await apiJson<{
        floors: Array<{
          label: string;
          rooms: Array<{
            id: string;
            roomNumber: string;
            roomType: "AC" | "NON_AC";
            effectivePrice: number;
            beds: Array<{ id: string; bedLabel: string; isOccupied: boolean }>;
          }>;
        }>;
      }>("/api/owner/property");

      const options: PropertyBedOption[] = [];
      for (const f of prop.floors) {
        for (const r of f.rooms) {
          for (const b of r.beds) {
            if (!b.isOccupied) {
              options.push({
                floorLabel: f.label,
                roomId: r.id,
                roomNumber: r.roomNumber,
                roomType: r.roomType,
                effectivePrice: r.effectivePrice,
                bedId: b.id,
                bedLabel: b.bedLabel,
              });
            }
          }
        }
      }
      const requestedRoomBeds = options.filter((o) => o.roomId === target.requestedRoomId);
      const listToShow = requestedRoomBeds.length > 0 ? requestedRoomBeds : options;
      setVacantBeds(listToShow);
      setChosenBedId(listToShow[0]?.bedId ?? "");
    } catch {
      toast.error("Could not load vacant beds.");
      setAcceptTarget(null);
    }
  };

  const handleConfirmAccept = async () => {
    if (!acceptTarget || !chosenBedId) {
      toast.error("Please choose a vacant bed.");
      return;
    }
    // Optimistic instant update on UI
    const prevCache = cacheByStatus;
    const prevCounts = counts;
    const savedTarget = acceptTarget;
    updateCurrentList((prev) => prev.filter((t) => t.id !== savedTarget.id), "REQUESTED");
    setLoadedByStatus((prev) => ({ ...prev, ACTIVE: false }));
    setCounts((prev) => {
      const next = {
        requested: Math.max(0, prev.requested - 1),
        active: prev.active + 1,
        checkedOut: prev.checkedOut,
      };
      onCountsChangeRef.current(next);
      return next;
    });
    setAcceptTarget(null);
    setSelectedProfile(null);
    setProfileHeaderFallback(null);
    setAcceptLoading(true);
    try {
      await apiJson(`/api/owner/tenants/${savedTarget.id}/accept`, {
        method: "POST",
        body: JSON.stringify({ bedId: chosenBedId }),
      });
      toast.success(`${savedTarget.fullName} is now Active.`);
      void fetchStatus("ACTIVE", { silent: true });
    } catch (err) {
      setCacheByStatus(prevCache);
      setCounts(prevCounts);
      onCountsChangeRef.current(prevCounts);
      toast.error(err instanceof Error ? err.message : "Could not accept tenant.");
    } finally {
      setAcceptLoading(false);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    // Optimistic instant removal
    const prevCache = cacheByStatus;
    const prevCounts = counts;
    const saved = rejectTarget;
    updateCurrentList((prev) => prev.filter((t) => t.id !== saved.id), "REQUESTED");
    setCounts((prev) => {
      const next = { ...prev, requested: Math.max(0, prev.requested - 1) };
      onCountsChangeRef.current(next);
      return next;
    });
    setRejectTarget(null);
    setSelectedProfile(null);
    setProfileHeaderFallback(null);
    setActionBusy(true);
    try {
      await apiJson(`/api/owner/tenants/${saved.id}`, { method: "DELETE" });
      toast.success(`Removed request for ${saved.fullName}.`);
    } catch (err) {
      setCacheByStatus(prevCache);
      setCounts(prevCounts);
      onCountsChangeRef.current(prevCounts);
      toast.error(err instanceof Error ? err.message : "Could not reject request.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleUpdatePayment = async (stayId: string, nextStatus: PaymentStatus) => {
    // Optimistic instant update (rolls back only on error)
    const prevCache = cacheByStatus;
    const prevProfile = selectedProfile;
    updateCurrentList(
      (prev) => prev.map((t) => (t.id === stayId ? { ...t, paymentStatus: nextStatus } : t)),
      "ACTIVE",
    );
    setSelectedProfile((prev) =>
      prev && prev.id === stayId ? { ...prev, paymentStatus: nextStatus } : prev,
    );
    try {
      await apiJson(`/api/owner/tenants/${stayId}/payment`, {
        method: "PATCH",
        body: JSON.stringify({ paymentStatus: nextStatus }),
      });
      toast.success(`Payment status set to ${PAYMENT_LABELS[nextStatus]}.`);
    } catch (err) {
      setCacheByStatus(prevCache);
      setSelectedProfile(prevProfile);
      toast.error(err instanceof Error ? err.message : "Could not update payment status.");
    }
  };

  const handleConfirmCheckout = async () => {
    if (!checkoutTarget) return;
    // Optimistic instant checkout
    const prevCache = cacheByStatus;
    const prevCounts = counts;
    const saved = checkoutTarget;
    updateCurrentList((prev) => prev.filter((t) => t.id !== saved.id), "ACTIVE");
    setLoadedByStatus((prev) => ({ ...prev, CHECKED_OUT: false }));
    setCounts((prev) => {
      const next = {
        requested: prev.requested,
        active: Math.max(0, prev.active - 1),
        checkedOut: prev.checkedOut + 1,
      };
      onCountsChangeRef.current(next);
      return next;
    });
    setCheckoutTarget(null);
    setSelectedProfile(null);
    setProfileHeaderFallback(null);
    setActionBusy(true);
    try {
      await apiJson(`/api/owner/tenants/${saved.id}/checkout`, {
        method: "POST",
      });
      toast.success(`${saved.fullName} checked out. Bed is now vacant.`);
      void fetchStatus("CHECKED_OUT", { silent: true });
    } catch (err) {
      setCacheByStatus(prevCache);
      setCounts(prevCounts);
      onCountsChangeRef.current(prevCounts);
      toast.error(err instanceof Error ? err.message : "Could not check out tenant.");
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-3.5 pb-6">
      {/* Smooth Sliding Capsule-in-Capsule Tab Bar */}
      <SlidingCapsule<StayStatus>
        ariaLabel="Tenant status"
        value={status}
        onChange={(next) => {
          setStatus(next);
          setPaymentFilter("ALL");
        }}
        options={[
          { id: "REQUESTED", label: "Requests", badge: counts.requested },
          { id: "ACTIVE", label: "Active", badge: counts.active },
          { id: "CHECKED_OUT", label: "Out", badge: counts.checkedOut },
        ]}
      />

      {/* Full-width Search Bar with Filter Icon inside right edge */}
      <div className="relative w-full">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, room, or mobile..."
          className="min-h-12 w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] pl-10 pr-12 text-sm outline-none focus-visible:border-[var(--accent)]"
        />
        <button
          type="button"
          onClick={openFilterSheet}
          aria-label="Filter tenants"
          className={`absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full transition active:scale-95 ${
            hasActiveFilter
              ? "bg-emerald-500/20 text-emerald-700 ring-1 ring-emerald-500/40 dark:text-emerald-300"
              : "text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
        </button>
      </div>

      {/* Tenant List — never flashes wrong tab's data */}
      {loading && !currentTabLoaded ? (
        <div className="space-y-3 pt-1" aria-label="Loading tenants">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
            >
              <div className="skeleton-shimmer h-11 w-11 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2">
                <div className="skeleton-shimmer h-3.5 w-2/5 rounded-md" />
                <div className="skeleton-shimmer h-3 w-3/4 rounded-md" />
              </div>
              <div className="skeleton-shimmer h-6 w-14 shrink-0 rounded-full" />
            </div>
          ))}
        </div>
      ) : tenants.length === 0 ? (
        <div className="flex min-h-[52dvh] items-center justify-center px-6">
          <div className="w-full max-w-sm py-8 text-center">
            <Users className="mx-auto h-9 w-9 text-[var(--fg-muted)]" />
            <p className="mt-3 text-base font-semibold">
              {status === "REQUESTED"
                ? "No pending requests"
                : status === "ACTIVE"
                  ? "No active tenants found"
                  : "No checked-out tenants"}
            </p>
            <p className="mt-1 text-xs text-[var(--fg-muted)]">
              {search || hasActiveFilter
                ? "Try clearing your search or filters."
                : status === "REQUESTED"
                  ? "Share your invite link or QR code to start receiving applications."
                  : status === "ACTIVE"
                    ? "Approve a pending request to add an active tenant."
                    : "Checked-out tenant records appear here for reference."}
            </p>
            {!search && !hasActiveFilter && status === "REQUESTED" && (
              <button
                type="button"
                onClick={onOpenQr}
                className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-fg)] active:scale-[0.98]"
              >
                <QrCode className="h-4 w-4" />
                Share Invite Link &amp; QR
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {tenants.map((t) => (
            <article
              key={t.id}
              className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] transition"
            >
              {/* Primary row: Avatar | Name + Room/Floor/AC icons | Call icon + Time/Date */}
              <div className="flex items-center gap-3 px-4 pt-4 pb-3.5">
                <button
                  type="button"
                  onClick={() => void openProfile(t)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  {t.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={t.avatarUrl}
                      alt={t.fullName}
                      className="h-12 w-12 shrink-0 rounded-full border border-[var(--border)] object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/15 text-sm font-bold text-[var(--accent)]">
                      {initialsOf(t.fullName)}
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="truncate text-[15px] font-semibold tracking-tight text-[var(--fg)]">
                      {t.fullName}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--fg-muted)]">
                        <span>{t.floorLabel}</span>
                        <DoorOpen className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                        <span className="tabular-nums">{t.roomNumber}</span>
                        {t.status === "ACTIVE" && t.bedLabel && (
                          <>
                            <BedDouble className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                            <span className="tabular-nums">{t.bedLabel}</span>
                          </>
                        )}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border bg-transparent px-1.5 py-0.5 text-[11px] font-semibold ${
                          t.roomType === "AC"
                            ? "border-sky-500/45 text-sky-500 dark:text-sky-400"
                            : "border-[var(--border)] text-[var(--fg-muted)]"
                        }`}
                      >
                        {t.roomType === "AC" ? (
                          <Snowflake className="h-3 w-3" />
                        ) : (
                          <Wind className="h-3 w-3" />
                        )}
                        {t.roomType === "AC" ? "AC" : "Non-AC"}
                      </span>
                    </div>
                  </div>
                </button>

                {/* Right end: Direct Call Icon (transparent bordered capsule) + Elapsed Time / Joined Date */}
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <a
                    href={`tel:${t.mobileNumber}`}
                    aria-label={`Call ${t.fullName}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-emerald-500/45 bg-transparent text-emerald-500 transition active:scale-95"
                  >
                    <SolidPhoneIcon className="h-4 w-4" />
                  </a>
                  {t.status !== "CHECKED_OUT" && (
                    <span className="text-[11px] font-medium tabular-nums text-[var(--fg-muted)]">
                      {t.status === "REQUESTED"
                        ? formatTimeAgo(t.createdAt)
                        : formatShortDate(t.joiningDate)}
                    </span>
                  )}
                </div>
              </div>

              {/* Status-specific action footer */}
              {t.status === "REQUESTED" && (
                <div className="flex items-center gap-2 border-t border-[var(--border)] bg-[var(--bg)]/40 px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => setRejectTarget({ id: t.id, fullName: t.fullName })}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full border border-red-500/35 bg-transparent px-4 text-xs font-semibold text-red-500 transition active:scale-95"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void openAcceptModal({
                        id: t.id,
                        fullName: t.fullName,
                        requestedRoomId: t.roomId,
                      })
                    }
                    className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-fg)] transition hover:opacity-95 active:scale-[0.98]"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Accept &amp; Assign Bed
                  </button>
                </div>
              )}

              {t.status === "ACTIVE" && (
                <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--bg)]/40 px-4 py-2.5">
                  <div className="w-36">
                    <ThemedSelect
                      label=""
                      sheetTitle={`Payment — ${t.fullName}`}
                      value={t.paymentStatus}
                      options={[
                        { value: "PAID", label: "Paid" },
                        { value: "PENDING", label: "Pending" },
                        { value: "OVERDUE", label: "Overdue" },
                        { value: "PARTIAL", label: "Partial" },
                      ]}
                      onChange={(next) => void handleUpdatePayment(t.id, next as PaymentStatus)}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setCheckoutTarget({
                        id: t.id,
                        fullName: t.fullName,
                        roomNumber: t.roomNumber,
                        bedLabel: t.bedLabel,
                      })
                    }
                    className="min-h-10 rounded-full border border-red-500/35 bg-transparent px-4 text-xs font-semibold text-red-500 transition active:scale-95"
                  >
                    Check Out
                  </button>
                </div>
              )}

              {t.status === "CHECKED_OUT" && (
                <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--bg)]/40 px-4 py-2.5 text-xs tabular-nums text-[var(--fg-muted)]">
                  <span>Joined {formatShortDate(t.joiningDate)}</span>
                  <span>
                    {t.checkedOutAt
                      ? `Out ${formatShortDate(t.checkedOutAt)}`
                      : "Checked Out"}
                  </span>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Filter Bottom Sheet */}
      <BottomSheet
        open={filterOpen}
        title="Filter Tenants"
        description="Filters apply only to the current tab."
        onClose={() => setFilterOpen(false)}
      >
        <div className="space-y-4 text-xs">
          {status === "ACTIVE" && (
            <ChipRow
              label="Payment Status"
              value={draftPayment}
              onChange={setDraftPayment}
              options={[
                { id: "ALL", label: "All" },
                { id: "PAID", label: "Paid" },
                { id: "PENDING", label: "Pending" },
                { id: "OVERDUE", label: "Overdue" },
                { id: "PARTIAL", label: "Partial" },
              ]}
            />
          )}
          <ChipRow
            label="Room Type"
            value={draftRoomType}
            onChange={setDraftRoomType}
            options={[
              { id: "ALL", label: "All" },
              { id: "AC", label: "AC", icon: <Snowflake className="h-3.5 w-3.5" /> },
              { id: "NON_AC", label: "Non-AC", icon: <Wind className="h-3.5 w-3.5" /> },
            ]}
          />
          <ChipRow
            label="Floor"
            value={draftFloor}
            onChange={setDraftFloor}
            options={[
              { id: "ALL", label: "All Floors" },
              ...floorOptions.map((f) => ({ id: f.id, label: f.label })),
            ]}
          />

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={clearFilters}
              className="min-h-11 rounded-full border border-[var(--border)] px-5 text-sm font-medium transition hover:bg-[var(--surface-muted)] active:scale-95"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={applyFilters}
              className="min-h-11 flex-1 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)] active:scale-[0.98]"
            >
              Apply Filters
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Tenant Profile Bottom Sheet — Avatar positioned directly BEFORE name & room */}
      <BottomSheet
        open={Boolean(selectedProfile || profileLoading)}
        title={selectedProfile?.fullName ?? profileHeaderFallback?.fullName ?? "Tenant Profile"}
        description={(() => {
          const info = selectedProfile ?? profileHeaderFallback;
          if (!info) return undefined;
          return (
            <span className="inline-flex flex-wrap items-center gap-2 text-xs text-[var(--fg-muted)]">
              <span>{info.floorLabel}</span>
              <span className="inline-flex items-center gap-1 font-medium text-[var(--fg)] tabular-nums">
                <DoorOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
                Room {info.roomNumber}
              </span>
              {info.status === "ACTIVE" && info.bedLabel && (
                <span className="inline-flex items-center gap-1 font-medium text-[var(--fg)] tabular-nums">
                  <BedDouble className="h-3.5 w-3.5 text-[var(--accent)]" />
                  {info.bedLabel}
                </span>
              )}
            </span>
          );
        })()}
        headerPrefix={(() => {
          const photo =
            selectedProfile?.documents.find((d) => d.docKind === "PHOTO")?.url ??
            profileHeaderFallback?.avatarUrl ??
            null;
          const displayName =
            selectedProfile?.fullName ?? profileHeaderFallback?.fullName ?? "";
          return photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photo}
              alt={displayName}
              className="h-12 w-12 shrink-0 rounded-full border border-[var(--border)] object-cover"
            />
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/15 text-sm font-bold text-[var(--accent)]">
              {initialsOf(displayName || "T")}
            </div>
          );
        })()}
        onClose={() => {
          setSelectedProfile(null);
          setProfileHeaderFallback(null);
        }}
      >
        {profileLoading && !selectedProfile ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
          </div>
        ) : (
          selectedProfile && (
            <div className="space-y-4">
              <div className="flex gap-2">
                <a
                  href={`tel:${selectedProfile.mobileNumber}`}
                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--border)] text-xs font-medium"
                >
                  <SolidPhoneIcon className="h-4 w-4 text-emerald-500" />
                  Call
                </a>
                <a
                  href={`mailto:${selectedProfile.email}`}
                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--border)] text-xs font-medium"
                >
                  <SolidMailIcon className="h-4 w-4 text-[var(--accent)]" />
                  Email
                </a>
              </div>

              <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs">
                <DetailRow label="Father's Name" value={selectedProfile.fatherName} />
                <DetailRow label="Mobile" value={selectedProfile.mobileNumber} mono />
                <DetailRow
                  label="Emergency Contact"
                  value={selectedProfile.emergencyContact}
                  mono
                />
                <DetailRow label="Date of Birth" value={selectedProfile.dob} mono />
                <DetailRow label="Joining Date" value={selectedProfile.joiningDate} mono />
                {selectedProfile.monthlyRentSnapshot !== null && (
                  <DetailRow
                    label="Monthly Rent"
                    value={`${formatInr(selectedProfile.monthlyRentSnapshot)}/mo`}
                    mono
                  />
                )}
                <DetailRow label="Working Location" value={selectedProfile.workingLocation} />
                <DetailRow label="Home Address" value={selectedProfile.homeAddress} />
                <DetailRow
                  label="ID Proof"
                  value={selectedProfile.idProofType.replace("_", " ")}
                />
                <DetailRow
                  label="T&C Accepted"
                  value={new Date(selectedProfile.termsAcceptedAt).toLocaleDateString("en-IN")}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {selectedProfile.documents.map((doc) => {
                  const isReplacing = replacingDocKind === doc.docKind;
                  return (
                    <div
                      key={doc.docKind}
                      className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg)]"
                    >
                      <button
                        type="button"
                        onClick={() => doc.url && setLightboxUrl(doc.url)}
                        className="block w-full"
                        aria-label={`View ${doc.docKind.replace("_", " ")}`}
                      >
                        {doc.url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={doc.url}
                            alt={doc.docKind}
                            className="h-28 w-full bg-white object-contain"
                          />
                        ) : (
                          <div className="flex h-28 items-center justify-center text-xs text-[var(--fg-muted)]">
                            Unavailable
                          </div>
                        )}
                      </button>

                      {/* Bottom row: Document label on left, pencil edit button on right */}
                      <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] px-2.5 py-1.5">
                        <span className="truncate text-xs font-medium text-[var(--fg-muted)]">
                          {doc.docKind.replace("_", " ")}
                        </span>
                        <label
                          className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] transition active:scale-90"
                          title={`Change ${doc.docKind.replace("_", " ")}`}
                          aria-label={`Change ${doc.docKind.replace("_", " ")}`}
                        >
                          {isReplacing ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                          ) : (
                            <Pencil className="h-3 w-3" />
                          )}
                          <input
                            type="file"
                            accept="image/jpeg,image/png"
                            disabled={isReplacing}
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) void handleReplaceDocument(doc.docKind, file);
                              e.target.value = "";
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>

              {selectedProfile.status === "REQUESTED" && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setRejectTarget({
                        id: selectedProfile.id,
                        fullName: selectedProfile.fullName,
                      })
                    }
                    className="min-h-11 rounded-full border border-red-500/35 bg-transparent px-5 text-xs font-semibold text-red-500"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void openAcceptModal({
                        id: selectedProfile.id,
                        fullName: selectedProfile.fullName,
                        requestedRoomId: selectedProfile.requestedRoomId,
                      })
                    }
                    className="min-h-11 flex-1 rounded-full bg-[var(--accent)] px-5 text-xs font-semibold text-[var(--accent-fg)]"
                  >
                    Accept &amp; Assign Bed
                  </button>
                </div>
              )}

                  {selectedProfile.status === "ACTIVE" && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => openEditTenant(selectedProfile)}
                        className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)] text-sm font-semibold transition hover:bg-[var(--surface-muted)]"
                      >
                        <Pencil className="h-4 w-4" />
                        Edit Details
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCheckoutTarget({
                            id: selectedProfile.id,
                            fullName: selectedProfile.fullName,
                            roomNumber: selectedProfile.roomNumber,
                            bedLabel: selectedProfile.bedLabel,
                          })
                        }
                        className="min-h-11 flex-1 rounded-full border border-red-500/35 bg-transparent text-sm font-semibold text-red-500"
                      >
                        Check Out
                      </button>
                    </div>
                  )}
            </div>
          )
        )}
      </BottomSheet>

      {/* Lightbox */}
      {lightboxUrl && (
        <div
          className="animate-backdrop-in fixed inset-0 z-[60] flex items-center justify-center bg-black/92 p-4"
          onClick={() => setLightboxUrl(null)}
          role="dialog"
          aria-modal="true"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxUrl}
            alt="Document preview"
            className="max-h-[85dvh] max-w-full rounded-xl object-contain"
          />
        </div>
      )}

      {/* Accept & Assign Bed — shows beds in the tenant's selected room with icons (no dots) */}
      <BottomSheet
        open={Boolean(acceptTarget)}
        title="Assign Bed"
        description={
          acceptTarget ? `Available beds in requested room for ${acceptTarget.fullName}.` : undefined
        }
        onClose={() => setAcceptTarget(null)}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          {vacantBeds.length === 0 ? (
            <p className="py-4 text-center text-sm text-amber-500">
              No vacant beds available right now. Check out a tenant or add a room first.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg)]">
              {vacantBeds.map((opt) => {
                const selected = opt.bedId === chosenBedId;
                return (
                  <button
                    key={opt.bedId}
                    type="button"
                    onClick={() => setChosenBedId(opt.bedId)}
                    className={`flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left transition ${
                      selected ? "bg-[var(--accent)]/12" : "hover:bg-[var(--surface-muted)]"
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 text-sm font-semibold tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <DoorOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
                          Room {opt.roomNumber}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <BedDouble className="h-3.5 w-3.5 text-[var(--accent)]" />
                          {opt.bedLabel}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--fg-muted)]">
                        <span>{opt.floorLabel}</span>
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            opt.roomType === "AC"
                              ? "text-sky-500 dark:text-sky-400"
                              : "text-[var(--fg-muted)]"
                          }`}
                        >
                          {opt.roomType === "AC" ? (
                            <Snowflake className="h-3 w-3" />
                          ) : (
                            <Wind className="h-3 w-3" />
                          )}
                          {opt.roomType === "AC" ? "AC" : "Non-AC"}
                        </span>
                        <span className="tabular-nums font-medium text-[var(--fg)]">
                          {formatInr(opt.effectivePrice)}/mo
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="rounded-full border border-emerald-500/45 px-2 py-0.5 text-[11px] font-semibold text-emerald-500">
                        Open
                      </span>
                      {selected && <Check className="h-4 w-4 text-[var(--accent)]" />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setAcceptTarget(null)}
              className="min-h-11 rounded-full border border-[var(--border)] px-5 text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmAccept}
              disabled={acceptLoading || vacantBeds.length === 0}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] disabled:opacity-50"
            >
              {acceptLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm Active
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Edit Active Tenant Bottom Sheet */}
      <BottomSheet
        open={editSheetOpen}
        title="Edit Tenant Details"
        description="Update contact, address, or stay information for this active tenant."
        onClose={() => setEditSheetOpen(false)}
      >
        <form onSubmit={handleSaveEditTenant} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fg-muted)]">Full Name</span>
            <input
              type="text"
              required
              value={editForm.fullName}
              onChange={(e) => setEditForm((f) => ({ ...f, fullName: e.target.value }))}
              className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:border-[var(--accent)]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fg-muted)]">Father&apos;s Name</span>
            <input
              type="text"
              required
              value={editForm.fatherName}
              onChange={(e) => setEditForm((f) => ({ ...f, fatherName: e.target.value }))}
              className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:border-[var(--accent)]"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fg-muted)]">Mobile</span>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                required
                value={editForm.mobileNumber}
                onChange={(e) =>
                  setEditForm((f) => ({
                    ...f,
                    mobileNumber: e.target.value.replace(/\D/g, "").slice(0, 10),
                  }))
                }
                className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm tabular-nums outline-none focus-visible:border-[var(--accent)]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fg-muted)]">Emergency</span>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                required
                value={editForm.emergencyContact}
                onChange={(e) =>
                  setEditForm((f) => ({
                    ...f,
                    emergencyContact: e.target.value.replace(/\D/g, "").slice(0, 10),
                  }))
                }
                className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm tabular-nums outline-none focus-visible:border-[var(--accent)]"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fg-muted)]">Email</span>
            <input
              type="email"
              required
              value={editForm.email}
              onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
              className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:border-[var(--accent)]"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fg-muted)]">Joining Date</span>
              <input
                type="date"
                required
                value={editForm.joiningDate}
                onChange={(e) => setEditForm((f) => ({ ...f, joiningDate: e.target.value }))}
                className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:border-[var(--accent)]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fg-muted)]">Date of Birth</span>
              <input
                type="date"
                required
                value={editForm.dob}
                onChange={(e) => setEditForm((f) => ({ ...f, dob: e.target.value }))}
                className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:border-[var(--accent)]"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fg-muted)]">Working Location</span>
            <input
              type="text"
              required
              value={editForm.workingLocation}
              onChange={(e) => setEditForm((f) => ({ ...f, workingLocation: e.target.value }))}
              className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:border-[var(--accent)]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fg-muted)]">Home Address</span>
            <textarea
              rows={3}
              required
              value={editForm.homeAddress}
              onChange={(e) => setEditForm((f) => ({ ...f, homeAddress: e.target.value }))}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus-visible:border-[var(--accent)]"
            />
          </label>
          <button
            type="submit"
            disabled={editSaving}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] disabled:opacity-60"
          >
            {editSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Changes
          </button>
        </form>
      </BottomSheet>

      <ConfirmModal
        open={Boolean(rejectTarget)}
        title={`Reject ${rejectTarget?.fullName}'s request?`}
        description="This permanently deletes the pending application and uploaded images. They can submit a fresh application later."
        confirmLabel="Reject & Delete"
        danger
        loading={actionBusy}
        onConfirm={handleConfirmReject}
        onClose={() => setRejectTarget(null)}
      />

      {/* Edit Active Tenant Bottom Sheet */}
      <BottomSheet
        open={editSheetOpen}
        title="Edit Tenant Details"
        description="Update contact, address, or stay information for this active tenant."
        onClose={() => setEditSheetOpen(false)}
      >
        <form onSubmit={handleSaveEditTenant} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fg-muted)]">Full Name</span>
            <input
              type="text"
              required
              value={editForm.fullName}
              onChange={(e) => setEditForm((f) => ({ ...f, fullName: e.target.value }))}
              className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:border-[var(--accent)]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fg-muted)]">Father&apos;s Name</span>
            <input
              type="text"
              required
              value={editForm.fatherName}
              onChange={(e) => setEditForm((f) => ({ ...f, fatherName: e.target.value }))}
              className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:border-[var(--accent)]"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fg-muted)]">Mobile</span>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                required
                value={editForm.mobileNumber}
                onChange={(e) =>
                  setEditForm((f) => ({
                    ...f,
                    mobileNumber: e.target.value.replace(/\D/g, "").slice(0, 10),
                  }))
                }
                className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm tabular-nums outline-none focus-visible:border-[var(--accent)]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fg-muted)]">Emergency</span>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                required
                value={editForm.emergencyContact}
                onChange={(e) =>
                  setEditForm((f) => ({
                    ...f,
                    emergencyContact: e.target.value.replace(/\D/g, "").slice(0, 10),
                  }))
                }
                className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm tabular-nums outline-none focus-visible:border-[var(--accent)]"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fg-muted)]">Email</span>
            <input
              type="email"
              required
              value={editForm.email}
              onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
              className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:border-[var(--accent)]"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fg-muted)]">Joining Date</span>
              <input
                type="date"
                required
                value={editForm.joiningDate}
                onChange={(e) => setEditForm((f) => ({ ...f, joiningDate: e.target.value }))}
                className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:border-[var(--accent)]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--fg-muted)]">Date of Birth</span>
              <input
                type="date"
                required
                value={editForm.dob}
                onChange={(e) => setEditForm((f) => ({ ...f, dob: e.target.value }))}
                className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:border-[var(--accent)]"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fg-muted)]">Working Location</span>
            <input
              type="text"
              required
              value={editForm.workingLocation}
              onChange={(e) => setEditForm((f) => ({ ...f, workingLocation: e.target.value }))}
              className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:border-[var(--accent)]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fg-muted)]">Home Address</span>
            <textarea
              rows={3}
              required
              value={editForm.homeAddress}
              onChange={(e) => setEditForm((f) => ({ ...f, homeAddress: e.target.value }))}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus-visible:border-[var(--accent)]"
            />
          </label>
          <button
            type="submit"
            disabled={editSaving}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] disabled:opacity-60"
          >
            {editSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Changes
          </button>
        </form>
      </BottomSheet>

      <ConfirmModal
        open={Boolean(checkoutTarget)}
        title={`Check out ${checkoutTarget?.fullName}?`}
        description={`Room ${checkoutTarget?.roomNumber}${
          checkoutTarget?.bedLabel ? ` (${checkoutTarget.bedLabel})` : ""
        } will immediately become vacant for new tenant applications.`}
        confirmLabel="Check Out"
        danger
        loading={actionBusy}
        onConfirm={handleConfirmCheckout}
        onClose={() => setCheckoutTarget(null)}
      />
    </div>
  );
}

function ChipRow({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  options: Array<{ id: string; label: string; icon?: React.ReactNode }>;
}) {
  return (
    <div className="space-y-1.5">
      <p className="font-medium text-[var(--fg-muted)]">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const active = value === o.id;
          return (
            <button
              key={o.id}
              type="button"
              onClick={() => onChange(o.id)}
              aria-pressed={active}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 font-medium transition ${
                active
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "bg-[var(--surface-muted)] text-[var(--fg-muted)]"
              }`}
            >
              {o.icon}
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function DetailRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-1.5 last:border-b-0 last:pb-0">
      <span className="shrink-0 text-[var(--fg-muted)]">{label}</span>
      <span className={`text-right font-medium break-words ${mono ? "tabular-nums" : ""}`}>
        {value}
      </span>
    </div>
  );
}
