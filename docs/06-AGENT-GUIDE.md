# 06 — Agent Engineering & Implementation Guide

**Purpose:** Binding implementation manual for AI coding agents working on `venk_pg` (**Sri Venkateswara Men's PG**).  
**Rule:** Read this file before modifying any code, schema, API route, or cloud configuration. Do **not** cut corners on security, concurrency, indexing, validation, or error UX.

---

## 1. Non-Negotiable Architecture Rules

1. **Single source of truth for validation:** All input schemas live in `src/lib/validation/` using `zod`. Never write ad-hoc regexes separately in UI components and API handlers.
2. **Fail-closed auth on every owner route:** Every `/api/owner/*` handler MUST call `requireOwner(req)` as its **first line**. Never rely on client-side redirects or middleware alone.
   - Verify token signature server-side (Neon Auth / Firebase Admin).
   - Require `email_verified === true`.
   - Compare `email.trim().toLowerCase() === env.OWNER_ALLOWED_EMAIL.trim().toLowerCase()`.
   - Missing/invalid token → `401 UNAUTHORIZED`. Valid user, wrong email → `403 FORBIDDEN`.
3. **Zero client-trusted authorization or state:** Never trust `status`, `monthly_rent_snapshot`, `assigned_bed_id`, `terms_version`, or `current_cycle_start` from the request body when transitioning states. Compute them server-side from DB rows.
4. **Never expose PII on public routes:** `/api/public/*` must NEVER return tenant names, mobile numbers, emails, ID images, or other tenants' stay details. Return only room labels, floor, AC/Non-AC type, price, `vacant_beds`, and `is_full`.
5. **Private storage only:** Never make an object storage bucket public. Never store public URLs in the DB—store only opaque `storage_key` strings (e.g., `stays/<uuid>/<kind>-<random>.jpg`). Serve files only via **short-lived presigned GET URLs** (max 5 min TTL) generated after `requireOwner(req)`.
6. **Timezone invariant:** All default dates (`joining_date`), DOB checks, and billing cycle resets use **`Asia/Kolkata` (IST)** via a single helper `src/lib/dates.ts`. Never use bare `new Date().toISOString().slice(0, 10)` on a UTC server!

---

## 2. Concurrency & Race-Condition Rules (Mandatory)

| Scenario | Required Implementation |
|----------|-------------------------|
| **Two tenants submit the same mobile number simultaneously** | Rely on Postgres partial unique index `idx_unique_live_mobile`. Catch Postgres error code **`23505`** and return HTTP `409 Conflict` with `{ code: "DUPLICATE_MOBILE" }`. Never rely solely on a pre-flight `SELECT`. |
| **Two approvals try to claim the last vacant bed** | Execute inside `db.transaction()`: lock room row (`FOR UPDATE`), lock bed row (`FOR UPDATE`), verify `stay.status === 'REQUESTED'`, verify bed has no `ACTIVE` occupant, update stay to `ACTIVE`. Catch **`23505`** (`idx_unique_active_bed`) → return `409 BED_ALREADY_OCCUPIED`. |
| **Tenant picks a room that fills up before they click Submit** | Re-check room vacancy inside the submit transaction (`FOR UPDATE` on room row). If `vacant_beds <= 0`, return `409 ROOM_FULL` so the UI pops a modal directing them to pick another room in Step 1. |
| **Owner shrinks bed count / deletes room during an approval** | Lock room row (`FOR UPDATE`) in both `PATCH/DELETE /api/owner/rooms/:id` and `POST /api/owner/tenants/:id/accept`. Reject shrink/delete if occupied beds would be affected (`409 ROOM_HAS_ACTIVE_TENANTS`). |
| **Double-tap on Accept / Check Out / Reject** | Make transitions conditional (`WHERE id = $1 AND status = 'REQUESTED'` or `'ACTIVE'`). If `rowCount === 0`, return `409 INVALID_STATE_TRANSITION` cleanly. Disable buttons while mutating (`isPending`). |
| **Orphaned uploaded images (user abandons Step 2)** | Tag uploads under `stays/tmp/` or record pending uploads; reject/delete actions must call storage `DeleteObject` for every linked `storage_key` (log failures for cleanup, never block DB consistency). |

---

## 3. Database Rules & Indexing Checklist

- Use **Drizzle ORM parameterized queries** exclusively. **Zero** string interpolation in SQL.
- Maintain **explicit indexes** for every query pattern (defined in `02-SSD.md §4`):
  - Partial unique indexes: `idx_unique_live_mobile`, `idx_unique_active_bed`.
  - Foreign key indexes: `rooms(floor_id)`, `beds(room_id)`, `tenant_stays(requested_room_id)`, `tenant_stays(assigned_bed_id)`, `tenant_documents(stay_id)`.
  - Filter/sort indexes: `tenant_stays(status, created_at DESC)`, `tenant_stays(status, payment_status)`, `tenant_stays(mobile_number)`.
- Use **`pg_trgm` or case-insensitive `ILIKE`** for scoped search on `full_name`, `mobile_number`, and joined `room_number` (always scoped by `status = <active sub-tab>`).
- Never run unindexed full-table scans on public endpoints.
- Keep migrations **additive and backward-compatible** (never drop columns in the same deploy as code removal).

---

## 4. API Error Envelope & UI Feedback Contract

### Standard API Error Response
Every non-2xx API response MUST return JSON:
```json
{
  "error": {
    "code": "DUPLICATE_MOBILE",
    "message": "A tenant with this mobile number already exists.",
    "fieldErrors": { "mobileNumber": "Enter a valid 10-digit Indian mobile number." }
  }
}
```
- **Never** leak stack traces, SQL errors, env var names, or raw provider messages to the client.
- Log structured context server-side (`requestId`, `route`, `code`, `status`) **without** PII, phone numbers, addresses, Aadhaar images, or signed URLs.

### Mandatory UI Toasts, Modals & Inline Errors
- **Global Toast Provider** (mounted once in app layout, e.g., `sonner` or custom lightweight toast):
  - **Success toasts:** PG name saved, Settings/T&C updated, Room created/updated/deleted, Invite link copied, Tenant accepted & bed assigned, Payment status updated, Tenant checked out, Request rejected.
  - **Error toasts:** Network offline/timeout, API `4xx/5xx`, `429 Too Many Requests` (include wait guidance), file compression/upload failure, unauthorized `401/403`.
  - **Warning toasts:** Deleting occupied room blocked, Email notification failed (non-blocking).
- **Mandatory Blocking Modals / Pop-ups:**
  - **Tenant form:**
    - `DUPLICATE_MOBILE` (`409`) → Modal with *"Edit Mobile Number"* button returning to Step 1.
    - `ROOM_FULL` (`409`) → Modal with *"Choose Another Room"* button returning to Step 1.
  - **Owner dashboard (destructive/irreversible actions):**
    - Reject/Delete request → Confirm modal (no reason input).
    - Check Out tenant → Confirm modal stating room & bed that will become vacant.
    - Regenerate Invite Link → Confirm modal warning old QR code stops working.
    - Delete Room/Floor → Confirm modal.
- **Form errors:** Show inline below the exact invalid field AND scroll/focus to the first invalid field on Next/Submit.

---

## 5. External Cloud & HTTP Security Rules

1. **HTTP Security Headers (`next.config.*`):** Set `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security`, and a strict `Content-Security-Policy` allowing only app origin, auth provider, and storage endpoint.
2. **Rate Limiting:** Protect `/api/public/*` (apply fetch, presign, submit) with IP-based sliding-window limits returning `429` + `Retry-After`. Note: on serverless Vercel, in-memory maps reset across cold starts—use **Upstash Redis** (free tier) in production or document fallback limits cleanly.
3. **File Upload Safety:**
   - Compress client-side (`maxWidthOrHeight: 1600`, JPEG `0.82`).
   - Accept only `image/jpeg` and `image/png`. Reject `.svg`, `.html`, `.pdf`, `.exe`.
   - Enforce `Content-Length` cap (`10 MB`) on presigned PUT URLs.
   - Verify object existence (`HeadObject`) and magic bytes/MIME before committing `tenant_documents`.
4. **Cron Endpoint:** Verify `Authorization: Bearer <CRON_SECRET>` using `crypto.timingSafeEqual` (prevents timing attacks).
5. **Secrets:** `.env*` gitignored (except `.env.example`). Never expose server secrets with `NEXT_PUBLIC_`.
6. **Dependencies & Build Hygiene:** Keep dependencies minimal; run `tsc --noEmit`, `eslint`, and `next build` after every milestone. Never disable TypeScript strict mode (`"strict": true`) or lint rules to silence errors.

---

## 6. UI/UX Design Standards (Apple HIG, Material 3 & Fluent 2)

Avoid generic AI-looking templates (no heavy nested borders, no loud gradients, no tiny unreadable labels, no cluttered button rows). Every screen must feel calm, deliberate, and native on a phone:

1. **Typography & Scannability:**
   - Use an 8pt spacing rhythm (`px-4`, `gap-3`, `py-3`) and clear type hierarchy: `20–24px` semibold titles, `15px` primary list labels, `13px` secondary metadata, `12px` minimum for pills/chips.
   - Always use `tabular-nums` for rent prices (`₹8,500`), room numbers, counts, and mobile numbers.
2. **Surfaces & Contrast:**
   - Use tonal layering (`--bg` canvas → `--surface` grouped cards → `--surface-muted` inputs/segmented tracks) with single hairline borders — avoid stacking cards inside cards.
   - Support both **Light** and **Neutral Charcoal Dark** modes with WCAG AA contrast and frosted translucent sticky header / bottom navigation (`backdrop-blur-md` + safe-area inset padding).
3. **Controls & Thumb Ergonomics:**
   - Minimum `44px` (`min-h-11`) tap target on every interactive button, chip, input, and tab.
   - Use **one primary filled CTA** per view; keep secondary actions outlined/ghost and destructive actions clearly separated.
   - Use iOS-style **segmented controls** for mutually exclusive views (`Requested` / `Active` / `Checked Out`), horizontal **filter chips** for quick filtering, and **bottom sheets / centered dialogs** with clear Escape/Cancel paths.
   - Give every control active press feedback (`active:scale-[0.98]`), visible `focus-visible` rings, loading spinners (prevent double-taps), and proper ARIA roles/labels.
4. **User Psychology & Progressive Disclosure:**
   - Keep list cards scannable (Avatar + Name + Room/Bed + single Status pill). Move detailed KYC docs, addresses, and secondary actions into the profile/detail sheet.
   - Use status color **only** for meaning (green Paid, amber Pending, red Overdue, sky Partial — soft tinted backgrounds with high-contrast text).
   - Write crisp, calm microcopy (*"2 beds vacant"*, *"Room is full"*, *"No requests right now"*) — never raw technical errors.

---

## 7. Milestone Execution Order

1. **Milestone 1:** Project scaffold (Next.js App Router, TS strict, Tailwind, Light/Dark theme, Toast provider, PWA manifest, Security headers, `src/lib/env.ts` Zod env check).
2. **Milestone 2:** Database schema, Drizzle migrations, indexes, `src/lib/dates.ts` (IST + billing cycle helper), Auth guard (`requireOwner`).
3. **Milestone 3:** Owner Auth + First-time PG Name onboarding + Bottom Tabs shell + Settings (T&C plain formatted text, pricing, theme, QR/Share).
4. **Milestone 4:** Property Tab (Floors → Rooms → Beds CRUD with `FOR UPDATE` safety checks).
5. **Milestone 5:** Public 3-Step Tenant Registration + client-side image compression + presigned private uploads + Signature canvas/upload + Preview/Edit + Submit (`409` duplicate/full modals) + Resend email alert.
6. **Milestone 6:** Owner Tenants Tab (`Requested` / `Active` / `Checked Out`), scoped search, filters, Tenant Profile + private signed image viewer, transactional Accept/Reject/Checkout, payment status toggle & cron billing reset.
7. **Milestone 7:** Automated unit/integration tests, Playwright mobile E2E, security verification checklist (`05-TESTING-AND-SECURITY.md`).
