# 03 — UI/UX Flows & Information Architecture

**Product:** Sri Venkateswara Men's PG  
**Design Target:** Mobile-first PWA (360px–430px primary, responsive up to desktop)  
**Theming:** Light & Dark mode toggle persisted in Settings (`prefers-color-scheme` as initial default)

---

## 1. Navigation Map

```mermaid
flowchart LR
    subgraph Public["Public (No Login)"]
        QR["QR Scan / Invite Link"] --> S1["Step 1: Details + Room"]
        S1 --> S2["Step 2: Photo, ID Proof & Signature"]
        S2 --> S3["Step 3: T&C + Checkbox"]
        S3 --> PV["Preview Screen"]
        PV -->|Edit| S1
        PV -->|Confirm Submit| OK["Submitted Confirmation"]
    end

    subgraph Owner["Owner (Firebase Google Sign-In)"]
        L["Login Screen"] -->|Non-allowlisted email| DENY["Unauthorized View"]
        L -->|First login| OB["Enter PG Name"]
        OB --> T["Bottom Tabs Shell"]
        L -->|Returning login| T
        T --> TAB1["Tenants Tab"]
        T --> TAB2["Property Tab"]
        T --> TAB3["Settings Tab"]
        TAB1 --> PROF["Tenant Profile Modal/Page"]
        T -.->|Header Icon| SH["QR / Share Sheet"]
    end
```

---

## 2. Owner Experience

### 2.1 Login & First-Time Setup
1. **Login Screen:** Clean card with PG branding placeholder + single **"Sign in with Google"** button.
2. **Unauthorized Gate:** If a non-allowlisted Google email signs in, show a clear notice (*"This account is not authorized to manage this PG."*) and a **Sign Out** button.
3. **First-Time Onboarding (Shown Once):** Single input for **PG Name** (pre-filled placeholder: `Sri Venkateswara Men's PG`) + **Continue** button. Saves `is_initialized = true`.
4. **Top Header (Persistent):**
   - Left: **PG Name** (truncated gracefully on small screens).
   - Right: **Share / QR icon button** (opens quick Invite Modal with QR preview, **Share Link** via OS Share sheet, and **Copy Link** fallback).

### 2.2 Bottom Tab 1: Tenants (Default Tab)
- **Top Sub-tabs (Segmented Control):** `Requested (count)` | `Active (count)` | `Checked Out (count)`
- **Search Bar:** Scoped strictly to the active sub-tab. Placeholder: *"Search name, room, or mobile..."*
- **Filter Button / Chips:** Collapsible filter drawer or horizontal chips:
  - Room Type: `All` | `AC` | `Non-AC`
  - Room Occupancy: `All` | `Vacant` | `Occupied` | `Full`
  - Payment Status (shown on `Active`): `All` | `Paid` | `Pending` | `Overdue` | `Partial`
- **Card Anatomy:**
  - `Requested` Card: Circular Avatar (photo or default silhouette) + Name + Mobile + Requested Room badge (`101 • AC`) + Submitted time + quick actions (**View**, **Accept**, **Reject**).
  - `Active` Card: Circular Avatar + Name + Room/Bed (`101 • Bed A • AC`) + Mobile + **Payment Status pill** (tap to quickly switch `Paid` / `Pending` / `Overdue` / `Partial`) + **Check Out** action inside menu/profile.
  - `Checked Out` Card: Circular Avatar + Name + Last Room + Join → Checkout date range + Mobile.
- **Tenant Profile Screen (on card tap):**
  - Hero header: Large Avatar + Full Name + Status badge + Assigned/Requested Room & Rent.
  - Personal Details section: Father's Name, Mobile (tap-to-call `tel:`), Email (`mailto:`), Emergency Contact (`tel:`), DOB, Joining Date, Working Location, Home Address.
  - Documents section (loaded via signed URLs with skeleton loader + tap-to-zoom lightbox):
    - Recent Photo
    - ID Proof (`Aadhaar`: Front & Back; `PAN` / `DL`: Single Image)
    - Signature
  - T&C Acceptance line: *"Accepted T&C v1 on <date/time>"*.
  - Sticky Bottom Actions:
    - If `REQUESTED`: **Reject** (confirm dialog, no reason input) | **Accept & Assign Bed** (modal showing rooms & vacant beds, pre-selecting tenant's requested room if available).
    - If `ACTIVE`: **Update Payment Status** | **Check Out Tenant** (confirm dialog: *"This will mark <Name> as checked out and free Bed <X> in Room <Y>."*).
    - If `CHECKED_OUT`: Read-only profile view.

### 2.3 Bottom Tab 2: Property
- Summary strip at top: `Total Floors` | `Total Rooms` | `Occupied / Total Beds` | `Vacant Beds`.
- Expandable **Floor accordions** (e.g., `Floor 1`, `Floor 2`) with **+ Add Floor** button.
- Inside each floor, **Room cards**:
  - Room Number (`101`), Type badge (`AC` / `Non-AC`), Effective Rent/Bed (`₹7,500/mo`).
  - Bed occupancy dots/chips (e.g., `Bed 1: Occupied`, `Bed 2: Vacant`).
  - **Edit** / **Delete** actions (with disabled/warning toast if trying to delete an occupied room or shrink below active tenants).
- **+ Add Room** bottom sheet: Floor selector, Room Number, `AC` / `Non-AC` toggle, Bed Count stepper (`1–10`), optional custom price override.

### 2.4 Bottom Tab 3: Settings
- **PG Profile:** Edit PG Name (updates header live).
- **Pricing Defaults:** Default Monthly Rent per Bed for **AC** and **Non-AC** rooms.
- **Terms & Conditions:** Multi-line editor (saves immediately with version bump). Shows character count and preview toggle.
- **Invite Link & QR Code:** Displays permanent link, embedded QR code, **Share via OS**, **Copy Link**, **Download QR PNG**, and **Regenerate Link** (danger confirm).
- **Appearance:** Light / Dark mode toggle.
- **Account:** Displays signed-in owner email + **Sign Out** button.

---

## 3. Public Tenant Registration Experience (`/apply/[inviteToken]`)

- **Header:** PG Name + Step Progress Bar (`Step 1 of 3`, `Step 2 of 3`, `Step 3 of 3` / `Preview`).
- **Draft Preservation:** Text fields (excluding sensitive ID images) stay in component state / optional `sessionStorage` so moving back/forward or tapping **Edit** never loses entered data.

### Step 1 — Personal & Stay Details
- Fields: Full Name, Father's Name, Mobile Number (`inputMode="numeric"`), Email ID (`type="email"`), Emergency Contact (`inputMode="numeric"`), Joining Date (defaults to today IST), Date of Birth, Working Location, Home Address.
- **Preferred Room Picker:** Grouped by Floor. Each room chip/card shows:
  - Room Number + `AC` / `Non-AC` + Monthly Rent per Bed
  - Status badge: `2 vacant` (selectable) or **`Full`** (greyed out, disabled).
- Inline validation on blur & on **Next**.

### Step 2 — Photos, ID Proof & Signature
- **Recent Photo:** Tap to take selfie/photo (`capture="user"`) or choose from gallery (`image/jpeg,image/png`). Shows compression spinner + thumbnail preview + **Retake/Replace**.
- **ID Proof Type:** Radio/segmented selector (`Aadhaar` | `PAN` | `Driving License`).
  - `Aadhaar` renders **2 upload slots:** *Aadhaar Front* + *Aadhaar Back*.
  - `PAN` or `Driving License` renders **1 upload slot:** *ID Card Front*.
- **Signature:** Tab toggle inside box: **`Draw Signature`** (smooth touch canvas + Clear button) | **`Upload Image`** (JPG/PNG preview).
- Files upload immediately to private storage via presigned URL *after* client-side compression, showing upload progress bar per slot.

### Step 3 — Terms & Conditions
- Scrollable readable card displaying the PG's current Terms & Conditions.
- Mandatory checkbox: *"I have read and agree to the PG Terms & Conditions."*
- Primary CTA: **Preview Application** (disabled until checkbox is ticked).

### Preview & Edit Screen
- Read-only summary of all Step 1 data, selected Room, Step 2 images (Recent Photo, ID Proof image(s), Signature), and T&C acceptance status.
- Two buttons:
  - **Edit Details** (secondary) — jumps back to Step 1 or Step 2; user must pass validation and return to Preview to submit (cannot submit directly from Edit mode).
  - **Confirm & Submit** (primary) — triggers final server submission.
- **Duplicate Mobile Popup (Modal):** If server returns `409 Conflict`, display a modal: *"A tenant with this mobile number already exists. Please contact the PG owner if you need help."* with an **Edit Mobile Number** button that jumps back to Step 1.
- **Room Just Filled Popup:** If the selected room filled up before submission, prompt user to pick another available room in Step 1.
- **Success Screen:** Checkmark, summary reference ID, submitted date, and note: *"Your application has been sent to Sri Venkateswara Men's PG for approval."*

---

## 4. Key Edge & Empty States
- **Invalid/Regenerated Invite Token:** Clear error page (*"This invite link is no longer active. Please scan the latest QR code at the PG."*).
- **No Rooms Configured Yet:** Public form shows *"Property rooms are currently being updated. Please contact the PG owner."*
- **No Search/Filter Results:** Clean empty state with **"Clear Filters"** button.
- **All Rooms Full:** Public form disables room selection and displays *"All beds are currently occupied. Please contact the PG owner."*
- **Offline / Slow Network:** Toast feedback + retry button on image upload failures (without wiping already uploaded slots).
