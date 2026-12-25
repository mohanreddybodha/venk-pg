import Link from "next/link";
import { Home } from "lucide-react";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center px-6 py-12">
      <div className="w-full space-y-8 text-center">
        <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm">
          <Home className="h-7 w-7 stroke-[2]" aria-hidden="true" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">
            Sri Venkateswara Men&apos;s PG
          </h1>
          <p className="text-sm text-[var(--fg-muted)]">
            PG Management Portal
          </p>
        </div>

        <div className="space-y-3">
          <Link
            href="/owner"
            className="flex min-h-12 w-full items-center justify-center rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-fg)] transition hover:opacity-95 active:scale-[0.98]"
          >
            Owner Sign In
          </Link>
          <p className="text-xs text-[var(--fg-muted)]">
            New tenants: scan the PG QR code to apply
          </p>
        </div>
      </div>
    </main>
  );
}
