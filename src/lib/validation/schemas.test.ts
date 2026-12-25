import { describe, expect, it } from "vitest";
import {
  indianMobileSchema,
  nameSchema,
  tenantApplicationSchema,
} from "./schemas";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";

const baseValidApp = {
  fullName: "K. Venkat Rao",
  fatherName: "Subba Rao",
  mobileNumber: "9876543210",
  email: "venkat@example.com",
  emergencyContact: "9123456789",
  joiningDate: "2026-12-25",
  dob: "2000-05-10",
  workingLocation: "HITEC City, Hyderabad",
  homeAddress: "12-3-45, Main Road, Vijayawada, AP",
  requestedRoomId: VALID_UUID,
  idProofType: "AADHAAR" as const,
  documents: [
    { docKind: "PHOTO" as const, storageKey: "stays/uploads/p1.jpg", mimeType: "image/jpeg" as const, sizeBytes: 120000 },
    { docKind: "ID_FRONT" as const, storageKey: "stays/uploads/f1.jpg", mimeType: "image/jpeg" as const, sizeBytes: 150000 },
    { docKind: "ID_BACK" as const, storageKey: "stays/uploads/b1.jpg", mimeType: "image/jpeg" as const, sizeBytes: 150000 },
    { docKind: "SIGNATURE" as const, storageKey: "stays/uploads/s1.png", mimeType: "image/png" as const, sizeBytes: 50000 },
  ],
  termsAccepted: true as const,
};

describe("validation schemas", () => {
  it("accepts valid Indian names with spaces, dots, hyphens, apostrophes", () => {
    expect(nameSchema.safeParse("Rama Rao").success).toBe(true);
    expect(nameSchema.safeParse("K. Venkat").success).toBe(true);
    expect(nameSchema.safeParse("D'Souza").success).toBe(true);
    expect(nameSchema.safeParse("Jean-Luc").success).toBe(true);
    expect(nameSchema.safeParse("Ravi123").success).toBe(false);
    expect(nameSchema.safeParse("Ravi@").success).toBe(false);
  });

  it("validates strictly 10-digit Indian mobile numbers", () => {
    expect(indianMobileSchema.safeParse("9876543210").success).toBe(true);
    expect(indianMobileSchema.safeParse("1234567890").success).toBe(false);
    expect(indianMobileSchema.safeParse("98765").success).toBe(false);
    expect(indianMobileSchema.safeParse("+919876543210").success).toBe(false);
  });

  it("accepts valid Aadhaar application with 4 docs", () => {
    expect(tenantApplicationSchema.safeParse(baseValidApp).success).toBe(true);
  });

  it("rejects identical emergency contact", () => {
    const res = tenantApplicationSchema.safeParse({
      ...baseValidApp,
      emergencyContact: baseValidApp.mobileNumber,
    });
    expect(res.success).toBe(false);
  });

  it("requires Aadhaar back image and forbids back image on PAN", () => {
    const missingBack = tenantApplicationSchema.safeParse({
      ...baseValidApp,
      documents: baseValidApp.documents.filter((d) => d.docKind !== "ID_BACK"),
    });
    expect(missingBack.success).toBe(false);

    const panWithBack = tenantApplicationSchema.safeParse({
      ...baseValidApp,
      idProofType: "PAN" as const,
    });
    expect(panWithBack.success).toBe(false);

    const panValid = tenantApplicationSchema.safeParse({
      ...baseValidApp,
      idProofType: "PAN" as const,
      documents: baseValidApp.documents.filter((d) => d.docKind !== "ID_BACK"),
    });
    expect(panValid.success).toBe(true);
  });
});
