# 01 — Product Requirements Document (PRD)

**Product:** Sri Venkateswara Men's PG — Self-Managed PG Web App (PWA)  
**Version:** 1.0 (MVP)  
**Date:** 2026-12-25  
**Status:** Draft for Review

---

## 1. Problem Statement & Goals

The owner of **Sri Venkateswara Men's PG** needs a simple, low-cost, mobile-first self-managed web application to:
1. Replace paper/WhatsApp tenant onboarding with a single **permanent QR code / invite link** leading to a validated 3-step registration form.
2. Digitally capture tenant personal details, KYC ID proof (Aadhaar / PAN / Driving License), recent photo, signature, and accepted PG Terms & Conditions.
3. Track rooms, floors, AC/Non-AC pricing, bed occupancy, tenant lifecycle (`Requested` → `Active` → `Checked Out`), and monthly payment status.
4. Receive instant email notification whenever a new tenant submits an application.

### Success Criteria (MVP)
- A new tenant can scan the PG QR code on a phone and submit a complete, validated application in under 3 minutes (even with high-res iPhone photos).
- The owner can log in with his single allowlisted Google email, review documents privately, approve/assign a bed or reject/delete a request, track payment status, and check out a tenant in 2 taps.
- Zero unauthorized access to tenant PII/KYC documents.
- Total monthly infrastructure cost stays on free/minimal tiers for single-PG scale (~20–200 beds).

---

## 2. User Personas

| Persona | Auth | Primary Device | Core Goals |
|---------|------|----------------|------------|
| **PG Owner** | Google Sign-In (Firebase), single allowlisted email | Mobile phone (primary), Desktop (occasional) | Configure property & T&C, share QR/invite link, approve/reject requests, assign beds, track payments, check out tenants. |
| **Prospective / New Tenant** | None (public invite link / QR code) | Mobile phone (Android / iOS) | Scan QR, fill 3-step form, upload photo/ID/signature, accept T&C, preview, edit if needed, submit. |

---

## 3. MVP Scope vs Non-Goals

### In Scope (MVP)
- Owner Google Sign-In (single allowlisted email).
- One-time first-login onboarding to set the PG name (displayed in top header, editable in Settings).
- Bottom navigation tabs for Owner: **Tenants**, **Property**, **Settings**.
- Permanent reusable Invite Link + downloadable/displayable **QR Code** + **OS Share** (Web Share API with Copy Link fallback).
- Public 3-step tenant onboarding form with T&C acceptance, full preview, edit-without-data-loss, and final submission.
- Duplicate mobile number check against `REQUESTED` and `ACTIVE` tenants (returning `CHECKED_OUT` tenants may re-apply).
- Email alert to owner via **Resend** on every new tenant submission.
- Property configuration: floors, rooms, AC/Non-AC type, bed count per room, AC/Non-AC price per bed.
- Tenant profile viewer with avatar (recent photo or default avatar), full details, private KYC images, and signature.
- Search bar scoped to the active sub-tab (`Requested`, `Active`, `Checked Out`) by **name**, **room number**, or **mobile number**.
- Filters: Payment Status (`Paid`, `Pending`, `Overdue`, `Partial`), Room Type (`AC`, `Non-AC`), Room Occupancy (`Vacant`, `Occupied`, `Full`).
- Tenant actions: Accept & assign bed (`Requested` → `Active`), Reject/Delete (`Requested` → removed), Toggle payment status (`Active`), Check out (`Active` → `Checked Out`, freeing bed).
- Monthly payment status auto-reset anchored to each tenant's `joining_date`.
- Settings: PG name, Terms & Conditions content, AC/Non-AC default rent prices, light/dark mode, link regeneration option.
- Installable mobile-first **PWA**.

### Out of Scope (Post-MVP / Future)
- Online payment gateway (UPI/Razorpay/Stripe) inside the app.
- Multi-PG / SaaS tenancy or multiple owner/warden roles.
- Tenant self-service portal (tenants do not log in).
- Automated WhatsApp/SMS reminders to tenants.
- Native Android Play Store build (architecture kept compatible via PWA / Capacitor later).
- Automated rent receipt PDF generation & accounting exports.
- Expense tracking, electricity meter billing, complaint/ticket management.

---

## 4. Functional Requirements

### 4.1 Authentication & First-Time Setup
- **FR-01:** Owner signs in via Firebase Google Sign-In.
- **FR-02:** Only the single email configured in `OWNER_ALLOWED_EMAIL` is authorized. Any other Google account sees an "Unauthorized account" message and cannot call owner APIs or view data.
- **FR-03:** On first successful login (when PG settings record is not initialized), prompt owner to enter **PG Name** (default suggestion: `Sri Venkateswara Men's PG`). After saving, subsequent logins go directly to the **Tenants** dashboard.
- **FR-04:** PG Name is always displayed in the top header and can be edited later in **Settings**.

### 4.2 Invite Link & QR Code
- **FR-05:** Owner can access the permanent invite link (e.g., `/apply/<invite_token>`) and a generated QR code from the Owner dashboard/header/settings.
- **FR-06:** Clicking **Share** invokes the OS native share sheet (`navigator.share`) for WhatsApp/SMS/etc. On unsupported browsers, it falls back to **Copy Link** with toast confirmation.
- **FR-07:** Owner can **Download / Print QR Code** (PNG/SVG) to display at the PG entrance.
- **FR-08:** Optional safety control in Settings: **Regenerate Invite Link** (invalidates old token if spammed).

### 4.3 Public Tenant Application (3 Steps + Preview)
- **FR-09 (Step 1 — Personal & Stay Details):**
  - Full Name *(mandatory)*
  - Father's Name *(mandatory)*
  - Mobile Number *(mandatory, 10-digit Indian)*
  - Email ID *(mandatory)*
  - Emergency Contact Number *(mandatory, 10-digit Indian, must differ from tenant mobile)*
  - Joining Date *(mandatory, defaults to today, user-editable)*
  - Date of Birth *(mandatory, no minimum age requirement)*
  - Working Location *(mandatory)*
  - Home Address *(mandatory)*
  - Preferred Floor & Room *(mandatory, selected from owner-configured rooms; rooms with 0 vacant beds show as `Full` and are disabled)*
- **FR-10 (Step 2 — Photos, ID Proof & Signature):**
  - Recent Photo *(mandatory, JPG/PNG, client-side compressed)*
  - ID Proof Type selector: `Aadhaar` | `PAN` | `Driving License` *(mandatory)*
    - If `Aadhaar`: **Front Image** AND **Back Image** are mandatory (2 files).
    - If `PAN` or `Driving License`: **1 Image** is mandatory.
  - Signature *(mandatory)* — user may either **draw on canvas** OR **upload an image**.
- **FR-11 (Step 3 — Terms & Conditions + Preview + Submit):**
  - Displays current PG **Terms & Conditions** configured by the owner.
  - Mandatory checkbox: *"I have read and agree to the PG Terms & Conditions."* Confirm/Preview cannot proceed until checked.
  - **Preview Screen:** Shows all entered fields, selected room, photo, ID proof image(s), signature, and T&C acceptance timestamp.
  - **Edit Action:** Returns to Step 1 or Step 2 with all form values and uploaded images preserved. Cannot confirm while editing; must pass validation and re-enter Preview to submit.
  - **Final Submit:** Runs server-side validation, checks duplicate mobile number against `REQUESTED` and `ACTIVE` stays, verifies selected room still has capacity, persists record, triggers Resend email notification to owner, and displays a confirmation screen.

### 4.4 Owner — Tenants Tab
- **FR-12:** Three sub-tabs / segmented filters: **`Requested`**, **`Active`**, **`Checked Out`**.
- **FR-13:** **Search bar** searches *only within the currently selected sub-tab* by tenant name, room number, or mobile number.
- **FR-14:** **Filter controls** allow filtering by:
  - Payment status (`All`, `Paid`, `Pending`, `Overdue`, `Partial`) — relevant on `Active`.
  - Room type (`All`, `AC`, `Non-AC`).
  - Room occupancy (`All`, `Vacant`, `Occupied`, `Full`).
- **FR-15:** Tenant card displays:
  - Avatar (uploaded recent photo, or default placeholder avatar if missing/failed to load).
  - Tenant Name, Room/Bed badge, Mobile Number.
  - On `Active`: **Payment Status** badge with quick toggle control.
  - On `Checked Out`: Checkout date & last room occupied.
- **FR-16:** Clicking any tenant card opens the **Tenant Profile** showing all submitted fields, joining date, assigned floor/room/bed, monthly rent (AC/Non-AC rate), payment status, recent photo, ID proof type & front/back image(s) (via private signed URLs), signature, and T&C accepted timestamp.
- **FR-17 (Requested Actions):**
  - **Accept:** Owner confirms/picks a specific vacant **Bed** in a room (defaults to tenant's requested room if still available). Transitions `REQUESTED` → `ACTIVE`, locks bed atomically, initializes payment status to `PENDING` (or owner's chosen initial status).
  - **Reject / Delete:** Deletes/removes the request **with no reason required**. Tenant may submit a fresh application later.
- **FR-18 (Active Actions):**
  - Toggle payment status among `PAID`, `PENDING`, `OVERDUE`, `PARTIAL`.
  - **Check Out:** Marks tenant `CHECKED_OUT`, records checkout timestamp, and **immediately frees the assigned bed** so it appears as available in the public QR form.
- **FR-19 (Checked Out Tab):** Lists all past checked-out tenants for reference (e.g., relocations, layoffs). Searchable by name, room, or mobile.

### 4.5 Owner — Property Tab
- **FR-20:** Configure **Floors** (e.g., Ground/Floor 1, Floor 2…).
- **FR-21:** Configure **Rooms** under each floor: room number/label, type (`AC` or `Non-AC`), and **bed count** (e.g., 1, 2, 3, 4 sharing).
- **FR-22:** Configure monthly **price per bed** for `AC` and `Non-AC` rooms (set globally in Settings, with optional per-room override if needed).
- **FR-23:** Display live occupancy per room (`Occupied / Total Beds`, e.g., `2/3 Occupied` or `Full`).
- **FR-24:** Prevent deleting a room or reducing bed count below currently `ACTIVE` tenants (show clear validation error).

### 4.6 Owner — Settings Tab
- **FR-25:** Edit **PG Name** (updates top header globally).
- **FR-26:** Edit **AC** and **Non-AC** monthly price per bed.
- **FR-27:** Edit **Terms & Conditions** text (shown live on Step 3 of the tenant application form).
- **FR-28:** Toggle **Light / Dark mode** (persisted in device/user preference).
- **FR-29:** Manage **Invite Link & QR Code** (preview, share, download, regenerate).

### 4.7 Notifications & Billing Cycle Auto-Reset
- **FR-30:** On every successful tenant application submission, send an email via **Resend** to `OWNER_ALLOWED_EMAIL` containing tenant name, mobile number, requested room, joining date, and a direct link to the `Requested` tab.
- **FR-31:** Payment status automatically resets each month on the tenant's **joining-date anniversary day** (e.g., joined Jan 15 → resets to `PENDING` on Feb 15, Mar 15, etc.; if joined on 29/30/31, clamped to the last day of shorter months).

---

## 5. Field Validation Matrix

| Field | Mandatory | Client & Server Validation Rule |
|-------|-----------|---------------------------------|
| Tenant Name | Yes | Letters (Unicode/Latin), spaces, `.`, `-`, `'` only. Trimmed, 2–100 chars. |
| Father's Name | Yes | Letters, spaces, `.`, `-`, `'` only. Trimmed, 2–100 chars. |
| Mobile Number | Yes | Digits only, strictly 10 digits matching Indian mobile prefix (`^[6-9]\d{9}$`). Unique across `REQUESTED` + `ACTIVE` stays. |
| Email ID | Yes | Standard RFC email format, lowercased, max 120 chars. |
| Emergency Contact | Yes | Digits only, `^[6-9]\d{9}$`, **must NOT equal** Tenant Mobile Number. |
| Joining Date | Yes | Valid `YYYY-MM-DD`. Defaults to today (IST `Asia/Kolkata`). |
| Date of Birth | Yes | Valid `YYYY-MM-DD`, must not be in the future. No minimum age restriction. |
| Working Location | Yes | Alphanumeric + spaces + standard punctuation (`, . - / # ( )`), 2–200 chars. |
| Home Address | Yes | Alphanumeric + spaces + standard punctuation (`, . - / # ( ) \n`), 5–500 chars. |
| Preferred Room | Yes | Must be a valid existing room with at least 1 vacant bed at submission time. |
| Recent Photo | Yes | `image/jpeg` or `image/png` (validated by MIME & magic bytes). Auto-compressed client-side; hard server cap 10 MB per uploaded file. |
| ID Proof Type | Yes | Enum: `AADHAAR`, `PAN`, `DRIVING_LICENSE`. |
| ID Proof Image(s) | Yes | 2 files (`front`, `back`) if `AADHAAR`; 1 file (`front`) if `PAN` or `DRIVING_LICENSE`. Same image rules. |
| Signature | Yes | Canvas PNG export or uploaded JPG/PNG. Must not be blank. |
| T&C Checkbox | Yes | Must be explicitly `true`; server stores `terms_accepted_at` + `terms_version`. |

---

## 6. Confirmed Decisions (Locked for MVP)

1. **Terms & Conditions format:** **Plain formatted text** edited in Settings. Renders cleanly on all phones without PDF download friction.
2. **Duplicate mobile check timing:** Performed **on final submission** (not live keystroke lookup) to prevent public phone-number enumeration, displaying a clear popup/modal: *"A tenant with this mobile number already exists."*
3. **Resend failure handling:** Email sending is non-blocking/best-effort — if Resend momentarily fails, the tenant's submission is **still saved** and the error is logged for observability.
4. **Overdue definition:** Manual toggle is always available; auto-reset moves `PAID` → `PENDING` on the monthly anniversary day, and marks `OVERDUE` after a **5-day grace period** (configurable later).
5. **Timezone:** All date defaults and billing cycle calculations use **`Asia/Kolkata` (IST)**.
6. **Tenant Rejection:** Rejecting a request **permanently deletes** the pending row and its uploaded storage objects (keeps storage clean and free; tenant may re-apply immediately).
7. **Owner UI Feedback:** Clear **toasts** for all owner actions/errors (save, accept, reject, checkout, payment toggle, copy link, network/API errors) and **confirmation/conflict modals** for destructive or race-condition actions.
