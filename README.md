# PG Manager (`venk_pg`)

Self-managed, mobile-first PWA for PG tenant onboarding, room/bed management, rent tracking, and private KYC document storage.

## Tech Stack
- **Framework:** Next.js 15 (App Router) + TypeScript (`strict: true`) + Tailwind CSS v4
- **Database, Auth & Private Storage:** Neon Postgres 18 (Drizzle ORM), Neon Auth (Google OAuth, single allowlisted owner), Neon Object Storage (`kyc-docs`, private bucket)
- **Email & Rate Limiting:** Resend (HTML-escaped new-request alerts), Upstash Redis (sliding-window rate limiter on `/api/public/*`)
- **Validation & Testing:** Zod (shared client/server schemas), Vitest

## Project Structure
```text
venk_pg/
├── docs/                        # SDLC docs (PRD, SSD, UI/UX, Deployment, Security, Agent Guide)
├── public/                      # Static assets (PWA manifest.json, icon.svg)
├── drizzle/                     # Post-push SQL indexes (pg_trgm GIN search)
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── auth/            # Same-origin Neon Auth proxy
│   │   │   ├── cron/            # Daily IST billing-cycle reset (timing-safe secret)
│   │   │   ├── owner/           # Fail-closed owner routes (bootstrap, floors, rooms, tenants, settings)
│   │   │   └── public/          # Rate-limited invite-token tenant form & presigned uploads
│   │   ├── apply/[inviteToken]/ # Public 3-step tenant registration page
│   │   └── owner/               # Authenticated owner dashboard page
│   ├── components/
│   │   ├── ui/                  # Shared primitives (BottomSheet, ConfirmModal, SlidingCapsule, ThemedSelect, QrShareModal, Theme, Toast)
│   │   ├── owner/               # Owner feature tabs (Tenants, Property, Settings, Shell)
│   │   └── apply/               # Tenant onboarding form & touch SignaturePad
│   ├── db/                      # Drizzle schema, Neon HTTP + Pool clients, index script
│   └── lib/                     # Shared auth, storage, dates (IST), errors, email, rate-limit, draft-db, validation/
├── AGENTS.md                    # Repo-root instructions for AI coding agents
├── neon.ts                      # Declarative Neon services config (Auth + private bucket)
└── vercel.json                  # Daily billing-reset cron schedule
```

> Root config files (`next.config.ts`, `tsconfig.json`, `package.json`, `drizzle.config.ts`, `eslint.config.mjs`, `postcss.config.mjs`, `vitest.config.ts`, `vercel.json`, `neon.ts`) stay at the root as required by Next.js and Vercel.

## Commands
```bash
npm run dev        # Local dev server
npm test           # Vitest unit tests
npm run typecheck  # Strict TypeScript check
npm run lint       # ESLint
npm run build      # Production build
```

See [docs/README.md](./docs/README.md) for the full SDLC documentation and [docs/06-AGENT-GUIDE.md](./docs/06-AGENT-GUIDE.md) for mandatory engineering & security rules.
