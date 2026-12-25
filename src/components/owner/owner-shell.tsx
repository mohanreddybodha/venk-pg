"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  Loader2,
  LogOut,
  QrCode,
  Settings,
  ShieldAlert,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { apiJson, ClientApiError } from "@/lib/api-client";
import { QrShareModal } from "@/components/qr-share-modal";
import { SettingsTab } from "./settings-tab";
import { PropertyTab } from "./property-tab";
import { TenantsTab } from "./tenants-tab";
import type { OwnerBootstrap, OwnerSettings } from "./owner-types";

type TabId = "tenants" | "property" | "settings";

export function OwnerShell() {
  const [loading, setLoading] = useState(true);
  const [authState, setAuthState] = useState<
    "checking" | "signed_out" | "forbidden" | "ready"
  >("checking");
  const [bootstrap, setBootstrap] = useState<OwnerBootstrap | null>(null);
  const [onboardingName, setOnboardingName] = useState("Sri Venkateswara Men's PG");
  const [onboardingSaving, setOnboardingSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("tenants");
  const [qrOpen, setQrOpen] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiJson<OwnerBootstrap>("/api/owner/bootstrap");
      setBootstrap(data);
      setOnboardingName(data.settings.pgName);
      setAuthState("ready");
    } catch (err) {
      if (err instanceof ClientApiError && err.status === 401) {
        setAuthState("signed_out");
      } else if (err instanceof ClientApiError && err.status === 403) {
        setAuthState("forbidden");
      } else {
        toast.error(err instanceof Error ? err.message : "Could not load dashboard.");
        setAuthState("signed_out");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  const inviteUrl = useMemo(() => {
    if (!bootstrap?.settings.inviteToken) return "";
    const origin =
      typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    return `${origin}/apply/${bootstrap.settings.inviteToken}`;
  }, [bootstrap?.settings.inviteToken]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      const callbackURL = `${window.location.origin}/owner`;
      const res = await fetch("/api/auth/sign-in/social", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          provider: "google",
          callbackURL,
        }),
      });
      const data = (await res.json().catch(() => null)) as { url?: string; message?: string } | null;
      if (data?.url) {
        window.location.href = data.url;
        return;
      }
      toast.error(data?.message ?? "Google Sign-In could not be started.");
    } catch {
      toast.error("Could not connect to authentication service.");
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await fetch("/api/auth/sign-out", {
        method: "POST",
        credentials: "include",
      });
      setBootstrap(null);
      setAuthState("signed_out");
      toast.success("Signed out.");
    } catch {
      toast.error("Could not sign out. Please try again.");
    }
  };

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (onboardingName.trim().length < 2) {
      toast.error("Please enter your PG name.");
      return;
    }
    setOnboardingSaving(true);
    try {
      const res = await apiJson<{ settings: OwnerSettings }>("/api/owner/settings", {
        method: "PUT",
        body: JSON.stringify({ pgName: onboardingName.trim() }),
      });
      setBootstrap((prev) => (prev ? { ...prev, settings: res.settings } : prev));
      toast.success("Welcome! Your PG name has been saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save PG name.");
    } finally {
      setOnboardingSaving(false);
    }
  };

  if (loading || authState === "checking") {
    return (
      <main className="flex min-h-dvh items-center justify-center p-6">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
      </main>
    );
  }

  if (authState === "signed_out") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-12">
        <div className="space-y-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-fg)]">
            <Building2 className="h-5 w-5" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-tight">Owner Sign In</h1>
            <p className="text-sm text-[var(--fg-muted)]">
              Sign in with your authorized Google email to manage Sri
              Venkateswara Men&apos;s PG.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={signingIn}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)] transition hover:opacity-95 disabled:opacity-60"
          >
            {signingIn && <Loader2 className="h-4 w-4 animate-spin" />}
            Continue with Google
          </button>
        </div>
      </main>
    );
  }

  if (authState === "forbidden") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-12">
        <div className="space-y-4 rounded-2xl border border-red-500/40 bg-[var(--surface)] p-6 text-center">
          <ShieldAlert className="mx-auto h-9 w-9 text-red-500" />
          <h1 className="text-lg font-bold">Unauthorized Account</h1>
          <p className="text-sm text-[var(--fg-muted)]">
            This Google account is not allowed to manage this PG. Please sign in
            with the owner&apos;s email address.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] text-sm font-semibold hover:bg-[var(--surface-muted)]"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </main>
    );
  }

  if (!bootstrap) return null;

  // First-time onboarding: ask for PG name once
  if (!bootstrap.settings.isInitialized) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-12">
        <form
          onSubmit={handleOnboardingSubmit}
          className="space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6"
        >
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold">Welcome! Name your PG</h1>
            <p className="text-sm text-[var(--fg-muted)]">
              This will appear in the top header and on your tenant application
              form. You can edit it anytime in Settings.
            </p>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--fg-muted)]">PG Name</span>
            <input
              type="text"
              value={onboardingName}
              onChange={(e) => setOnboardingName(e.target.value)}
              maxLength={80}
              required
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
            />
          </label>
          <button
            type="submit"
            disabled={onboardingSaving}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] transition hover:opacity-95 disabled:opacity-60"
          >
            {onboardingSaving && <Loader2 className="h-4 w-4 animate-spin" />}
            Continue to Dashboard
          </button>
        </form>
      </main>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col">
      {/* Persistent Top Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)]/95 px-4 py-3 backdrop-blur-sm">
        <h1 className="truncate text-base font-bold tracking-tight">
          {bootstrap.settings.pgName}
        </h1>
        <button
          type="button"
          onClick={() => setQrOpen(true)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:opacity-95"
        >
          <QrCode className="h-3.5 w-3.5" />
          Share QR
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 pt-4 pb-24">
        {activeTab === "tenants" && (
          <TenantsTab
            onCountsChange={(counts) =>
              setBootstrap((prev) => (prev ? { ...prev, counts } : prev))
            }
          />
        )}

        {activeTab === "property" && <PropertyTab />}

        {activeTab === "settings" && (
          <SettingsTab
            ownerEmail={bootstrap.owner.email}
            settings={bootstrap.settings}
            inviteUrl={inviteUrl}
            onSettingsUpdated={(next) =>
              setBootstrap((prev) => (prev ? { ...prev, settings: next } : prev))
            }
            onOpenQr={() => setQrOpen(true)}
            onSignOut={handleSignOut}
          />
        )}
      </main>

      {/* Persistent Bottom Navigation */}
      <nav
        aria-label="Owner Navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--surface)]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm"
      >
        <div className="mx-auto grid max-w-lg grid-cols-3">
          {(
            [
              { id: "tenants", label: "Tenants", icon: Users },
              { id: "property", label: "Property", icon: Building2 },
              { id: "settings", label: "Settings", icon: Settings },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center gap-1 py-2.5 text-xs font-medium transition ${
                  active ? "font-semibold text-[var(--accent)]" : "text-[var(--fg-muted)]"
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>

      <QrShareModal
        open={qrOpen}
        pgName={bootstrap.settings.pgName}
        inviteUrl={inviteUrl}
        onClose={() => setQrOpen(false)}
      />
    </div>
  );
}
