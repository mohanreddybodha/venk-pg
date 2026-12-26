"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BedDouble,
  Loader2,
  LogOut,
  QrCode,
  Settings,
  ShieldAlert,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { apiJson, ClientApiError } from "@/lib/api-client";
import { QrShareModal } from "@/components/ui/qr-share-modal";
import { SettingsTab } from "./settings-tab";
import { PropertyTab } from "./property-tab";
import { TenantsTab } from "./tenants-tab";
import type { OwnerBootstrap, OwnerSettings } from "./owner-types";

type TabId = "tenants" | "property" | "settings";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function OwnerShell() {
  const [loading, setLoading] = useState(true);
  const [authState, setAuthState] = useState<
    "checking" | "signed_out" | "forbidden" | "ready"
  >("checking");
  const [bootstrap, setBootstrap] = useState<OwnerBootstrap | null>(null);
  const [onboardingName, setOnboardingName] = useState("");
  const [onboardingSaving, setOnboardingSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("tenants");
  const [qrOpen, setQrOpen] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const TAB_ORDER: TabId[] = ["tenants", "property", "settings"];

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "CANVAS", "A"].includes(target.tagName)
    ) {
      touchStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const t = e.changedTouches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    const idx = TAB_ORDER.indexOf(activeTab);
    if (dx < 0 && idx < TAB_ORDER.length - 1) {
      setActiveTab(TAB_ORDER[idx + 1]!);
    } else if (dx > 0 && idx > 0) {
      setActiveTab(TAB_ORDER[idx - 1]!);
    }
  };

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    try {
      // Exchange Neon Auth's cross-origin redirect verifier for a first-party session cookie
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        const verifier = url.searchParams.get("neon_auth_session_verifier");
        if (verifier) {
          await fetch(
            `/api/auth/get-session?neon_auth_session_verifier=${encodeURIComponent(verifier)}`,
            {
              method: "GET",
              credentials: "include",
              cache: "no-store",
            },
          );
          url.searchParams.delete("neon_auth_session_verifier");
          window.history.replaceState({}, "", url.pathname + url.search + url.hash);
        }
      }

      const data = await apiJson<OwnerBootstrap>("/api/owner/bootstrap");
      setBootstrap(data);
      setOnboardingName(data.settings.pgName);
      setAuthState("ready");
    } catch (err) {
      if (err instanceof ClientApiError && err.status === 401) {
        setAuthState("signed_out");
      } else if (err instanceof ClientApiError && err.status === 403) {
        // Security hardening: immediately revoke the unauthorized session cookie server-side
        void fetch("/api/auth/sign-out", {
          method: "POST",
          credentials: "include",
        }).catch(() => {});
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

  const handleCountsChange = useCallback(
    (counts: { requested: number; active: number; checkedOut: number }) => {
      setBootstrap((prev) => {
        if (!prev) return prev;
        if (
          prev.counts.requested === counts.requested &&
          prev.counts.active === counts.active &&
          prev.counts.checkedOut === counts.checkedOut
        ) {
          return prev;
        }
        return { ...prev, counts };
      });
    },
    [],
  );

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
        cache: "no-store",
        body: JSON.stringify({
          provider: "google",
          callbackURL,
          prompt: "select_account",
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        url?: string;
        message?: string;
      } | null;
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
        cache: "no-store",
      });
      if (typeof window !== "undefined") {
        window.sessionStorage.clear();
        for (const key of Object.keys(window.localStorage)) {
          if (/auth|session|neon|token/i.test(key)) {
            window.localStorage.removeItem(key);
          }
        }
      }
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
      toast.error("Enter your PG name.");
      return;
    }
    setOnboardingSaving(true);
    try {
      const res = await apiJson<{ settings: OwnerSettings }>("/api/owner/settings", {
        method: "PUT",
        body: JSON.stringify({ pgName: onboardingName.trim() }),
      });
      setBootstrap((prev) => (prev ? { ...prev, settings: res.settings } : prev));
      toast.success("PG name saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save PG name.");
    } finally {
      setOnboardingSaving(false);
    }
  };

  if (loading || authState === "checking") {
    return (
      <div className="mx-auto flex min-h-dvh max-w-lg flex-col" aria-label="Loading">
        <div className="flex items-center justify-between rounded-b-[28px] border-b border-[var(--border)] bg-[var(--surface)] px-5 py-3.5">
          <div className="skeleton-shimmer h-5 w-44 rounded-md" />
          <div className="skeleton-shimmer h-10 w-10 rounded-xl" />
        </div>
        <div className="flex-1 space-y-4 px-4 pt-5 pb-24">
          <div className="grid grid-cols-3 gap-4 border-b border-[var(--border)] pb-3">
            <div className="skeleton-shimmer mx-auto h-4 w-16 rounded-md" />
            <div className="skeleton-shimmer mx-auto h-4 w-14 rounded-md" />
            <div className="skeleton-shimmer mx-auto h-4 w-12 rounded-md" />
          </div>
          <div className="skeleton-shimmer h-12 w-full rounded-2xl" />
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <div className="skeleton-shimmer h-11 w-11 shrink-0 rounded-full" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton-shimmer h-3.5 w-2/5 rounded-md" />
                  <div className="skeleton-shimmer h-3 w-3/4 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (authState === "signed_out") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center px-6 py-12">
        <div className="w-full space-y-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7 shadow-xs">
          <div className="space-y-1 text-center">
            <h1 className="text-lg font-semibold tracking-tight">Owner Sign In</h1>
            <p className="text-xs text-[var(--fg-muted)]">
              Sign in to manage tenants, rooms, and rent.
            </p>
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={signingIn}
            className="inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-full border border-[var(--border)] bg-white px-4 text-sm font-medium text-neutral-900 shadow-xs transition hover:bg-neutral-50 active:scale-[0.98] disabled:opacity-60 dark:bg-neutral-100 dark:hover:bg-white"
          >
            {signingIn ? (
              <Loader2 className="h-4 w-4 animate-spin text-neutral-600" />
            ) : (
              <GoogleIcon />
            )}
            Continue with Google
          </button>

          <p className="text-center text-xs text-[var(--fg-muted)]">
            Authorized owner email only
          </p>
        </div>
      </main>
    );
  }

  if (authState === "forbidden") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-12">
        <div className="space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7 text-center">
          <ShieldAlert className="mx-auto h-9 w-9 text-red-500" />
          <div className="space-y-1">
            <h1 className="text-lg font-semibold">Access Denied</h1>
            <p className="text-sm text-[var(--fg-muted)]">
              Use the authorized owner Google account.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-red-500/35 bg-transparent text-sm font-semibold text-red-500 transition active:scale-[0.98]"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </main>
    );
  }

  if (!bootstrap) return null;

  if (!bootstrap.settings.isInitialized) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-12">
        <form
          onSubmit={handleOnboardingSubmit}
          className="space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7"
        >
          <h1 className="text-xl font-semibold tracking-tight">Name your PG</h1>
          <input
            type="text"
            value={onboardingName}
            onChange={(e) => setOnboardingName(e.target.value)}
            maxLength={80}
            required
            placeholder="Enter your PG name"
            aria-label="PG Name"
            className="min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 text-sm outline-none focus-visible:border-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={onboardingSaving}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-sm font-semibold text-[var(--accent-fg)] transition hover:opacity-95 active:scale-[0.98] disabled:opacity-60"
          >
            {onboardingSaving && <Loader2 className="h-4 w-4 animate-spin" />}
            Continue
          </button>
        </form>
      </main>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col">
      {/* Curved Top Header (soft trapezium curve across width) */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 rounded-b-[28px] border-b border-[var(--border)] bg-[var(--surface)]/95 px-5 py-3.5 shadow-xs backdrop-blur-md">
        <h1 className="truncate text-base font-semibold tracking-tight">
          {bootstrap.settings.pgName}
        </h1>
        <button
          type="button"
          onClick={() => setQrOpen(true)}
          aria-label="Share invite QR code"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg)] text-[var(--fg)] transition hover:bg-[var(--surface-muted)] active:scale-95"
        >
          <QrCode className="h-4 w-4" />
        </button>
      </header>

      {/* Main Content — swipe horizontally to switch tabs; kept mounted for 0ms instant switching */}
      <main
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="flex-1 px-4 pt-4 pb-24"
      >
        <div className={activeTab === "tenants" ? "block" : "hidden"}>
          <TenantsTab
            onCountsChange={handleCountsChange}
            onOpenQr={() => setQrOpen(true)}
          />
        </div>

        <div className={activeTab === "property" ? "block" : "hidden"}>
          <PropertyTab />
        </div>

        <div className={activeTab === "settings" ? "block" : "hidden"}>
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
        </div>
      </main>

      {/* Crisp Bottom Navigation with smoothly sliding active capsule */}
      <nav
        aria-label="Owner Navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--surface)]/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
      >
        <div className="relative mx-auto grid max-w-lg grid-cols-3">
          {/* Smoothly sliding green capsule indicator */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-2 left-0 flex w-1/3 justify-center transition-transform duration-250 ease-out"
            style={{
              transform: `translateX(${TAB_ORDER.indexOf(activeTab) * 100}%)`,
            }}
          >
            <span className="h-7 w-12 rounded-full bg-[var(--accent)]/18" />
          </div>

          {(
            [
              { id: "tenants", label: "Tenants", icon: Users },
              { id: "property", label: "Property", icon: BedDouble },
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
                className="relative z-10 flex min-h-14 flex-col items-center justify-center gap-1 transition active:scale-95"
              >
                <span
                  className={`inline-flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-200 ${
                    active ? "text-[var(--accent)]" : "text-[var(--fg-muted)]"
                  }`}
                >
                  <Icon className="h-[19px] w-[19px]" aria-hidden="true" />
                </span>
                <span
                  className={`text-[11px] leading-none transition-colors duration-200 ${
                    active ? "font-semibold text-[var(--fg)]" : "font-medium text-[var(--fg-muted)]"
                  }`}
                >
                  {item.label}
                </span>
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
