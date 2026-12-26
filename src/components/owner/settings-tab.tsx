"use client";

import { useState } from "react";
import {
  Check,
  ChevronRight,
  Copy,
  FileText,
  Loader2,
  LogOut,
  Moon,
  Pencil,
  QrCode,
  RefreshCw,
  Save,
  Share2,
  Sun,
} from "lucide-react";
import { toast } from "sonner";
import { apiJson } from "@/lib/api-client";
import { useTheme } from "@/components/theme-provider";
import { ConfirmModal } from "@/components/confirm-modal";
import { BottomSheet } from "@/components/bottom-sheet";
import type { OwnerSettings } from "./owner-types";

interface SettingsTabProps {
  ownerEmail: string;
  settings: OwnerSettings;
  inviteUrl: string;
  onSettingsUpdated: (next: OwnerSettings) => void;
  onOpenQr: () => void;
  onSignOut: () => void;
}

export function SettingsTab({
  ownerEmail,
  settings,
  inviteUrl,
  onSettingsUpdated,
  onOpenQr,
  onSignOut,
}: SettingsTabProps) {
  const { theme, toggleTheme } = useTheme();

  // Bottom-up editor sheets
  const [pgNameSheet, setPgNameSheet] = useState(false);
  const [termsSheet, setTermsSheet] = useState(false);
  const [graceSheet, setGraceSheet] = useState(false);

  const [pgNameDraft, setPgNameDraft] = useState(settings.pgName);
  const [termsDraft, setTermsDraft] = useState(settings.termsAndConditions);
  const [graceDraft, setGraceDraft] = useState(String(settings.overdueGraceDays));
  const [saving, setSaving] = useState(false);

  // Confirmations
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [regenLoading, setRegenLoading] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [copied, setCopied] = useState(false);

  const savePartial = async (
    payload: Partial<{
      pgName: string;
      termsAndConditions: string;
      overdueGraceDays: number;
    }>,
    successMessage: string,
    onDone: () => void,
  ) => {
    setSaving(true);
    try {
      const res = await apiJson<{ settings: OwnerSettings }>("/api/owner/settings", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      onSettingsUpdated(res.settings);
      toast.success(successMessage);
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save changes.");
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerate = async () => {
    setRegenLoading(true);
    try {
      const res = await apiJson<{ settings: OwnerSettings }>(
        "/api/owner/invite/regenerate",
        { method: "POST" },
      );
      onSettingsUpdated(res.settings);
      setConfirmRegen(false);
      toast.success("Invite link regenerated. Previous QR code is now inactive.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to regenerate link.");
    } finally {
      setRegenLoading(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      toast.success("Invite link copied.");
      setTimeout(() => setCopied(false), 3000);
    } catch {
      toast.error("Could not copy link.");
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `${settings.pgName} — Tenant Application`,
          text: `Fill out your tenant registration form for ${settings.pgName}:`,
          url: inviteUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
      }
    }
    await handleCopy();
  };

  return (
    <div className="space-y-4 pb-6">
      {/* PG Profile & Rules (grouped rows opening bottom-up sheets) */}
      <section className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <button
          type="button"
          onClick={() => {
            setPgNameDraft(settings.pgName);
            setPgNameSheet(true);
          }}
          className="flex min-h-16 w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-[var(--surface-muted)]/60"
        >
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--fg-muted)]">PG Name</p>
            <p className="truncate text-[15px] font-semibold">{settings.pgName}</p>
          </div>
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--fg-muted)]">
            <Pencil className="h-4 w-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setTermsDraft(settings.termsAndConditions);
            setTermsSheet(true);
          }}
          className="flex min-h-16 w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-[var(--surface-muted)]/60"
        >
          <div className="flex min-w-0 items-center gap-3">
            <FileText className="h-4 w-4 shrink-0 text-[var(--accent)]" />
            <div className="min-w-0">
              <p className="text-[15px] font-semibold">Terms &amp; Conditions</p>
              <p className="text-xs text-[var(--fg-muted)]">
                Rules tenants agree to before applying
              </p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" />
        </button>

        <button
          type="button"
          onClick={() => {
            setGraceDraft(String(settings.overdueGraceDays));
            setGraceSheet(true);
          }}
          className="flex min-h-16 w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-[var(--surface-muted)]/60"
        >
          <div className="min-w-0">
            <p className="text-[15px] font-semibold">Overdue Grace Period</p>
            <p className="text-xs tabular-nums text-[var(--fg-muted)]">
              {settings.overdueGraceDays} days after monthly joining-date cycle
            </p>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" />
        </button>
      </section>

      {/* Invite Link & QR */}
      <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Invite Link &amp; QR</h2>
            <p className="text-xs text-[var(--fg-muted)]">
              Share via WhatsApp or print for new tenants to scan.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenQr}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-fg)] active:scale-95"
          >
            <QrCode className="h-4 w-4" />
            View QR
          </button>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs break-all text-[var(--fg-muted)]">
          {inviteUrl}
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] text-xs font-medium hover:bg-[var(--surface-muted)]"
          >
            <Share2 className="h-3.5 w-3.5" />
            Share
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full border text-xs font-medium transition ${
              copied
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                : "border-[var(--border)] hover:bg-[var(--surface-muted)]"
            }`}
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={() => setConfirmRegen(true)}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full border border-red-500/35 bg-transparent text-xs font-semibold text-red-500 transition active:scale-95"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </section>

      {/* Appearance */}
      <section className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div>
          <h2 className="text-sm font-semibold">Appearance</h2>
          <p className="text-xs text-[var(--fg-muted)]">
            {theme === "dark" ? "Dark mode" : "Light mode"}
          </p>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--border)] px-3.5 text-xs font-semibold hover:bg-[var(--surface-muted)]"
        >
          {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          {theme === "dark" ? "Light" : "Dark"}
        </button>
      </section>

      {/* Account */}
      <section className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Owner Account</h2>
          <p className="truncate text-xs text-[var(--fg-muted)]">{ownerEmail}</p>
        </div>
        <button
          type="button"
          onClick={() => setConfirmSignOut(true)}
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-red-500/35 bg-transparent px-3.5 text-xs font-semibold text-red-500 transition active:scale-95"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </section>

      {/* Edit PG Name Sheet */}
      <BottomSheet
        open={pgNameSheet}
        title="Edit PG Name"
        description="Shown in the top header and on the tenant application form."
        onClose={() => setPgNameSheet(false)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (pgNameDraft.trim().length < 2) {
              toast.error("PG name must be at least 2 characters.");
              return;
            }
            void savePartial(
              { pgName: pgNameDraft.trim() },
              "PG name updated.",
              () => setPgNameSheet(false),
            );
          }}
          className="space-y-4"
        >
          <input
            type="text"
            value={pgNameDraft}
            onChange={(e) => setPgNameDraft(e.target.value)}
            maxLength={80}
            required
            className="min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 text-sm outline-none focus-visible:border-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save PG Name
          </button>
        </form>
      </BottomSheet>

      {/* Edit Terms & Conditions Sheet */}
      <BottomSheet
        open={termsSheet}
        title="Terms & Conditions"
        description="Rules shown to tenants before submitting their application."
        onClose={() => setTermsSheet(false)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void savePartial(
              { termsAndConditions: termsDraft },
              "Terms & Conditions updated.",
              () => setTermsSheet(false),
            );
          }}
          className="space-y-4"
        >
          <textarea
            rows={10}
            value={termsDraft}
            onChange={(e) => setTermsDraft(e.target.value)}
            placeholder="Enter PG rules shown to tenants..."
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-3 text-sm leading-relaxed outline-none focus-visible:border-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Terms
          </button>
        </form>
      </BottomSheet>

      {/* Edit Grace Period Sheet */}
      <BottomSheet
        open={graceSheet}
        title="Overdue Grace Period"
        description="Days after a tenant's monthly joining-date cycle before Pending becomes Overdue."
        onClose={() => setGraceSheet(false)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const val = Number(graceDraft);
            if (!Number.isInteger(val) || val < 0 || val > 30) {
              toast.error("Enter a whole number between 0 and 30.");
              return;
            }
            void savePartial(
              { overdueGraceDays: val },
              "Grace period updated.",
              () => setGraceSheet(false),
            );
          }}
          className="space-y-4"
        >
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={30}
            value={graceDraft}
            onChange={(e) => setGraceDraft(e.target.value)}
            className="min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 text-sm tabular-nums outline-none focus-visible:border-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Grace Period
          </button>
        </form>
      </BottomSheet>

      <ConfirmModal
        open={confirmRegen}
        title="Reset invite link?"
        description="Your current invite link and any printed QR codes will immediately stop working."
        confirmLabel="Reset Link"
        danger
        loading={regenLoading}
        onConfirm={handleRegenerate}
        onClose={() => setConfirmRegen(false)}
      />

      <ConfirmModal
        open={confirmSignOut}
        title="Sign out?"
        description="You will need to sign in again with your authorized Google email to access the dashboard."
        confirmLabel="Sign Out"
        danger
        onConfirm={() => {
          setConfirmSignOut(false);
          onSignOut();
        }}
        onClose={() => setConfirmSignOut(false)}
      />
    </div>
  );
}
