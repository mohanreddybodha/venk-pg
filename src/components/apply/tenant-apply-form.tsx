"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import imageCompression from "browser-image-compression";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Loader2,
  Pencil,
  Snowflake,
  Upload,
  Wind,
} from "lucide-react";
import { toast } from "sonner";
import { apiJson, ClientApiError } from "@/lib/api-client";
import { nameSchema, indianMobileSchema, isoDateSchema } from "@/lib/validation/schemas";
import { ThemedSelect } from "@/components/ui/themed-select";
import { SlidingCapsule } from "@/components/ui/sliding-capsule";
import { clearDraftBlobs, getDraftBlob, saveDraftBlob } from "@/lib/draft-db";
import { SignaturePad } from "./signature-pad";

interface PublicRoom {
  id: string;
  roomNumber: string;
  roomType: "AC" | "NON_AC";
  effectivePrice: number;
  totalBeds: number;
  occupiedBeds?: number;
  reservedBeds?: number;
  vacantBeds: number;
  isReservedFull?: boolean;
  isFull: boolean;
}

interface PublicFloor {
  id: string;
  label: string;
  rooms: PublicRoom[];
}

interface PublicApplyData {
  pgName: string;
  bannerUrl?: string | null;
  termsAndConditions: string;
  termsVersion: number;
  todayIST: string;
  floors: PublicFloor[];
}

type DocKind = "PHOTO" | "ID_FRONT" | "ID_BACK" | "SIGNATURE";
type IdProofType = "AADHAAR" | "PAN" | "DRIVING_LICENSE";
type Step = 1 | 2 | 3 | "preview" | "done";

interface UploadedSlot {
  docKind: DocKind;
  storageKey: string;
  mimeType: "image/jpeg" | "image/png";
  sizeBytes: number;
  previewUrl: string;
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function TenantApplyForm({ inviteToken }: { inviteToken: string }) {
  const [data, setData] = useState<PublicApplyData | null>(null);
  const [loading, setLoading] = useState(true);
  const [invalidReason, setInvalidReason] = useState<string | null>(null);
  const [step, setStep] = useState<Step>(1);

  // Step 1 fields
  const [fullName, setFullName] = useState("");
  const [fatherName, setFatherName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [email, setEmail] = useState("");
  const [emergencyContact, setEmergencyContact] = useState("");
  const [joiningDate, setJoiningDate] = useState("");
  const [dob, setDob] = useState("");
  const [workingLocation, setWorkingLocation] = useState("");
  const [homeAddress, setHomeAddress] = useState("");
  const [requestedFloorId, setRequestedFloorId] = useState("");
  const [requestedRoomId, setRequestedRoomId] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Step 2 uploads
  const [idProofType, setIdProofType] = useState<IdProofType>("AADHAAR");
  const [sigMode, setSigMode] = useState<"draw" | "upload">("draw");
  const [uploads, setUploads] = useState<Partial<Record<DocKind, UploadedSlot>>>({});
  const [uploadingSlot, setUploadingSlot] = useState<DocKind | null>(null);

  // Step 3
  const [termsAccepted, setTermsAccepted] = useState(false);

  // Submit & conflict modal
  const [submitting, setSubmitting] = useState(false);
  const [conflictModal, setConflictModal] = useState<
    { kind: "DUPLICATE_MOBILE" | "ROOM_FULL"; message: string } | null
  >(null);
  const [confirmation, setConfirmation] = useState<{
    referenceCode: string;
    roomNumber: string;
    pgName: string;
  } | null>(null);

  // Draft persistence key scoped per invite link (survives refresh & browser close)
  const draftKey = `venk_pg_draft_${inviteToken}`;
  const [draftHydrated, setDraftHydrated] = useState(false);

  // Smooth intro animation played EXACTLY ONCE on initial open (never re-runs or blinks)
  const [introPhase, setIntroPhase] = useState<"hold" | "dock" | "done">("hold");
  const [bannerReady, setBannerReady] = useState(false);
  const introPlayedRef = useRef(false);
  // Anti-bot: hidden honeypot field + form-open timestamp
  const [website, setWebsite] = useState("");
  const formOpenedAtRef = useRef<number>(Date.now());

  const loadForm = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiJson<PublicApplyData>(
        `/api/public/apply/${encodeURIComponent(inviteToken)}`,
      );
      setData(res);
      setJoiningDate((prev) => prev || res.todayIST);
      setInvalidReason(null);
    } catch (err) {
      if (err instanceof ClientApiError && err.status === 404) {
        setInvalidReason(err.message);
      } else {
        setInvalidReason("Could not load application form. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }, [inviteToken]);

  useEffect(() => {
    void loadForm();
  }, [loadForm]);

  // Restore saved draft from localStorage on mount
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(draftKey);
      if (raw) {
        const d = JSON.parse(raw) as {
          step?: Step;
          fullName?: string;
          fatherName?: string;
          mobileNumber?: string;
          email?: string;
          emergencyContact?: string;
          joiningDate?: string;
          dob?: string;
          workingLocation?: string;
          homeAddress?: string;
          requestedFloorId?: string;
          requestedRoomId?: string;
          idProofType?: IdProofType;
          termsAccepted?: boolean;
          uploads?: Partial<
            Record<
              DocKind,
              {
                docKind: DocKind;
                storageKey: string;
                mimeType: "image/jpeg" | "image/png";
                sizeBytes: number;
              }
            >
          >;
        };
        if (d.fullName) setFullName(d.fullName);
        if (d.fatherName) setFatherName(d.fatherName);
        if (d.mobileNumber) setMobileNumber(d.mobileNumber);
        if (d.email) setEmail(d.email);
        if (d.emergencyContact) setEmergencyContact(d.emergencyContact);
        if (d.joiningDate) setJoiningDate(d.joiningDate);
        if (d.dob) setDob(d.dob);
        if (d.workingLocation) setWorkingLocation(d.workingLocation);
        if (d.homeAddress) setHomeAddress(d.homeAddress);
        if (d.requestedFloorId) setRequestedFloorId(d.requestedFloorId);
        if (d.requestedRoomId) setRequestedRoomId(d.requestedRoomId);
        if (d.idProofType) setIdProofType(d.idProofType);
        if (typeof d.termsAccepted === "boolean") setTermsAccepted(d.termsAccepted);
        if (d.uploads) {
          const restored: Partial<Record<DocKind, UploadedSlot>> = {};
          const entries = Object.entries(d.uploads);
          for (const [k, meta] of entries) {
            if (meta?.storageKey) {
              restored[k as DocKind] = { ...meta, previewUrl: "" };
            }
          }
          setUploads(restored);
          // Restore real image thumbnails asynchronously from IndexedDB
          void (async () => {
            const hydrated: Partial<Record<DocKind, UploadedSlot>> = {};
            for (const [k, meta] of entries) {
              if (!meta?.storageKey) continue;
              const blob = await getDraftBlob(inviteToken, k);
              if (blob) {
                hydrated[k as DocKind] = {
                  ...meta,
                  previewUrl: URL.createObjectURL(blob),
                };
              }
            }
            if (Object.keys(hydrated).length > 0) {
              setUploads((prev) => ({ ...prev, ...hydrated }));
            }
          })();
        }
        if (d.step && d.step !== "done") {
          setStep(d.step);
        }
      }
    } catch {
      // Ignore corrupt draft data
    } finally {
      setDraftHydrated(true);
    }
  }, [draftKey, inviteToken]);

  // Persist draft automatically whenever user edits any field, step, or uploads
  useEffect(() => {
    if (!draftHydrated || step === "done") return;
    try {
      const uploadMeta: Partial<
        Record<
          DocKind,
          {
            docKind: DocKind;
            storageKey: string;
            mimeType: "image/jpeg" | "image/png";
            sizeBytes: number;
          }
        >
      > = {};
      for (const [k, slot] of Object.entries(uploads)) {
        if (slot?.storageKey) {
          uploadMeta[k as DocKind] = {
            docKind: slot.docKind,
            storageKey: slot.storageKey,
            mimeType: slot.mimeType,
            sizeBytes: slot.sizeBytes,
          };
        }
      }
      window.localStorage.setItem(
        draftKey,
        JSON.stringify({
          step,
          fullName,
          fatherName,
          mobileNumber,
          email,
          emergencyContact,
          joiningDate,
          dob,
          workingLocation,
          homeAddress,
          requestedFloorId,
          requestedRoomId,
          idProofType,
          termsAccepted,
          uploads: uploadMeta,
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    draftHydrated,
    draftKey,
    step,
    fullName,
    fatherName,
    mobileNumber,
    email,
    emergencyContact,
    joiningDate,
    dob,
    workingLocation,
    homeAddress,
    requestedFloorId,
    requestedRoomId,
    idProofType,
    termsAccepted,
    uploads,
  ]);

  // Choreographed intro: waits for banner image decode (with 3.5s safety fallback) before gliding to header
  useEffect(() => {
    if (!data || introPlayedRef.current) return;
    if (data.bannerUrl && !bannerReady) {
      const fallbackTimer = setTimeout(() => setBannerReady(true), 3500);
      return () => clearTimeout(fallbackTimer);
    }
    introPlayedRef.current = true;
    const dockTimer = setTimeout(() => setIntroPhase("dock"), 1650);
    const doneTimer = setTimeout(() => setIntroPhase("done"), 2700);
    return () => {
      clearTimeout(dockTimer);
      clearTimeout(doneTimer);
    };
  }, [data, bannerReady]);

  const selectedFloor = useMemo(() => {
    if (!data) return null;
    if (requestedFloorId) return data.floors.find((f) => f.id === requestedFloorId) ?? null;
    return data.floors[0] ?? null;
  }, [data, requestedFloorId]);

  const selectedRoom = useMemo(() => {
    if (!data || !requestedRoomId) return null;
    for (const f of data.floors) {
      const r = f.rooms.find((item) => item.id === requestedRoomId);
      if (r) return { ...r, floorLabel: f.label };
    }
    return null;
  }, [data, requestedRoomId]);

  const allRooms = useMemo(() => {
    if (!data) return [];
    return data.floors.flatMap((f) => f.rooms);
  }, [data]);

  const allRoomsFull = allRooms.length > 0 && allRooms.every((r) => r.isFull);

  const validateStep1 = (): boolean => {
    const next: Record<string, string> = {};
    const nameCheck = nameSchema.safeParse(fullName);
    if (!nameCheck.success) next.fullName = nameCheck.error.issues[0]?.message ?? "Invalid name.";
    const fatherCheck = nameSchema.safeParse(fatherName);
    if (!fatherCheck.success)
      next.fatherName = fatherCheck.error.issues[0]?.message ?? "Invalid father's name.";
    const mobCheck = indianMobileSchema.safeParse(mobileNumber);
    if (!mobCheck.success) next.mobileNumber = mobCheck.error.issues[0]?.message ?? "Invalid mobile.";
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    if (!emailOk) next.email = "Enter a valid email address.";
    const emgCheck = indianMobileSchema.safeParse(emergencyContact);
    if (!emgCheck.success) {
      next.emergencyContact = emgCheck.error.issues[0]?.message ?? "Invalid emergency contact.";
    } else if (mobileNumber.trim() === emergencyContact.trim()) {
      next.emergencyContact = "Emergency contact must be different from your mobile number.";
    }
    if (!isoDateSchema.safeParse(joiningDate).success) {
      next.joiningDate = "Select a valid joining date.";
    }
    if (!isoDateSchema.safeParse(dob).success) {
      next.dob = "Select a valid date of birth.";
    } else if (data && dob > data.todayIST) {
      next.dob = "Date of birth cannot be in the future.";
    }
    if (workingLocation.trim().length < 2) {
      next.workingLocation = "Enter your working location.";
    }
    if (homeAddress.trim().length < 5) {
      next.homeAddress = "Enter your complete home address.";
    }

    setErrors(next);
    if (Object.keys(next).length > 0) {
      toast.error("Please fix the highlighted fields to continue.");
      return false;
    }
    return true;
  };

  const handleUploadFile = async (docKind: DocKind, rawFile: File) => {
    if (!["image/jpeg", "image/png"].includes(rawFile.type)) {
      toast.error("Only JPG and PNG images are allowed.");
      return;
    }
    if (rawFile.size > 15 * 1024 * 1024) {
      toast.error("Image is too large (max 15 MB before compression).");
      return;
    }

    setUploadingSlot(docKind);
    try {
      // Auto-compress high-resolution mobile photos (e.g., iPhone JPEGs) cleanly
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
      }>("/api/public/uploads/presign", {
        method: "POST",
        body: JSON.stringify({
          inviteToken,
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
        throw new Error("Upload failed. Please try again.");
      }

      const previewUrl = URL.createObjectURL(fileToUpload);
      await saveDraftBlob(inviteToken, docKind, fileToUpload);
      setUploads((prev) => ({
        ...prev,
        [docKind]: {
          docKind,
          storageKey,
          mimeType,
          sizeBytes: fileToUpload.size,
          previewUrl,
        },
      }));
      toast.success("Image uploaded.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not upload image.");
    } finally {
      setUploadingSlot(null);
    }
  };

  const validateStep2 = (): boolean => {
    if (!requestedRoomId || selectedRoom?.isFull) {
      setErrors((prev) => ({ ...prev, requestedRoomId: "Please choose an available room." }));
      toast.error("Please select a floor and available room.");
      return false;
    }
    setErrors((prev) => {
      if (!prev.requestedRoomId) return prev;
      const next = { ...prev };
      delete next.requestedRoomId;
      return next;
    });
    if (!uploads.PHOTO) {
      toast.error("Please upload your recent photo.");
      return false;
    }
    if (!uploads.ID_FRONT) {
      toast.error("Please upload your ID proof front image.");
      return false;
    }
    if (idProofType === "AADHAAR" && !uploads.ID_BACK) {
      toast.error("Please upload your Aadhaar back image.");
      return false;
    }
    if (!uploads.SIGNATURE) {
      toast.error("Please provide your signature (draw or upload).");
      return false;
    }
    return true;
  };

  const handleSubmit = async () => {
    if (!termsAccepted) {
      toast.error("Please accept the Terms & Conditions.");
      return;
    }
    if (!validateStep1() || !validateStep2()) return;

    const requiredKinds: DocKind[] =
      idProofType === "AADHAAR"
        ? ["PHOTO", "ID_FRONT", "ID_BACK", "SIGNATURE"]
        : ["PHOTO", "ID_FRONT", "SIGNATURE"];

    const documents = requiredKinds.map((k) => {
      const slot = uploads[k]!;
      return {
        docKind: slot.docKind,
        storageKey: slot.storageKey,
        mimeType: slot.mimeType,
        sizeBytes: slot.sizeBytes,
      };
    });

    setSubmitting(true);
    try {
      const res = await apiJson<{
        referenceCode: string;
        roomNumber: string;
        pgName: string;
      }>(`/api/public/apply/${encodeURIComponent(inviteToken)}/submit`, {
        method: "POST",
        body: JSON.stringify({
          fullName: fullName.trim(),
          fatherName: fatherName.trim(),
          mobileNumber: mobileNumber.trim(),
          email: email.trim().toLowerCase(),
          emergencyContact: emergencyContact.trim(),
          joiningDate,
          dob,
          workingLocation: workingLocation.trim(),
          homeAddress: homeAddress.trim(),
          requestedRoomId,
          idProofType,
          documents,
          termsAccepted: true,
          website,
          formOpenedAt: formOpenedAtRef.current,
        }),
      });
      setConfirmation({
        referenceCode: res.referenceCode,
        roomNumber: res.roomNumber,
        pgName: res.pgName,
      });
      try {
        window.localStorage.removeItem(draftKey);
      } catch {
        // Ignore storage errors
      }
      void clearDraftBlobs(inviteToken);
      setStep("done");
      toast.success("Application submitted!");
    } catch (err) {
      if (err instanceof ClientApiError && err.code === "DUPLICATE_MOBILE") {
        setConflictModal({ kind: "DUPLICATE_MOBILE", message: err.message });
        return;
      }
      if (err instanceof ClientApiError && err.code === "ROOM_FULL") {
        setConflictModal({ kind: "ROOM_FULL", message: err.message });
        void loadForm();
        return;
      }
      toast.error(err instanceof Error ? err.message : "Could not submit application.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    // Calm blank themed canvas (no spinning loader before the PG intro animation)
    return <main className="min-h-dvh bg-[var(--bg)]" aria-busy="true" />;
  }

  if (invalidReason || !data) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
        <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center">
          <AlertCircle className="mx-auto h-9 w-9 text-amber-500" />
          <h1 className="text-lg font-bold">Invite Link Inactive</h1>
          <p className="text-sm text-[var(--fg-muted)]">{invalidReason}</p>
        </div>
      </main>
    );
  }

  if (step === "done" && confirmation) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
        <div className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
          <h1 className="text-xl font-bold">Application Submitted</h1>
          <p className="text-sm text-[var(--fg-muted)]">
            Your application for <strong>{confirmation.pgName}</strong> (Room{" "}
            {confirmation.roomNumber}) has been sent to the owner for review.
          </p>
          <div className="rounded-xl bg-[var(--surface-muted)] px-4 py-3 text-xs">
            <span className="text-[var(--fg-muted)]">Reference ID: </span>
            <span className="font-mono font-semibold">{confirmation.referenceCode}</span>
          </div>
        </div>
      </main>
    );
  }

  const progressIndex = step === 1 ? 1 : step === 2 ? 2 : 3;

  return (
    <div className="mx-auto min-h-dvh max-w-lg pb-10">
      {/* Choreographed PG Name Intro: curtain-wipe reveal -> smoothly docks into top-left header (runs once, never blinks) */}
      {introPhase !== "done" && (
        <>
          <div
            aria-hidden="true"
            className={`pointer-events-none fixed inset-0 z-40 bg-[var(--bg)] transition-opacity duration-700 ease-out ${
              introPhase === "dock" ? "opacity-0" : "opacity-100"
            }`}
          />
          {data.bannerUrl && (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed left-1/2 z-50 transition-all duration-[900ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={
                introPhase === "dock"
                  ? {
                      top: "14px",
                      transform: "translate(-50%, -10%) scale(0.42)",
                      opacity: 0,
                    }
                  : {
                      top: "calc(50dvh - 34px)",
                      transform: "translate(-50%, -100%) scale(1)",
                      opacity: 1,
                    }
              }
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={data.bannerUrl}
                alt=""
                loading="eager"
                fetchPriority="high"
                decoding="sync"
                onLoad={() => setBannerReady(true)}
                onError={() => setBannerReady(true)}
                className="max-h-[24dvh] max-w-[74vw] rounded-2xl object-contain shadow-sm"
              />
            </div>
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed z-50 transition-all duration-[900ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={
              introPhase === "dock"
                ? {
                    top: "14px",
                    left: "max(20px, calc(50% - 236px))",
                    transform: "translate(0%, 0%) scale(1)",
                    maxWidth: "calc(100vw - 130px)",
                  }
                : {
                    top: "50dvh",
                    left: "50%",
                    transform: "translate(-50%, -50%) scale(1.42)",
                    maxWidth: "82vw",
                  }
            }
          >
            <p
              className={`animate-curtain-reveal font-semibold text-[var(--fg)] ${
                introPhase === "dock"
                  ? "truncate text-left text-base"
                  : "text-center text-base leading-tight"
              }`}
            >
              {data.pgName}
            </p>
          </div>
        </>
      )}

      {/* Curved Top Header matching Owner Shell — rock-solid sticky once docked */}
      <header className="sticky top-0 z-30 rounded-b-[28px] border-b border-[var(--border)] bg-[var(--surface)]/95 px-5 py-3.5 shadow-xs backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <h1
            className={`truncate text-base font-semibold tracking-tight ${
              introPhase === "done" ? "opacity-100" : "opacity-0"
            }`}
          >
            {data.pgName}
          </h1>
          <span className="shrink-0 rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 text-xs font-medium tabular-nums text-[var(--fg-muted)]">
            {step === "preview" ? "Preview" : `Step ${progressIndex} of 3`}
          </span>
        </div>
        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`h-1 rounded-full transition-colors ${
                idx <= progressIndex ? "bg-[var(--accent)]" : "bg-[var(--surface-muted)]"
              }`}
            />
          ))}
        </div>
      </header>

      <main className="px-4 pt-5">
        {/* STEP 1: Personal Details & Preferred Room */}
        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold tracking-tight">Personal Details</h2>

            <div className="space-y-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <FieldInput
                label="Full Name"
                value={fullName}
                onChange={setFullName}
                placeholder="e.g., K. Venkat Rao"
                error={errors.fullName}
              />
              <FieldInput
                label="Father's Name"
                value={fatherName}
                onChange={setFatherName}
                placeholder="e.g., Subba Rao"
                error={errors.fatherName}
              />
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <FieldInput
                  label="Mobile Number"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={mobileNumber}
                  onChange={(v) => setMobileNumber(v.replace(/\D/g, "").slice(0, 10))}
                  placeholder="10-digit mobile"
                  error={errors.mobileNumber}
                />
                <FieldInput
                  label="Emergency Contact"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={emergencyContact}
                  onChange={(v) => setEmergencyContact(v.replace(/\D/g, "").slice(0, 10))}
                  placeholder="Different 10-digit mobile"
                  error={errors.emergencyContact}
                />
              </div>
              <FieldInput
                label="Email ID"
                type="email"
                value={email}
                onChange={setEmail}
                placeholder="you@example.com"
                error={errors.email}
              />
              <div className="grid grid-cols-2 gap-3">
                <FieldInput
                  label="Joining Date"
                  type="date"
                  value={joiningDate}
                  onChange={setJoiningDate}
                  error={errors.joiningDate}
                />
                <FieldInput
                  label="Date of Birth"
                  type="date"
                  max={data.todayIST}
                  value={dob}
                  onChange={setDob}
                  error={errors.dob}
                />
              </div>
              <FieldInput
                label="Working Location / College"
                value={workingLocation}
                onChange={setWorkingLocation}
                placeholder="e.g., HITEC City, Hyderabad"
                error={errors.workingLocation}
              />
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--fg-muted)]">
                  Home Address
                </span>
                <textarea
                  rows={3}
                  value={homeAddress}
                  onChange={(e) => setHomeAddress(e.target.value)}
                  placeholder="House no., street, city, state, PIN"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm outline-none focus-visible:border-[var(--accent)]"
                />
                {errors.homeAddress && (
                  <p className="text-xs text-red-500">{errors.homeAddress}</p>
                )}
              </label>
            </div>

            <button
              type="button"
              onClick={() => {
                if (validateStep1()) setStep(2);
              }}
              className="inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-full bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] transition hover:opacity-95 active:scale-[0.98]"
            >
              Next: Room &amp; Documents
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* STEP 2: Room Selection, Photos, ID Proof & Signature */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="space-y-0.5">
              <h2 className="text-lg font-semibold tracking-tight">Room &amp; Documents</h2>
              <p className="text-xs text-[var(--fg-muted)]">
                Choose an available room. Your documents stay private and secure.
              </p>
            </div>

            {/* Preferred Room Themed Dropdowns at TOP of Step 2 */}
            <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              {allRooms.length === 0 ? (
                <p className="py-3 text-center text-xs text-[var(--fg-muted)]">
                  Rooms are currently being updated. Please check back or contact the owner.
                </p>
              ) : allRoomsFull ? (
                <p className="py-3 text-center text-xs text-amber-600 dark:text-amber-400">
                  All beds are currently occupied. Please contact the PG owner.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <ThemedSelect
                    label="Floor"
                    placeholder="Select floor"
                    sheetTitle="Select Floor"
                    value={selectedFloor?.id ?? ""}
                    options={data.floors.map((f) => {
                      const vacant = f.rooms.reduce((acc, r) => acc + r.vacantBeds, 0);
                      return {
                        value: f.id,
                        label: f.label,
                        subtitle: `${f.rooms.length} ${f.rooms.length === 1 ? "room" : "rooms"}`,
                        badge: vacant > 0 ? `${vacant} vacant` : "Full",
                        badgeTone: vacant > 0 ? "success" : "danger",
                      };
                    })}
                    onChange={(nextFloorId) => {
                      setRequestedFloorId(nextFloorId);
                      setRequestedRoomId("");
                    }}
                  />

                  <ThemedSelect
                    label="Room Number"
                    placeholder="Select room"
                    sheetTitle={`Rooms — ${selectedFloor?.label ?? ""}`}
                    value={requestedRoomId}
                    error={errors.requestedRoomId}
                    options={(selectedFloor?.rooms ?? []).map((room) => ({
                      value: room.id,
                      label: `Room ${room.roomNumber}`,
                      labelNode: (
                        <span className="inline-flex items-center gap-1.5">
                          <DoorOpen className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                          <span>Room {room.roomNumber}</span>
                        </span>
                      ),
                      subtitle: `${room.roomType === "AC" ? "AC" : "Non-AC"} ${formatInr(
                        room.effectivePrice,
                      )}/mo`,
                      subtitleNode: (
                        <span className="inline-flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              room.roomType === "AC"
                                ? "text-sky-500 dark:text-sky-400"
                                : "text-[var(--fg-muted)]"
                            }`}
                          >
                            {room.roomType === "AC" ? (
                              <Snowflake className="h-3 w-3" />
                            ) : (
                              <Wind className="h-3 w-3" />
                            )}
                            {room.roomType === "AC" ? "AC" : "Non-AC"}
                          </span>
                          <span className="font-medium text-[var(--fg)]">
                            {formatInr(room.effectivePrice)}/mo
                          </span>
                        </span>
                      ),
                      badge: room.isReservedFull
                        ? "Reserved"
                        : room.isFull
                          ? "Full"
                          : `${room.vacantBeds} available`,
                      badgeTone: room.isReservedFull
                        ? "neutral"
                        : room.isFull
                          ? "danger"
                          : "success",
                      disabled: room.isFull,
                    }))}
                    onChange={(nextRoomId) => {
                      setRequestedRoomId(nextRoomId);
                      setErrors((prev) => {
                        if (!prev.requestedRoomId) return prev;
                        const next = { ...prev };
                        delete next.requestedRoomId;
                        return next;
                      });
                    }}
                  />
                </div>
              )}
            </section>

            <UploadSlotCard
              title="Recent Photo (Selfie)"
              subtitle="JPG or PNG — clear face photo"
              capture="user"
              slot={uploads.PHOTO}
              loading={uploadingSlot === "PHOTO"}
              onSelectFile={(f) => void handleUploadFile("PHOTO", f)}
            />

            <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div>
                <h3 className="text-sm font-semibold">ID Proof Type</h3>
                <p className="text-xs text-[var(--fg-muted)]">
                  Aadhaar needs front &amp; back. PAN / Driving License needs 1 image.
                </p>
              </div>
              <SlidingCapsule<IdProofType>
                ariaLabel="ID proof type"
                value={idProofType}
                onChange={(next) => {
                  setIdProofType(next);
                  if (next !== "AADHAAR") {
                    setUploads((prev) => {
                      const updated = { ...prev };
                      delete updated.ID_BACK;
                      return updated;
                    });
                  }
                }}
                options={[
                  { id: "AADHAAR", label: "Aadhaar" },
                  { id: "PAN", label: "PAN" },
                  { id: "DRIVING_LICENSE", label: "DL" },
                ]}
              />

              <UploadSlotCard
                title={idProofType === "AADHAAR" ? "Aadhaar Front" : "ID Card Image"}
                subtitle="Ensure text is clearly readable"
                slot={uploads.ID_FRONT}
                loading={uploadingSlot === "ID_FRONT"}
                onSelectFile={(f) => void handleUploadFile("ID_FRONT", f)}
                embedded
              />

              {idProofType === "AADHAAR" && (
                <UploadSlotCard
                  title="Aadhaar Back"
                  subtitle="Address side of Aadhaar card"
                  slot={uploads.ID_BACK}
                  loading={uploadingSlot === "ID_BACK"}
                  onSelectFile={(f) => void handleUploadFile("ID_BACK", f)}
                  embedded
                />
              )}
            </section>

            {/* Signature */}
            <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Signature</h3>
                <div className="w-36">
                  <SlidingCapsule<"draw" | "upload">
                    compact
                    ariaLabel="Signature mode"
                    value={sigMode}
                    onChange={setSigMode}
                    options={[
                      { id: "draw", label: "Draw" },
                      { id: "upload", label: "Upload" },
                    ]}
                  />
                </div>
              </div>

              {sigMode === "draw" ? (
                <SignaturePad
                  disabled={uploadingSlot === "SIGNATURE"}
                  onConfirm={(file) => void handleUploadFile("SIGNATURE", file)}
                />
              ) : (
                <UploadSlotCard
                  title="Signature Image"
                  subtitle="Upload a clear photo of your signature"
                  slot={uploads.SIGNATURE}
                  loading={uploadingSlot === "SIGNATURE"}
                  onSelectFile={(f) => void handleUploadFile("SIGNATURE", f)}
                  embedded
                />
              )}

              {uploads.SIGNATURE && (
                <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">
                  <span>Signature saved</span>
                  {uploads.SIGNATURE.previewUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={uploads.SIGNATURE.previewUrl}
                      alt="Uploaded signature preview"
                      className="h-8 rounded border bg-white object-contain px-1"
                    />
                  )}
                </div>
              )}
            </section>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex min-h-12 items-center justify-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 text-sm font-medium"
              >
                <ChevronLeft className="h-4 w-4" />
                Back
              </button>
              <button
                type="button"
                onClick={() => {
                  if (validateStep2()) setStep(3);
                }}
                disabled={uploadingSlot !== null}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] disabled:opacity-60"
              >
                Next: Terms &amp; Conditions
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Terms & Conditions */}
        {step === 3 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold tracking-tight">Terms &amp; Conditions</h2>

            <div className="max-h-72 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm leading-relaxed whitespace-pre-line">
              {data.termsAndConditions || "No specific terms listed by the PG owner."}
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 h-5 w-5 accent-[var(--accent)]"
              />
              <span className="text-sm leading-snug">
                I have read and agree to the PG Terms &amp; Conditions.
              </span>
            </label>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex min-h-12 items-center justify-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 text-sm font-medium"
              >
                <ChevronLeft className="h-4 w-4" />
                Back
              </button>
              <button
                type="button"
                disabled={!termsAccepted}
                onClick={() => setStep("preview")}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] disabled:opacity-40"
              >
                Preview Application
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* PREVIEW SCREEN */}
        {step === "preview" && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold tracking-tight">Preview</h2>

            <section className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
              <PreviewRow label="Full Name" value={fullName} />
              <PreviewRow label="Father's Name" value={fatherName} />
              <PreviewRow label="Mobile" value={mobileNumber} mono />
              <PreviewRow label="Emergency Contact" value={emergencyContact} mono />
              <PreviewRow label="Email" value={email} />
              <PreviewRow label="Joining Date" value={joiningDate} mono />
              <PreviewRow label="Date of Birth" value={dob} mono />
              <PreviewRow label="Working Location" value={workingLocation} />
              <PreviewRow label="Home Address" value={homeAddress} />
              <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-2">
                <span className="shrink-0 text-xs text-[var(--fg-muted)]">Selected Room</span>
                {selectedRoom ? (
                  <span className="flex flex-wrap items-center justify-end gap-1.5 text-right text-xs font-medium">
                    <span>{selectedRoom.floorLabel}</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <DoorOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Room {selectedRoom.roomNumber}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 ${
                        selectedRoom.roomType === "AC"
                          ? "text-sky-500 dark:text-sky-400"
                          : "text-[var(--fg-muted)]"
                      }`}
                    >
                      {selectedRoom.roomType === "AC" ? (
                        <Snowflake className="h-3 w-3" />
                      ) : (
                        <Wind className="h-3 w-3" />
                      )}
                      {selectedRoom.roomType === "AC" ? "AC" : "Non-AC"}
                    </span>
                    <span className="tabular-nums">
                      {formatInr(selectedRoom.effectivePrice)}/mo
                    </span>
                  </span>
                ) : (
                  <span className="font-medium">—</span>
                )}
              </div>
              <PreviewRow label="ID Proof" value={idProofType.replace("_", " ")} />
              <input
                type="text"
                name="website"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="pointer-events-none fixed -left-[9999px] h-0 w-0 opacity-0"
              />
            </section>

            <section className="grid grid-cols-2 gap-2.5">
              {(["PHOTO", "ID_FRONT", ...(idProofType === "AADHAAR" ? ["ID_BACK"] : []), "SIGNATURE"] as DocKind[]).map(
                (kind) => {
                  const slot = uploads[kind];
                  if (!slot) return null;
                  return (
                    <div
                      key={kind}
                      className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]"
                    >
                      {slot.previewUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={slot.previewUrl}
                          alt={kind}
                          className="h-28 w-full bg-white object-contain"
                        />
                      ) : (
                        <div className="flex h-28 items-center justify-center bg-[var(--surface-muted)] text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          Uploaded ✓
                        </div>
                      )}
                      <p className="px-2 py-1.5 text-center text-xs font-medium text-[var(--fg-muted)]">
                        {kind.replace("_", " ")}
                      </p>
                    </div>
                  );
                },
              )}
            </section>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setStep(1)}
                disabled={submitting}
                className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 text-sm font-medium disabled:opacity-50"
              >
                <Pencil className="h-4 w-4" />
                Edit Details
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Confirm &amp; Submit
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Conflict Modal (Duplicate Mobile / Room Full) */}
      {conflictModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl">
            <h2 className="text-base font-semibold">
              {conflictModal.kind === "DUPLICATE_MOBILE"
                ? "Mobile Number Already Exists"
                : "Selected Room Just Filled Up"}
            </h2>
            <p className="text-sm text-[var(--fg-muted)]">{conflictModal.message}</p>
            <button
              type="button"
              onClick={() => {
                const kind = conflictModal.kind;
                setConflictModal(null);
                setStep(kind === "ROOM_FULL" ? 2 : 1);
              }}
              className="min-h-11 w-full rounded-full bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)]"
            >
              {conflictModal.kind === "DUPLICATE_MOBILE"
                ? "Edit Mobile Number"
                : "Choose Another Room"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function FieldInput({
  label,
  value,
  onChange,
  error,
  type = "text",
  inputMode,
  placeholder,
  maxLength,
  max,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  type?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  placeholder?: string;
  maxLength?: number;
  max?: string;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-[var(--fg-muted)]">{label}</span>
      <input
        type={type}
        inputMode={inputMode}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        max={max}
        className={`min-h-11 w-full rounded-xl border bg-[var(--bg)] px-3 text-sm outline-none focus-visible:border-[var(--accent)] ${
          error ? "border-red-500" : "border-[var(--border)]"
        }`}
      />
      {error && <p className="text-xs text-red-500">{error}</p>}
    </label>
  );
}

function UploadSlotCard({
  title,
  subtitle,
  slot,
  loading,
  onSelectFile,
  capture,
  embedded = false,
}: {
  title: string;
  subtitle: string;
  slot?: UploadedSlot;
  loading: boolean;
  onSelectFile: (file: File) => void;
  capture?: "user" | "environment";
  embedded?: boolean;
}) {
  return (
    <div
      className={
        embedded
          ? "rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3"
          : "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
      }
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{title}</p>
          <p className="text-xs text-[var(--fg-muted)]">{subtitle}</p>
        </div>
        <label className="inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold hover:bg-[var(--surface-muted)]">
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : capture === "user" ? (
            <Camera className="h-3.5 w-3.5" />
          ) : (
            <Upload className="h-3.5 w-3.5" />
          )}
          {slot ? "Replace" : "Upload"}
          <input
            type="file"
            accept="image/jpeg,image/png"
            capture={capture}
            disabled={loading}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onSelectFile(file);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {slot && (
        <div className="mt-2.5 flex items-center gap-3 rounded-lg bg-[var(--surface-muted)] p-2">
          {slot.previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={slot.previewUrl}
              alt={title}
              className="h-12 w-12 rounded-md bg-white object-cover"
            />
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded-md bg-emerald-500/15 text-xs font-bold text-emerald-600 dark:text-emerald-400">
              ✓
            </div>
          )}
          <div className="min-w-0 text-xs">
            <p className="font-medium text-emerald-600 dark:text-emerald-400">Uploaded</p>
            <p className="text-[var(--fg-muted)]">Ready to submit</p>
          </div>
        </div>
      )}
    </div>
  );
}

function PreviewRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-2 last:border-b-0 last:pb-0">
      <span className="shrink-0 text-xs text-[var(--fg-muted)]">{label}</span>
      <span className={`text-right font-medium break-words ${mono ? "tabular-nums" : ""}`}>
        {value}
      </span>
    </div>
  );
}
