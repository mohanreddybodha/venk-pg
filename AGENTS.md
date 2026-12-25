# AGENTS.md — venk_pg

Before writing or editing code in this repository, read the project SDLC specs in `docs/`:
- [docs/06-AGENT-GUIDE.md](docs/06-AGENT-GUIDE.md) — **Mandatory** rules for auth, security, race conditions, DB indexing, error envelopes, toasts, and modals.
- [docs/01-PRD.md](docs/01-PRD.md) — Confirmed MVP requirements & validations.
- [docs/02-SSD.md](docs/02-SSD.md) — Architecture, schema, indexes, API contracts & billing cycle logic.
- [docs/03-UI-UX-FLOWS.md](docs/03-UI-UX-FLOWS.md) — Owner bottom tabs & 3-step public QR form flows.
- [docs/04-DEPLOYMENT.md](docs/04-DEPLOYMENT.md) — Environment variables & cloud provisioning.
- [docs/05-TESTING-AND-SECURITY.md](docs/05-TESTING-AND-SECURITY.md) — Threat model, test plan & release gate checklist.

Always keep TypeScript `strict: true`, fail closed on every `/api/owner/*` route, never make storage buckets public, use IST (`Asia/Kolkata`) for dates/billing cycles, and run `tsc --noEmit` + lint + build before completing milestones.
