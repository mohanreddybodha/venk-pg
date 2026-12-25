# 02 — Software Specification & System Design (SSD)

**Product:** Sri Venkateswara Men's PG  
**Version:** 1.0 (MVP)  
**Date:** 2026-12-25  

---

## 1. High-Level Architecture

```mermaid
flowchart TB
    subgraph Clients["Clients (Mobile-first PWA)"]
        O["Owner Browser / Installed PWA"]
        T["Tenant Browser (QR Scan)"]
    end

    subgraph Vercel["Vercel (Next.js App Router, TypeScript)"]
        UI["SSR / Client UI + PWA Shell"]
        API["Route Handlers (/api/*)"]
        CRON["Daily Schedule (Billing Cycle Reset)"]
    end

    subgraph External["Managed Services (Low/Free Tier)"]
        FB["Firebase Auth (Google Sign-In)"]
        DB["PostgreSQL (Neon Tech or Supabase)"]
        OBJ["Private Object Storage (Cloudflare R2 / S3)"]
        RES["Resend (Transactional Email)"]
    end

    O -->|Google OAuth| FB
    O -->|Bearer ID Token| API
    T -->|Public /apply + inviteToken| API
    UI --> API
    API -->|Verify ID Token + Allowlist| FB
    API -->|Drizzle ORM / SQL| DB
    API -->|Presign PUT & GET URLs| OBJ
    O -->|Direct Private Download| OBJ
    T -->|Direct Compressed PUT| OBJ
    API -->|New Request Alert| RES
    CRON -->|Monthly Reset Check| DB
```

### Design Principles
- **Single deployable unit:** Next.js App Router (TypeScript) handles UI, API Route Handlers, and PWA manifest/service worker.
- **Zero-trust owner routes:** Every `/api/owner/*` route verifies the Firebase ID token server-side **and** compares `decoded.email` against `OWNER_ALLOWED_EMAIL`.
- **Direct-to-storage uploads:** Browser compresses images and uploads directly to private object storage using short-lived presigned `PUT` URLs, completely bypassing Vercel's **4.5 MB request payload limit**.
- **Thin validation boundary:** Shared `zod` schemas in `src/lib/validation/` validate both client forms and server APIs so rules never drift.

---

## 2. Tech Stack & Decision Matrix

### 2.1 Auth Provider Comparison (Google OAuth Free Tier)

| Platform | Free Tier MAU | Google OAuth | DB & Storage Bundled | Inactivity Behavior | Verdict |
|----------|---------------|--------------|----------------------|---------------------|---------|
| **Neon Auth** *(Managed Better Auth)* | **60,000 MAU / mo** | Yes (built-in) | **1 GB Postgres + 5 GB S3-compatible Storage** | Scale-to-zero (5 min), **auto-wakes instantly** on request | **Best Choice** (single platform, never pauses) |
| **Supabase Auth** | **50,000 MAU / mo** | Yes (built-in) | 500 MB Postgres + 1 GB Storage | **Pauses entire project after 7 days** of inactivity | Good, *but* risky for a quiet PG QR link |
| **Firebase Auth** *(Spark)* | **50,000 MAU / mo** | Yes (built-in) | No Postgres (separate DB & storage needed) | Never pauses | Good, but adds an extra vendor + keys |

*Because this app has **1 owner MAU**, all three easily cover login volume. **Neon All-in-One** wins on operational simplicity, fewer secrets, higher free quotas, and no 7-day inactivity pause.*

### 2.2 Dedicated Image Storage Comparison (If Outgrowing Neon 5 GB)

| Feature | **Cloudflare R2** | **AWS S3** | **Google Drive** |
|---------|-------------------|------------|------------------|
| Free Tier | **10 GB/mo permanent** + 1M Class A / 10M Class B ops | Legacy 5 GB/12mo replaced for new accounts by $200 / 6-mo credits | 0 GB quota for personal Service Accounts |
| Internet Egress | **$0 (100% Free)** | **$0.09/GB** after 100 GB/mo pooled free tier | Proxied through Vercel (4.5 MB limit) |
| S3 SDK Compatible | Yes (`@aws-sdk/client-s3`) | Yes (native) | No |
| Private Signed URLs | Native (5-min TTL) | Native (5-min TTL) | No (slow API proxy + token expiry risk) |

**Decision:** Start on **Neon Object Storage (5 GB free, S3-compatible)** for zero extra accounts. If storage ever exceeds 5 GB, switch strictly via env vars (`STORAGE_ENDPOINT`, keys) to **Cloudflare R2** (10 GB free, $0 egress). Avoid AWS S3 (egress charges + expiring credits) and avoid Google Drive.

### 2.3 Selected Stack Summary

| Layer | Selected Choice | Why |
|-------|-----------------|-----|
| Framework & Language | **Next.js (App Router) + TypeScript (`strict: true`)** | Full-stack on Vercel, shared `zod` validation, easy PWA + future **Capacitor** Android wrapper. |
| Styling & UI | **Tailwind CSS** (Light/Dark via CSS variables) | Fast mobile-first UI, small bundle. |
| Auth | **Neon Auth (Google OAuth)** *(swappable to Firebase Admin via `src/lib/auth.ts`)* | 60k MAU free, built into Postgres, no extra vendor/keys. Server verifies session + `OWNER_ALLOWED_EMAIL`. |
| Database | **Neon PostgreSQL + Drizzle ORM** | 1 GB free, auto-wake, partial unique indexes, type-safe parameterized SQL. |
| Object Storage | **Neon Object Storage (5 GB free, S3-compatible)** → **Cloudflare R2** upgrade path | Private bucket, direct presigned PUT/GET URLs, zero code change to swap to R2/S3. |
| Rate Limiting | **Upstash Redis** (free tier) sliding window on `/api/public/*` | Works reliably across serverless Vercel instances (in-memory fails on cold starts). |
| Email | **Resend** | 3,000 emails/mo free, non-blocking submission alert. |
| Validation | **Zod** | Single source of truth for client + server validation. |
| Hosting | **Vercel (Hobby/Pro)** | Native Next.js deployment, SSL, previews, daily cron. |

---

## 3. Critical Architectural Evaluations

### 3.1 Image Size Limit vs Vercel 4.5 MB Limit
- **Constraint:** Vercel Serverless Functions reject HTTP request bodies larger than **4.5 MB** (`413 Payload Too Large`). iPhone photos are routinely 5–12 MB.
- **Solution (Two-Layer):**
  1. **Client-side compression** before upload (`browser-image-compression`): resize longest edge to `1600px`, convert/compress to JPEG (`quality: 0.82`), turning an 8–12 MB iPhone photo into **~400–900 KB** with full legibility for Aadhaar/PAN text and faces.
  2. **Presigned direct-to-storage `PUT` URLs:** Browser uploads directly to R2/S3 (never through Vercel).
- **Safety Cap:** Accept up to **15 MB** pre-compression on client and enforce **10 MB** max object size on presigned upload policies (`Content-Length`) + magic-byte check on server metadata verification to prevent public storage abuse.

### 3.2 Document Storage Decision: Google Drive vs R2/S3/Supabase

| Criterion | Google Drive API | Cloudflare R2 / AWS S3 |
|-----------|-----------------|------------------------|
| Storage quota for personal Gmail | **Trap:** Standalone Service Accounts have **0 GB Drive quota** unless you pay for Google Workspace Shared Drives. | **10 GB free/mo (R2)**, no Workspace needed. |
| Auth stability on serverless | Requires personal OAuth refresh token (in "Testing" mode, tokens expire every **7 days**; publishing requires Google verification). | Simple static scoped API key / secret in env vars. |
| Serving images privately in app UI | Must stream/proxy bytes through Vercel Functions (slow, hits 4.5 MB response limits). | **Short-lived presigned GET URLs** (e.g., 5 min expiry) loaded directly by owner browser. |
| Security & Auditability | Risk of accidental broad folder sharing. | Bucket is **100% private** by default; IAM-scoped keys. |
| Latency | High (Drive API rate limits + multi-hop). | Low (edge-backed object storage). |

**Decision:** **Do not use Google Drive as primary app storage.** Use **Cloudflare R2** (S3-compatible API via `@aws-sdk/client-s3` — if you ever want AWS S3 later, it is a 2-env-var swap with zero code changes). Google Drive can be considered only as a manual backup export post-MVP.

---

## 4. Database Schema (PostgreSQL)

```mermaid
erDiagram
    pg_settings ||--o{ floors : configures
    floors ||--o{ rooms : contains
    rooms ||--o{ beds : has
    rooms ||--o{ tenant_stays : requested_room
    beds ||--o{ tenant_stays : assigned_bed
    tenant_stays ||--o{ tenant_documents : attaches

    pg_settings {
        int id PK
        text pg_name
        boolean is_initialized
        text invite_token UK
        text terms_and_conditions
        int terms_version
        int ac_price_per_bed
        int non_ac_price_per_bed
        int overdue_grace_days
        timestamptz updated_at
    }

    floors {
        uuid id PK
        int floor_number UK
        text label
        timestamptz created_at
    }

    rooms {
        uuid id PK
        uuid floor_id FK
        text room_number UK
        text room_type "AC | NON_AC"
        int price_override "nullable"
        timestamptz created_at
    }

    beds {
        uuid id PK
        uuid room_id FK
        text bed_label
        boolean is_active
    }

    tenant_stays {
        uuid id PK
        text status "REQUESTED | ACTIVE | CHECKED_OUT"
        text full_name
        text father_name
        text mobile_number
        text email
        text emergency_contact
        date joining_date
        date dob
        text working_location
        text home_address
        text id_proof_type "AADHAAR | PAN | DRIVING_LICENSE"
        uuid requested_room_id FK
        uuid assigned_bed_id FK "nullable until ACTIVE"
        int monthly_rent_snapshot "set on ACTIVE"
        text payment_status "PAID | PENDING | OVERDUE | PARTIAL"
        date current_cycle_start "nullable until ACTIVE"
        date last_paid_cycle_start "nullable"
        timestamptz terms_accepted_at
        int terms_version
        timestamptz accepted_at "nullable"
        timestamptz checked_out_at "nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    tenant_documents {
        uuid id PK
        uuid stay_id FK
        text doc_kind "PHOTO | ID_FRONT | ID_BACK | SIGNATURE"
        text storage_key UK
        text mime_type
        int size_bytes
        timestamptz created_at
    }
```

### Critical PostgreSQL Constraints (Integrity Guarantees)
```sql
-- 1. Prevent duplicate mobile numbers among active/pending applications,
--    while allowing CHECKED_OUT tenants to re-apply later.
CREATE UNIQUE INDEX idx_unique_live_mobile
  ON tenant_stays (mobile_number)
  WHERE status IN ('REQUESTED', 'ACTIVE');

-- 2. Prevent two ACTIVE tenants from ever occupying the same bed
--    (even under concurrent approval requests).
CREATE UNIQUE INDEX idx_unique_active_bed
  ON tenant_stays (assigned_bed_id)
  WHERE status = 'ACTIVE' AND assigned_bed_id IS NOT NULL;

-- 3. Foreign key, filter, and search indexes (zero unindexed scans).
CREATE INDEX idx_rooms_floor ON rooms (floor_id);
CREATE INDEX idx_beds_room ON beds (room_id);
CREATE INDEX idx_stays_requested_room ON tenant_stays (requested_room_id);
CREATE INDEX idx_stays_assigned_bed ON tenant_stays (assigned_bed_id);
CREATE INDEX idx_stays_status_created ON tenant_stays (status, created_at DESC);
CREATE INDEX idx_stays_status_payment ON tenant_stays (status, payment_status);
CREATE INDEX idx_stays_mobile ON tenant_stays (mobile_number);
CREATE INDEX idx_documents_stay ON tenant_documents (stay_id);

-- 4. Optional trigram index for fast scoped ILIKE name/room search at scale.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX idx_stays_full_name_trgm ON tenant_stays USING gin (full_name gin_trgm_ops);
CREATE INDEX idx_rooms_number_trgm ON rooms USING gin (room_number gin_trgm_ops);
```

> **Note on `beds` table:** Rather than storing only an integer `bed_count` on `rooms`, storing explicit `beds` rows (`1`, `2`, `3` or `A`, `B`, `C`) gives us the database-enforced `idx_unique_active_bed` partial unique index and clean room-capacity shrinking validation.

---

## 5. State Machine & Core Lifecycles

### 5.1 Tenant Stay State Machine
```mermaid
stateDiagram-v2
    [*] --> REQUESTED : Tenant submits 3-step form
    REQUESTED --> ACTIVE : Owner accepts & assigns vacant bed (DB txn)
    REQUESTED --> [*] : Owner rejects/deletes (no reason, deletes docs)
    ACTIVE --> CHECKED_OUT : Owner clicks Check Out (frees bed immediately)
    CHECKED_OUT --> [*] : Retained in Checked Out tab (read-only history)
```

### 5.2 Billing Cycle Auto-Reset Logic (Anchored to `joining_date`)
- **Problem:** A tenant who joins on the 15th should reset on the 15th of each month (not the 1st). What if they joined on Jan 31? February has 28 (or 29) days.
- **Cycle Anchor Function (`computeCycleStart(joiningDate, todayIST)`):**
  1. Take `anchorDay = day(joiningDate)`.
  2. For a candidate `(year, month)`, compute `clampedDay = min(anchorDay, daysInMonth(year, month))`.
  3. Current cycle start is the most recent `(year, month, clampedDay) <= todayIST`.
- **Reset Rule (Cron + Lazy Read Guarantee):**
  - On daily cron (`0 1 * * *` IST-aligned, e.g., `30 18 * * *` UTC) **and** as a safeguard when owner fetches `Active` tenants:
    - If `tenant.current_cycle_start < computedCycleStart`:
      - Update `current_cycle_start = computedCycleStart`.
      - If `payment_status = 'PAID'` (or `PARTIAL`), reset `payment_status = 'PENDING'`.
    - Optional: if `payment_status = 'PENDING'` and `todayIST > current_cycle_start + overdue_grace_days`, set `payment_status = 'OVERDUE'`.
  - This dual design (daily cron + deterministic read-time check) guarantees accuracy even if a free-tier cron trigger is delayed.

---

## 6. API Contract Overview

### Public Routes (Rate-limited, require valid `inviteToken`)
| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/public/apply/:inviteToken` | Returns PG name, current T&C, and room list (`id`, `floor`, `room_number`, `room_type`, `price`, `vacant_beds`, `is_full`). **Never** returns tenant data. |
| `POST` | `/api/public/uploads/presign` | Validates `inviteToken`, `doc_kind`, `mime_type` (`image/jpeg`/`image/png`), and `size_bytes`; returns short-lived presigned R2/S3 `PUT` URL + `storage_key`. |
| `POST` | `/api/public/apply/:inviteToken/submit` | Validates full payload (`zod`), verifies uploaded keys exist in storage, checks live duplicate mobile (`409 Conflict`), checks room has capacity, inserts `REQUESTED` stay + `tenant_documents`, triggers Resend email async. |

### Owner Routes (Require Firebase ID Token + `email === OWNER_ALLOWED_EMAIL`)
| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/owner/bootstrap` | Returns `pg_settings`, `is_initialized`, counts per tab. |
| `PUT` | `/api/owner/settings` | First-time PG name setup & Settings updates (name, T&C, AC/Non-AC prices, grace days). |
| `POST` | `/api/owner/invite/regenerate` | Rotates `invite_token` and invalidates old link/QR. |
| `GET` | `/api/owner/property` | Lists floors → rooms → beds with live occupancy. |
| `POST` | `/api/owner/floors` | Create floor. |
| `POST` | `/api/owner/rooms` | Create room + auto-generate `beds` rows. |
| `PATCH` | `/api/owner/rooms/:id` | Update room type/price/bed count (blocks shrink below occupied count). |
| `DELETE` | `/api/owner/rooms/:id` | Delete room (blocks if any `ACTIVE` tenant assigned). |
| `GET` | `/api/owner/tenants?status=&q=&payment=&roomType=&occupancy=` | Scoped search & filter within `REQUESTED`, `ACTIVE`, or `CHECKED_OUT`. |
| `GET` | `/api/owner/tenants/:id` | Full tenant profile + short-lived signed `GET` URLs (5 min) for photo, ID front/back, signature. |
| `POST` | `/api/owner/tenants/:id/accept` | Transactional accept: assigns vacant `bed_id`, sets `ACTIVE`, `monthly_rent_snapshot`, `current_cycle_start`. |
| `DELETE` | `/api/owner/tenants/:id` | Reject/delete a `REQUESTED` tenant and delete associated R2/S3 objects. |
| `PATCH` | `/api/owner/tenants/:id/payment` | Manual toggle: `PAID`, `PENDING`, `OVERDUE`, `PARTIAL` (updates `last_paid_cycle_start` when `PAID`). |
| `POST` | `/api/owner/tenants/:id/checkout` | Sets `CHECKED_OUT`, `checked_out_at = now()`, frees bed immediately. |

### Internal / Cron Route
| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/api/cron/billing-reset` | Protected by `Authorization: Bearer <CRON_SECRET>`. Runs billing-cycle anniversary reset across `ACTIVE` tenants. |

---

## 7. Future Android App Compatibility Path
1. **Phase 1 (MVP):** Installable PWA (`manifest.json`, icons, service worker, mobile viewport/safe-area styling) — works immediately on Android Chrome "Install app".
2. **Phase 2 (If Play Store needed):** Wrap the Next.js web app with **Capacitor** to ship an Android APK/AAB with native share & camera plugins while reusing 100% of the UI and backend.
3. **Phase 3 (Only if heavy native UX needed):** Build a React Native app calling the exact same `/api/owner/*` and `/api/public/*` REST endpoints and sharing `zod` schemas.
