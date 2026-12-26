import {
  pgTable,
  serial,
  integer,
  text,
  boolean,
  uuid,
  date,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const pgSettings = pgTable("app_settings", {
  id: serial("id").primaryKey(),
  pgName: text("pg_name").notNull().default("Sri Venkateswara Men's PG"),
  isInitialized: boolean("is_initialized").notNull().default(false),
  bannerStorageKey: text("banner_storage_key"),
  inviteToken: text("invite_token").notNull().unique(),
  termsAndConditions: text("terms_and_conditions").notNull().default(""),
  termsVersion: integer("terms_version").notNull().default(1),
  acPricePerBed: integer("ac_price_per_bed").notNull().default(8500),
  nonAcPricePerBed: integer("non_ac_price_per_bed").notNull().default(6500),
  overdueGraceDays: integer("overdue_grace_days").notNull().default(5),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const floors = pgTable("floors", {
  id: uuid("id").defaultRandom().primaryKey(),
  floorNumber: integer("floor_number").notNull().unique(),
  label: text("label").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const rooms = pgTable(
  "rooms",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    floorId: uuid("floor_id")
      .notNull()
      .references(() => floors.id, { onDelete: "restrict" }),
    roomNumber: text("room_number").notNull().unique(),
    roomType: text("room_type", { enum: ["AC", "NON_AC"] }).notNull(),
    priceOverride: integer("price_override"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_rooms_floor").on(table.floorId)],
);

export const beds = pgTable(
  "beds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roomId: uuid("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    bedLabel: text("bed_label").notNull(),
    isActive: boolean("is_active").notNull().default(true),
  },
  (table) => [
    index("idx_beds_room").on(table.roomId),
    uniqueIndex("idx_unique_room_bed_label").on(table.roomId, table.bedLabel),
  ],
);

export const tenantStays = pgTable(
  "tenant_stays",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    status: text("status", {
      enum: ["REQUESTED", "ACTIVE", "CHECKED_OUT"],
    })
      .notNull()
      .default("REQUESTED"),
    fullName: text("full_name").notNull(),
    fatherName: text("father_name").notNull(),
    mobileNumber: text("mobile_number").notNull(),
    email: text("email").notNull(),
    emergencyContact: text("emergency_contact").notNull(),
    joiningDate: date("joining_date").notNull(),
    dob: date("dob").notNull(),
    workingLocation: text("working_location").notNull(),
    homeAddress: text("home_address").notNull(),
    idProofType: text("id_proof_type", {
      enum: ["AADHAAR", "PAN", "DRIVING_LICENSE"],
    }).notNull(),
    requestedRoomId: uuid("requested_room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "restrict" }),
    assignedBedId: uuid("assigned_bed_id").references(() => beds.id, {
      onDelete: "restrict",
    }),
    monthlyRentSnapshot: integer("monthly_rent_snapshot"),
    paymentStatus: text("payment_status", {
      enum: ["PAID", "PENDING", "OVERDUE", "PARTIAL"],
    })
      .notNull()
      .default("PENDING"),
    currentCycleStart: date("current_cycle_start"),
    lastPaidCycleStart: date("last_paid_cycle_start"),
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }).notNull(),
    termsVersion: integer("terms_version").notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    checkedOutAt: timestamp("checked_out_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Prevent duplicate mobile numbers across REQUESTED and ACTIVE stays
    uniqueIndex("idx_unique_live_mobile")
      .on(table.mobileNumber)
      .where(sql`${table.status} IN ('REQUESTED', 'ACTIVE')`),
    // Prevent double-booking a bed across ACTIVE stays (race-condition guarantee)
    uniqueIndex("idx_unique_active_bed")
      .on(table.assignedBedId)
      .where(sql`${table.status} = 'ACTIVE' AND ${table.assignedBedId} IS NOT NULL`),
    // Foreign key & dashboard query indexes
    index("idx_stays_requested_room").on(table.requestedRoomId),
    index("idx_stays_assigned_bed").on(table.assignedBedId),
    index("idx_stays_status_created").on(table.status, table.createdAt),
    index("idx_stays_status_payment").on(table.status, table.paymentStatus),
    index("idx_stays_mobile").on(table.mobileNumber),
  ],
);

export const tenantDocuments = pgTable(
  "tenant_documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    stayId: uuid("stay_id")
      .notNull()
      .references(() => tenantStays.id, { onDelete: "cascade" }),
    docKind: text("doc_kind", {
      enum: ["PHOTO", "ID_FRONT", "ID_BACK", "SIGNATURE"],
    }).notNull(),
    storageKey: text("storage_key").notNull().unique(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_documents_stay").on(table.stayId),
    uniqueIndex("idx_unique_stay_doc_kind").on(table.stayId, table.docKind),
  ],
);

export type PgSettingsRow = typeof pgSettings.$inferSelect;
export type FloorRow = typeof floors.$inferSelect;
export type RoomRow = typeof rooms.$inferSelect;
export type BedRow = typeof beds.$inferSelect;
export type TenantStayRow = typeof tenantStays.$inferSelect;
export type TenantDocumentRow = typeof tenantDocuments.$inferSelect;
