# 04 — Deployment & Operations Plan

**Target:** Minimum/free-tier cost for single-PG production traffic (~20–200 beds)  
**Primary Region:** `ap-south-1` / Mumbai (`bom1` on Vercel) for lowest latency in India.

---

## 1. Service Inventory & Cost Estimate (MVP)

| Service | Provider | Free Tier Allowance | Expected MVP Usage | Est. Cost |
|---------|----------|--------------------|--------------------|-----------|
| Frontend & API | **Vercel (Hobby)** | 100 GB bandwidth, serverless functions, SSL, CI/CD | Low (owner + occasional tenant signups) | **$0 / mo** |
| Database + Auth + Object Storage | **Neon Tech (Free — All-in-One)** | **1 GB Postgres**, **60,000 MAU Auth (Google OAuth)**, **5 GB S3-compatible Storage**, auto-wakes on request (no 7-day pause) | < 20 MB DB, 1 owner MAU, ~0.4–0.6 GB images | **$0 / mo** |
| Overflow Storage *(optional later)* | **Cloudflare R2 (Free)** | 10 GB storage, **$0 egress**, 1M Class A / 10M Class B ops | Drop-in swap via env vars if >5 GB | **$0 / mo** |
| Rate Limiting | **Upstash Redis (Free)** | Generous daily command quota for serverless sliding-window limits | Public QR routes only | **$0 / mo** |
| Email Alerts | **Resend (Free)** | 3,000 emails/mo (100/day) | ~5–50 signup alerts/mo | **$0 / mo** |
| Domain (optional) | Vercel subdomain (`*.vercel.app`) | Included | Custom domain optional (~₹800/yr) | **$0 / mo** |

> **Total Estimated Monthly Cost (MVP):** **$0 / month** on free tiers.  
> **Why Neon beats Supabase here:** Supabase Free pauses the entire project after **7 days of inactivity** (which would break your public PG QR form if quiet for a week) and gives smaller DB/Storage quotas (500 MB / 1 GB vs Neon's 1 GB / 5 GB).  
> **Watchout:** Vercel Hobby allows **1 cron job/day**. If you later swap storage to Cloudflare R2, R2 asks for a card on file for verification even within the 10 GB free tier (set a $1 budget alert).

---

## 2. Environment Variables

All secrets live in **Vercel Project Environment Variables** (never committed to Git). Maintain a `.env.example` in the repo with empty keys.

| Variable | Scope | Purpose |
|----------|-------|---------|
| `DATABASE_URL` | Server | PostgreSQL connection string (Neon pooled URL or Supabase). |
| `OWNER_ALLOWED_EMAIL` | Server | Single exact lowercase email allowed to access owner APIs. |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Client | Firebase web app config (public identifier). |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Client | Firebase Auth domain (`<project>.firebaseapp.com`). |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Client | Firebase project ID. |
| `FIREBASE_ADMIN_CLIENT_EMAIL` | Server | Service account email for `firebase-admin` token verification. |
| `FIREBASE_ADMIN_PRIVATE_KEY` | Server | Service account private key (newlines escaped `\n`). |
| `STORAGE_ENDPOINT` | Server | Cloudflare R2 endpoint (`https://<account>.r2.cloudflarestorage.com`) or blank for AWS S3. |
| `STORAGE_REGION` | Server | `auto` (R2) or e.g. `ap-south-1` (AWS S3). |
| `STORAGE_BUCKET` | Server | Private bucket name (public access **disabled**). |
| `STORAGE_ACCESS_KEY_ID` | Server | Scoped read/write bucket access key. |
| `STORAGE_SECRET_ACCESS_KEY` | Server | Scoped bucket secret key. |
| `RESEND_API_KEY` | Server | Resend API key for owner email notifications. |
| `RESEND_FROM_EMAIL` | Server | Verified sender (or Resend onboarding sender for initial tests). |
| `CRON_SECRET` | Server | Random 32-byte token authorizing `/api/cron/billing-reset`. |
| `NEXT_PUBLIC_APP_URL` | Client/Server | Canonical app URL (`https://your-app.vercel.app`) for QR/invite links. |

---

## 3. Initial Provisioning Checklist

1. **Firebase Project:**
   - Enable **Authentication → Sign-in method → Google**.
   - Add Vercel domain (and `localhost`) to **Authorized domains**.
   - Generate a Service Account key for `firebase-admin`.
2. **PostgreSQL (Neon Tech or Supabase):**
   - Create database in **ap-south-1 / Singapore** (closest available free region).
   - Run Drizzle schema migrations (`drizzle-kit push` / `migrate`).
3. **Cloudflare R2 (or AWS S3):**
   - Create a **private** bucket (e.g., `venk-pg-kyc-prod`).
   - Confirm **Public access is OFF**.
   - Configure **CORS policy** allowing `PUT` and `GET` strictly from `NEXT_PUBLIC_APP_URL` and `http://localhost:3000`.
   - Create scoped API token with `Object Read & Write` on this bucket only.
4. **Resend:**
   - Create API key.
   - Verify sending domain (or during testing, use `onboarding@resend.dev` to send only to your own Resend account email).
5. **Vercel:**
   - Connect Git repository (`main` → Production, PRs → Preview).
   - Set region to `bom1` (Mumbai) if configurable, configure all env vars, deploy.
   - Configure daily Cron (`vercel.json`) hitting `/api/cron/billing-reset` with `CRON_SECRET`.

---

## 4. CI/CD, Backups & Rollback

- **Branch Strategy:** `main` (production) + short-lived feature branches with Vercel Preview Deployments.
- **Pre-deploy Checks:** `tsc --noEmit`, ESLint, `next build`, and automated unit/integration tests.
- **Database Backups:** Neon/Supabase automated point-in-time recovery (check retention on free tier) + optional monthly manual `pg_dump` export to owner's offline backup.
- **Rollback:** Instant rollback to any prior Vercel deployment from the dashboard. Database migrations must be **additive/backward-compatible** (never drop columns in the same release as code changes).
- **Observability:** Structured JSON logs on Vercel Runtime Logs for submission errors, duplicate mobile conflicts, Resend failures, and auth denials (never log PII, raw Aadhaar numbers, or signed URLs).
