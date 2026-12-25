import { describe, expect, it } from "vitest";
import {
  addDaysIso,
  computeCycleStart,
  evaluateBillingState,
  isValidIsoDate,
} from "./dates";

describe("dates & billing cycle logic (IST)", () => {
  it("validates ISO calendar dates accurately", () => {
    expect(isValidIsoDate("2026-12-25")).toBe(true);
    expect(isValidIsoDate("2024-02-29")).toBe(true);
    expect(isValidIsoDate("2026-02-29")).toBe(false);
    expect(isValidIsoDate("2026-13-01")).toBe(false);
    expect(isValidIsoDate("25-12-2026")).toBe(false);
  });

  it("computes normal mid-month cycles anchored to joining date", () => {
    expect(computeCycleStart("2026-01-15", "2026-01-15")).toBe("2026-01-15");
    expect(computeCycleStart("2026-01-15", "2026-02-14")).toBe("2026-01-15");
    expect(computeCycleStart("2026-01-15", "2026-02-15")).toBe("2026-02-15");
    expect(computeCycleStart("2026-01-15", "2026-03-01")).toBe("2026-02-15");
  });

  it("clamps 29/30/31 joining dates on shorter months (leap and non-leap)", () => {
    expect(computeCycleStart("2025-01-31", "2025-02-28")).toBe("2025-02-28");
    expect(computeCycleStart("2025-01-31", "2025-03-10")).toBe("2025-02-28");
    expect(computeCycleStart("2024-01-31", "2024-02-29")).toBe("2024-02-29");
    expect(computeCycleStart("2024-01-31", "2024-04-30")).toBe("2024-04-30");
  });

  it("returns joiningDate when joining date is in the future", () => {
    expect(computeCycleStart("2027-01-05", "2026-12-25")).toBe("2027-01-05");
  });

  it("resets PAID -> PENDING on new cycle and PENDING -> OVERDUE after grace days", () => {
    const newCycle = evaluateBillingState({
      joiningDate: "2026-01-15",
      todayIST: "2026-02-15",
      currentCycleStart: "2026-01-15",
      paymentStatus: "PAID",
      overdueGraceDays: 5,
    });
    expect(newCycle).toEqual({
      cycleStart: "2026-02-15",
      paymentStatus: "PENDING",
      changed: true,
    });

    const overdue = evaluateBillingState({
      joiningDate: "2026-01-15",
      todayIST: "2026-02-20",
      currentCycleStart: "2026-02-15",
      paymentStatus: "PENDING",
      overdueGraceDays: 5,
    });
    expect(overdue).toEqual({
      cycleStart: "2026-02-15",
      paymentStatus: "OVERDUE",
      changed: true,
    });

    const staysPaid = evaluateBillingState({
      joiningDate: "2026-01-15",
      todayIST: "2026-02-25",
      currentCycleStart: "2026-02-15",
      paymentStatus: "PAID",
      overdueGraceDays: 5,
    });
    expect(staysPaid).toEqual({
      cycleStart: "2026-02-15",
      paymentStatus: "PAID",
      changed: false,
    });
  });

  it("adds days across month/year boundaries cleanly", () => {
    expect(addDaysIso("2026-12-29", 5)).toBe("2027-01-03");
  });
});
