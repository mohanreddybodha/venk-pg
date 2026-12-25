# Sri Venkateswara Men's PG — Project Documentation

This directory contains the pre-implementation SDLC documentation for the **Sri Venkateswara Men's PG** self-managed web application (mobile-first PWA).

> **Current SDLC Phase:** Phase 1 & 2 — Requirements, System Design, UI/UX Flows, Deployment, Testing & Security Specifications.  
> **Rule:** Zero application code is written until these documents are reviewed and signed off.

---

## Document Index

| # | Document | Purpose |
|---|----------|---------|
| 01 | [01-PRD.md](./01-PRD.md) | Product Requirements Document: goals, MVP scope, user stories, functional requirements, validation rules, and open assumptions. |
| 02 | [02-SSD.md](./02-SSD.md) | Software Specification & System Design: architecture, tech stack tradeoffs (incl. Google Drive vs R2/S3 evaluation), DB schema, API contracts, state machines, and billing-cycle reset logic. |
| 03 | [03-UI-UX-FLOWS.md](./03-UI-UX-FLOWS.md) | UI/UX flows, owner bottom tabs, 3-step tenant form + preview, QR/OS share flow, empty/error states, and PWA/theme notes. |
| 04 | [04-DEPLOYMENT.md](./04-DEPLOYMENT.md) | Low-cost deployment architecture (Vercel, Firebase Auth, Neon/Supabase Postgres, Cloudflare R2/S3, Resend), environment variables, limits, CI/CD, and backups. |
| 05 | [05-TESTING-AND-SECURITY.md](./05-TESTING-AND-SECURITY.md) | Deep threat model (KYC/PII protection, race conditions, rate limiting, DB & cloud security), test strategy, and MVP verification checklist. |
| 06 | [06-AGENT-GUIDE.md](./06-AGENT-GUIDE.md) | Binding engineering manual for AI agents: auth rules, concurrency/race conditions, DB indexing, error envelopes, toasts, modals, and milestone order. |

---

## Key Architectural Calls (Updated with Verified 2026 Free Tiers)

1. **Auth + Database + Storage Platform — Neon All-in-One vs Supabase vs Firebase:**  
   - **Neon Auth** (Managed Better Auth): **60,000 MAU free**, Google OAuth built-in, syncs into Postgres, **auto-wakes on request** (never pauses for inactivity). Includes **1 GB Postgres** + **5 GB S3-compatible Object Storage**.  
   - **Supabase:** **50,000 MAU free**, Google OAuth built-in, **500 MB Postgres**, **1 GB Storage** — **but pauses projects after 7 days of inactivity** (bad for a PG QR link).  
   - **Firebase Auth:** **50,000 MAU free**, Google OAuth supported — requires a separate DB and separate storage.  
   - **Recommended:** **Neon All-in-One** (Postgres + Auth + 5 GB S3-compatible Object Storage) for lowest ops & zero inactivity pauses. Because the storage layer uses `@aws-sdk/client-s3`, swapping to **Cloudflare R2** (10 GB free, $0 egress) later is a 2-env-var change. See [02-SSD.md §2 & §3.2](./02-SSD.md#2-tech-stack--decision-matrix).
2. **File Size Limit — iPhone Photos vs Vercel 4.5 MB Limit:**  
   Client-side compression (~400–900 KB, crisp enough for KYC) + direct presigned PUT uploads, bypassing Vercel's 4.5 MB body limit (**15 MB pre-compression / 10 MB uploaded** cap).
3. **Race Conditions & Integrity:**  
   Partial unique DB indexes + `SELECT ... FOR UPDATE` transactions prevent duplicate live mobile numbers, concurrent last-bed double-bookings, and unsafe room shrinks.
4. **Security & Feedback Standards:**  
   Fail-closed server auth on every `/api/owner/*` route, IP rate limiting on `/api/public/*`, HTTP security headers, standardized error envelopes, global UI toasts, and blocking confirmation/conflict modals. See [06-AGENT-GUIDE.md](./06-AGENT-GUIDE.md).
