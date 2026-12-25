"use client";

import { useState } from "react";
import {
  Copy,
  Loader2,
  LogOut,
  Moon,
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
  const [pgName, setPgName] = useState(settings.pgName);
  const [acPrice, setAcPrice] = useState(String(settings.acPricePerBed));
  const [nonAcPrice, setNonAcPrice] = useState(String(settings.nonAcPricePerBed));
  const [graceDays, setGraceDays] = useState(String(settings.overdueGraceDays));
  const [terms, setTerms] = useState(settings.termsAndConditions);
  const [saving, setSaving] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [regenLoading, setRegenLoading] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const acVal = Number(acPrice);
    const nonAcVal = Number(nonAcPrice);
    const graceVal = Number(graceDays);

    if (pgName.trim().length < 2) {
      toast.error("PG name must be at least 2 characters.");
      return;
    }
    if (!Number.isInteger(acVal) || acVal < 0 || !Number.isInteger(nonAcVal) || nonAcVal < 0) {
      toast.error("Enter valid whole-number rent prices.");
      return;
    }
    if (!Number.isInteger(graceVal) || graceVal < 0 || graceVal > 30) {
      toast.error("Overdue grace days must be between 0 and 30.");
      return;
    }

    setSaving(true);
    try {
      const res = await apiJson<{ settings: OwnerSettings }>("/api/owner/settings", {
        method: "PUT",
        body: JSON.stringify({
          pgName: pgName.trim(),
          acPricePerBed: acVal,
          nonAcPricePerBed: nonAcVal,
          overdueGraceDays: graceVal,
          termsAndConditions: terms,
        }),
      });
      onSettingsUpdated(res.settings);
      toast.success("Settings saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save settings.");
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
      toast.success("Invite link regenerated. Old QR code is now inactive.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to regenerate link.");
    } finally {
      setRegenLoading(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      toast.success("Invite link copied.");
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
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
      >
        <h2 className="text-sm font-semibold">PG Profile &amp; Defaults</h2>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-[var(--fg-muted)]">PG Name</span>
          <input
            type="text"
            value={pgName}
            onChange={(e) => setPgName(e.target.value)}
            maxLength={80}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fg-muted)]">
              AC Rent / Bed (₹)
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={acPrice}
              onChange={(e) => setAcPrice(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fg-muted)]">
              Non-AC Rent / Bed (₹)
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={nonAcPrice}
              onChange={(e) => setNonAcPrice(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-[var(--fg-muted)]">
            Overdue Grace Period (days after joining-date anniversary)
          </span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={30}
            value={graceDays}
            onChange={(e) => setGraceDays(e.target.value)}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
          />
        </label>

        <label className="block space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--fg-muted)]">
              Terms &amp; Conditions (v{settings.termsVersion})
            </span>
            <span className="text-xs text-[var(--fg-muted)]">{terms.length} chars</span>
          </div>
          <textarea
            rows={6}
            value={terms}
            onChange={(e) => setTerms(e.target.value)}
            placeholder="Enter plain formatted PG rules shown to tenants in Step 3..."
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm leading-relaxed outline-none focus:border-[var(--accent)]"
          />
        </label>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] transition hover:opacity-95 disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Settings
        </button>
      </form>

      {/* Invite link & QR */}
      <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">Tenant Invite Link &amp; QR</h2>
            <p className="text-xs text-[var(--fg-muted)]">
              Permanent link shared via WhatsApp or printed QR.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenQr}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-fg)]"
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
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] py-2 text-xs font-medium hover:bg-[var(--surface-muted)]"
          >
            <Share2 className="h-3.5 w-3.5" />
            Share
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] py-2 text-xs font-medium hover:bg-[var(--surface-muted)]"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy
          </button>
          <button
            type="button"
            onClick={() => setConfirmRegen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-500/40 py-2 text-xs font-medium text-red-500 hover:bg-red-500/10"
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
            Currently using {theme === "dark" ? "Dark" : "Light"} mode
          </p>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--surface-muted)]"
        >
          {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          {theme === "dark" ? "Light Mode" : "Dark Mode"}
        </button>
      </section>

      {/* Account */}
      <section className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Owner Account</h2>
          <p className="truncate text-xs text-[var(--fg-muted)]">{ownerEmail}</p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 py-2 text-xs font-medium hover:bg-[var(--surface-muted)]"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </section>

      <ConfirmModal
        open={confirmRegen}
        title="Regenerate invite link?"
        description="Your current link and any printed QR codes will immediately stop working. Tenants will need the new QR code."
        confirmLabel="Regenerate"
        danger
        loading={regenLoading}
        onConfirm={handleRegenerate}
        onClose={() => setConfirmRegen(false)}
      />
    </div>
  );
}
