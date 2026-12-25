# 05 — Testing Strategy & Security Verification

**Product:** Sri Venkateswara Men's PG  
**Sensitivity Level:** **High** (stores Aadhaar/PAN/Driving License images, selfies, signatures, phone numbers, home addresses)

---

## 1. Security Threat Model & Mandatory Controls

| Threat | Risk | Mandatory Mitigation |
|--------|------|----------------------|
| **Unauthorized Owner Access** | Any Google user signs in and reads tenant KYC data | Every `/api/owner/*` handler verifies Firebase ID token signature (`firebase-admin`) **and** checks `decoded.email.toLowerCase() === OWNER_ALLOWED_EMAIL.toLowerCase()` + `email_verified === true`. |
| **Exposed KYC Images** | Public bucket URLs leaking Aadhaar/PAN/signatures | Bucket is **100% private**. Images are read exclusively via **short-lived presigned GET URLs** (5-minute TTL) generated only after owner auth passes. |
| **Public QR Link Spam / DoS** | Anyone with the QR code spams fake submissions or huge uploads | Rate limit `/api/public/*` by IP (sliding window). Require valid `invite_token` (regenerable in Settings). Presign endpoint strictly allows `image/jpeg` or `image/png` and caps object size at **10 MB**. |
| **Phone Number Enumeration** | Attacker probes which tenants stay at the PG via duplicate check | Duplicate check runs **only on final submission** (never on live typing). Returns a generic conflict message without leaking tenant name/room. |
| **Double-Booking a Bed** | Two concurrent approvals assign the same bed | `POST /api/owner/tenants/:id/accept` runs inside a **DB transaction** backed by partial unique index `idx_unique_active_bed`. |
| **Malicious File Upload** | Attacker uploads `.html`/`.svg`/`.exe` disguised as `.jpg` | Reject SVG/HTML outright. Allow only `image/jpeg` and `image/png`. Client re-encodes via compression; server validates content-type + file magic bytes before linking document. |
| **XSS / Injection** | Script injection via tenant name, address, or T&C text | Parameterized SQL via Drizzle ORM only. React auto-escaping; **never** render tenant text or T&C via `dangerouslySetInnerHTML` unless sanitized through a strict allowlist (prefer plain text/safe Markdown). |
| **CSRF / CORS Misuse** | Cross-origin requests abusing APIs | Owner APIs use `Authorization: Bearer <idToken>` header (immune to classic cookie CSRF). Strict CORS on R2/S3 bucket allowing only app origin. |
| **Secret Leakage** | Committing `.env` or Firebase private keys | `.gitignore` blocks `.env*` (except `.env.example`). Never prefix secrets with `NEXT_PUBLIC_`. |
| **Rate Limit Bypass on Serverless** | Public form flooded across Vercel cold starts | Use **Upstash Redis** (free tier) sliding-window rate limiter on `/api/public/*` returning `429 Too Many Requests` + `Retry-After`. |
| **Concurrent Race Conditions** | Two tenants claim same mobile or same last bed; owner double-taps Accept/Check Out; room shrunk during approval | `SELECT ... FOR UPDATE` row locks inside DB transactions + partial unique indexes (`idx_unique_live_mobile`, `idx_unique_active_bed`). Map Postgres `23505` cleanly to HTTP `409 Conflict`. Conditional `WHERE status = ...` guards prevent double-tap corruption. |
| **Missing HTTP Security Headers** | Clickjacking, MIME sniffing, XSS escalation | Set `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and strict `Content-Security-Policy` in `next.config.*`. |
| **Timing Attack on Cron Secret** | Brute-forcing `/api/cron/billing-reset` header | Compare `CRON_SECRET` using `crypto.timingSafeEqual`. |
| **PII in Logs** | Logging Aadhaar images, addresses, or signed URLs | Structured logging logs only `requestId`, `stay_id`, action, HTTP status, and error code. |
| **Unindexed DB / DoS Queries** | Slow queries locking serverless DB compute | Explicit indexes on all foreign keys, `status`, `payment_status`, `mobile_number`, and `pg_trgm` GIN indexes for scoped `ILIKE` search. |

### External Cloud Service Security Checklist
- **Neon Postgres:** Enforce SSL (`sslmode=require`), pooled connection string, least-privilege app role, never expose DB credentials to client.
- **Object Storage (Neon Object Storage / R2):** Public access **OFF**, scoped bucket-only API key (no account-wide admin keys), strict CORS allowing only `NEXT_PUBLIC_APP_URL` + localhost, encrypted at rest (default AES-256).
- **Resend:** Domain SPF/DKIM verified for production deliverability; HTML-escape all dynamic tenant text interpolated into alert emails.
- **Auth (Neon Auth / Firebase):** Production OAuth redirect URIs locked strictly to `NEXT_PUBLIC_APP_URL`; test Google credentials never used in production.

### Error UX & Toast Verification
- Verify every API error returns standard `{ error: { code, message, fieldErrors? } }` JSON (no raw SQL/stack traces).
- Verify owner **toasts** appear for success, error, warning, and `429` states.
- Verify **blocking modals** appear for Reject, Check Out, Regenerate Link, Delete Room, `DUPLICATE_MOBILE`, and `ROOM_FULL`.

### Privacy & Compliance Note (India — DPDP Act Mindset)
- Display a clear notice near the Aadhaar upload slot: *"Your ID proof is stored privately and visible only to the PG owner for verification."*
- Consider recommending tenants upload a **masked Aadhaar** (optional UX hint; does not block normal Aadhaar).
- When a `REQUESTED` application is rejected/deleted, immediately delete the associated storage objects as well as the DB rows.

---

## 2. Testing Strategy

### 2.1 Unit Tests (Vitest)
- **Validation schemas (`zod`):**
  - Names accept `Rama Rao`, `K. Venkat`, `D'Souza`, `Jean-Luc`; reject digits (`Ravi123`) and symbols (`Ravi@`).
  - Mobile accepts `9876543210`; rejects `1234567890`, `98765`, `+919876543210`, alphabetic chars.
  - Emergency contact rejected when identical to tenant mobile.
  - DOB rejects future dates; accepts any past date (no min age).
  - ID proof rules: `AADHAAR` requires both `front` and `back`; `PAN` and `DRIVING_LICENSE` require `front` only.
- **Billing cycle calculator (`computeCycleStart`):**
  - Normal mid-month join (`Jan 15` → resets `Feb 15`, `Mar 15`).
  - End-of-month clamping (`Jan 31` → `Feb 28` non-leap, `Feb 29` leap year, `Apr 30`).
  - Same-day join stays `PENDING` without resetting prematurely.
  - `PAID` → `PENDING` reset only when advancing into a new cycle.

### 2.2 Integration Tests (API + Postgres)
- Auth guard rejects missing token (`401`), invalid token (`401`), and wrong verified email (`403`).
- Duplicate mobile returns `409` for `REQUESTED` and `ACTIVE`, **allows** re-application for `CHECKED_OUT`.
- Concurrent `accept` requests targeting the same `bed_id`: exactly one succeeds (`200`), the other fails cleanly (`409`).
- Room delete / bed-count reduction blocked when active tenants occupy those beds.
- Checkout frees the bed immediately and makes the room selectable on `/api/public/apply/:inviteToken`.
- Reject/delete on `REQUESTED` removes DB record and issues storage object delete calls.
- Scoped search never leaks `ACTIVE` tenants when querying `REQUESTED` tab.

### 2.3 End-to-End Tests (Playwright — Mobile Viewport `390×844`)
1. First-time owner login → prompted for PG Name → saved → header shows PG Name.
2. Create Floor 1 → Room 101 (AC, 2 beds) & Room 102 (Non-AC, 1 bed) → set AC/Non-AC prices & T&C in Settings.
3. Copy invite link → open in incognito mobile viewport → submit Step 1 → Step 2 (photo, Aadhaar front+back, drawn signature) → Step 3 (checkbox disabled check, preview, edit preserves data, final submit).
4. Verify duplicate mobile popup on second attempt with same number.
5. Verify Resend mock/sandbox email payload contains tenant name, mobile, room, joining date.
6. Owner sees tenant in `Requested` → opens profile → confirms photo, IDs, signature load → clicks **Accept** and assigns Bed 1.
7. Room 102 reaches full capacity → public form displays Room 102 as **`Full`** and disabled.
8. Owner toggles payment status (`Paid` / `Pending` / `Overdue` / `Partial`) and filters by status/room type.
9. Owner checks out tenant → tenant moves to `Checked Out` tab → bed becomes vacant on public form → same mobile number can re-apply.
10. Dark/Light mode toggle persists across reload.

### 2.4 Real-Device Mobile PWA Verification
- **iOS Safari:** Upload a real high-res iPhone photo (>5 MB) → verify client compression succeeds and uploads cleanly without error.
- **Android Chrome:** Verify "Install App / Add to Home Screen" prompt, standalone launch, OS Share sheet opens WhatsApp, touch canvas signature draws smoothly without scrolling the page.

---

## 3. Release Gate Checklist (Before Go-Live)

- [ ] `OWNER_ALLOWED_EMAIL` verified with a **second Google account** (confirmed blocked).
- [ ] Direct unauthenticated GET to an R2/S3 object URL returns **403 Forbidden**.
- [ ] Expired signed URL returns **403 Forbidden**.
- [ ] Invalid/regenerated `invite_token` returns **404 / Inactive Link** page.
- [ ] Real Resend email received at owner inbox on test submission.
- [ ] Cron endpoint rejects requests without valid `CRON_SECRET`.
- [ ] Zero TypeScript errors, zero lint errors, production `next build` passes.
