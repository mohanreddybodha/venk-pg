import { z } from "zod";
import { getTodayIST, isValidIsoDate } from "@/lib/dates";

/**
 * Letters (Latin + common Indic/Unicode letters), spaces, dots, hyphens, apostrophes.
 */
const NAME_RE = /^[\p{L}\s.'-]+$/u;
const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;

export const nameSchema = z
  .string()
  .trim()
  .min(2, "Must be at least 2 characters.")
  .max(100, "Must be at most 100 characters.")
  .regex(NAME_RE, "Only letters, spaces, dots, hyphens, and apostrophes are allowed.");

export const indianMobileSchema = z
  .string()
  .trim()
  .regex(INDIAN_MOBILE_RE, "Enter a valid 10-digit Indian mobile number.");

export const isoDateSchema = z
  .string()
  .trim()
  .refine(isValidIsoDate, "Enter a valid date (YYYY-MM-DD).");

export const idProofTypeSchema = z.enum(["AADHAAR", "PAN", "DRIVING_LICENSE"]);
export const docKindSchema = z.enum(["PHOTO", "ID_FRONT", "ID_BACK", "SIGNATURE"]);
export const roomTypeSchema = z.enum(["AC", "NON_AC"]);
export const paymentStatusSchema = z.enum(["PAID", "PENDING", "OVERDUE", "PARTIAL"]);
export const stayStatusSchema = z.enum(["REQUESTED", "ACTIVE", "CHECKED_OUT"]);

export const tenantDocInputSchema = z.object({
  docKind: docKindSchema,
  storageKey: z.string().trim().min(5).max(300),
  mimeType: z.enum(["image/jpeg", "image/png"]),
  sizeBytes: z.number().int().positive().max(10 * 1024 * 1024),
});

export const tenantApplicationSchema = z
  .object({
    fullName: nameSchema,
    fatherName: nameSchema,
    mobileNumber: indianMobileSchema,
    email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(120),
    emergencyContact: indianMobileSchema,
    joiningDate: isoDateSchema,
    dob: isoDateSchema.refine(
      (d) => d <= getTodayIST(),
      "Date of birth cannot be in the future.",
    ),
    workingLocation: z
      .string()
      .trim()
      .min(2, "Enter your working location.")
      .max(200, "Working location is too long."),
    homeAddress: z
      .string()
      .trim()
      .min(5, "Enter your complete home address.")
      .max(500, "Home address is too long."),
    requestedRoomId: z.string().uuid("Please select a valid room."),
    idProofType: idProofTypeSchema,
    documents: z.array(tenantDocInputSchema).min(3).max(4),
    termsAccepted: z.literal(true, {
      message: "You must accept the PG Terms & Conditions to submit.",
    }),
    // Anti-bot fields (optional for backwards compatibility with cached clients)
    website: z.string().max(200).optional(),
    formOpenedAt: z.number().int().positive().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mobileNumber === data.emergencyContact) {
      ctx.addIssue({
        code: "custom",
        path: ["emergencyContact"],
        message: "Emergency contact must be different from your mobile number.",
      });
    }

    const kinds = new Set(data.documents.map((d) => d.docKind));
    if (kinds.size !== data.documents.length) {
      ctx.addIssue({
        code: "custom",
        path: ["documents"],
        message: "Duplicate document slots are not allowed.",
      });
    }
    if (!kinds.has("PHOTO")) {
      ctx.addIssue({
        code: "custom",
        path: ["documents"],
        message: "Recent photo is required.",
      });
    }
    if (!kinds.has("ID_FRONT")) {
      ctx.addIssue({
        code: "custom",
        path: ["documents"],
        message: "ID proof front image is required.",
      });
    }
    if (data.idProofType === "AADHAAR" && !kinds.has("ID_BACK")) {
      ctx.addIssue({
        code: "custom",
        path: ["documents"],
        message: "Aadhaar back image is required.",
      });
    }
    if (data.idProofType !== "AADHAAR" && kinds.has("ID_BACK")) {
      ctx.addIssue({
        code: "custom",
        path: ["documents"],
        message: "Only one image is needed for PAN or Driving License.",
      });
    }
    if (!kinds.has("SIGNATURE")) {
      ctx.addIssue({
        code: "custom",
        path: ["documents"],
        message: "Signature is required.",
      });
    }
  });

export const ownerSettingsUpdateSchema = z.object({
  pgName: z.string().trim().min(2, "PG name is required.").max(80).optional(),
  termsAndConditions: z.string().trim().max(10000).optional(),
  acPricePerBed: z.number().int().min(0).max(200000).optional(),
  nonAcPricePerBed: z.number().int().min(0).max(200000).optional(),
  overdueGraceDays: z.number().int().min(0).max(30).optional(),
});

export const createFloorSchema = z.object({
  floorNumber: z.number().int().min(0).max(50),
  label: z.string().trim().min(1).max(40),
});

export const createRoomSchema = z.object({
  floorId: z.string().uuid(),
  roomNumber: z.string().trim().min(1).max(20),
  roomType: roomTypeSchema,
  bedCount: z.number().int().min(1).max(12),
  priceOverride: z.number().int().min(0).max(200000).nullable().optional(),
});

export const updateRoomSchema = z.object({
  roomNumber: z.string().trim().min(1, "Room number is required.").max(20).optional(),
  roomType: roomTypeSchema.optional(),
  bedCount: z.number().int().min(1).max(12).optional(),
  priceOverride: z.number().int().min(0).max(200000).nullable().optional(),
});

export const updateActiveTenantSchema = z
  .object({
    fullName: nameSchema.optional(),
    fatherName: nameSchema.optional(),
    mobileNumber: indianMobileSchema.optional(),
    email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(120).optional(),
    emergencyContact: indianMobileSchema.optional(),
    joiningDate: isoDateSchema.optional(),
    dob: isoDateSchema
      .refine((d) => d <= getTodayIST(), "Date of birth cannot be in the future.")
      .optional(),
    workingLocation: z.string().trim().min(2).max(200).optional(),
    homeAddress: z.string().trim().min(5).max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.mobileNumber &&
      data.emergencyContact &&
      data.mobileNumber === data.emergencyContact
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["emergencyContact"],
        message: "Emergency contact must be different from mobile number.",
      });
    }
  });

export const presignUploadSchema = z.object({
  inviteToken: z.string().trim().min(10).max(120),
  docKind: docKindSchema,
  mimeType: z.enum(["image/jpeg", "image/png"]),
  sizeBytes: z.number().int().positive().max(10 * 1024 * 1024),
});

export type TenantApplicationInput = z.infer<typeof tenantApplicationSchema>;
