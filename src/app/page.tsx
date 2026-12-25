import Link from "next/link";
import { Building2, ShieldCheck } from "lucide-react";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-between px-6 py-12">
      <div className="space-y-6">
        <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent)] text-[var(--accent-fg)]">
          <Building2 className="h-6 w-6" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight">
            Sri Venkateswara Men&apos;s PG
          </h1>
          <p className="text-sm leading-relaxed text-[var(--fg-muted)]">
            Self-managed tenant onboarding, room occupancy, and rent tracking.
            Prospective tenants should scan the PG QR code to submit an
            application.
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-start gap-3">
            <ShieldCheck
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]"
              aria-hidden="true"
            />
            <div className="space-y-1 text-sm">
              <p className="font-medium">Private &amp; Owner-Managed</p>
              <p className="text-[var(--fg-muted)]">
                Tenant documents are stored privately and visible only to the
                verified PG owner.
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-3 pt-8">
        <Link
          href="/owner"
          className="flex h-12 w-full items-center justify-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)] transition hover:opacity-95"
        >
          Owner Sign In
        </Link>
        <p className="text-center text-xs text-[var(--fg-muted)]">
          Milestone 1 foundation ready • Owner auth &amp; DB come in Milestone 2
        </p>
      </div>
    </main>
  );
}
