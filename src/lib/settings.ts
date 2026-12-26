import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { pgSettings, type PgSettingsRow } from "@/db/schema";

export function generateInviteToken(): string {
  return randomBytes(18).toString("base64url");
}

/**
 * Ensures the singleton `pg_settings` row (id=1) exists.
 * Safe against concurrent first requests via `onConflictDoNothing`.
 */
export async function ensureSettings(): Promise<PgSettingsRow> {
  const db = getDb();
  const [existing] = await db.select().from(pgSettings).where(eq(pgSettings.id, 1)).limit(1);
  if (existing) return existing;

  await db
    .insert(pgSettings)
    .values({
      id: 1,
      pgName: "",
      isInitialized: false,
      inviteToken: generateInviteToken(),
      termsAndConditions: [
        "1. Monthly rent is due on the anniversary of your joining date.",
        "2. Keep rooms and common areas clean and respect quiet hours after 10:30 PM.",
        "3. Smoking, alcohol, and illegal substances are strictly prohibited inside the PG.",
        "4. Visitors are allowed only in common areas with prior owner permission.",
        "5. Please inform the owner in advance before vacating / checking out.",
      ].join("\n"),
      termsVersion: 1,
      acPricePerBed: 8500,
      nonAcPricePerBed: 6500,
      overdueGraceDays: 5,
    })
    .onConflictDoNothing();

  const [created] = await db.select().from(pgSettings).where(eq(pgSettings.id, 1)).limit(1);
  if (!created) {
    throw new Error("Failed to initialize PG settings.");
  }
  return created;
}

export async function rotateInviteToken(): Promise<PgSettingsRow> {
  const db = getDb();
  await ensureSettings();
  const [updated] = await db
    .update(pgSettings)
    .set({
      inviteToken: generateInviteToken(),
      updatedAt: new Date(),
    })
    .where(eq(pgSettings.id, 1))
    .returning();
  if (!updated) {
    throw new Error("Failed to regenerate invite token.");
  }
  return updated;
}

export function serializeSettings(row: PgSettingsRow) {
  return {
    pgName: row.pgName,
    isInitialized: row.isInitialized,
    hasBanner: Boolean(row.bannerStorageKey),
    inviteToken: row.inviteToken,
    termsAndConditions: row.termsAndConditions,
    termsVersion: row.termsVersion,
    acPricePerBed: row.acPricePerBed,
    nonAcPricePerBed: row.nonAcPricePerBed,
    overdueGraceDays: row.overdueGraceDays,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function okJson<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}
