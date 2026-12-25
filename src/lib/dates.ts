export const IST_TIMEZONE = "Asia/Kolkata";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Returns today's calendar date in IST (Asia/Kolkata) as YYYY-MM-DD.
 */
export function getTodayIST(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(now);
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!DATE_RE.test(dateStr)) return false;
  const parts = dateStr.split("-").map(Number);
  const year = parts[0]!;
  const month = parts[1]!;
  const day = parts[2]!;
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
}

export function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

function formatDateParts(year: number, month1Based: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month1Based).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function addDaysIso(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split("-").map(Number) as [number, number, number];
  const d = new Date(Date.UTC(year, month - 1, day));
  d.setUTCDate(d.getUTCDate() + days);
  return formatDateParts(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/**
 * Computes the start date (YYYY-MM-DD) of the current monthly billing cycle
 * anchored to the tenant's joining_date day-of-month.
 * Clamps 29/30/31 to the last day of shorter months (e.g., Feb 28/29).
 */
export function computeCycleStart(joiningDate: string, todayIST: string): string {
  if (!isValidIsoDate(joiningDate)) {
    throw new Error(`Invalid joiningDate: ${joiningDate}`);
  }
  if (!isValidIsoDate(todayIST)) {
    throw new Error(`Invalid todayIST: ${todayIST}`);
  }

  // If tenant hasn't started yet (future joining date), cycle starts on joiningDate.
  if (todayIST < joiningDate) {
    return joiningDate;
  }

  const anchorDay = Number(joiningDate.split("-")[2]);
  const [tYear, tMonth, tDay] = todayIST.split("-").map(Number) as [number, number, number];

  const thisMonthClamped = Math.min(anchorDay, daysInMonth(tYear, tMonth));
  if (tDay >= thisMonthClamped) {
    return formatDateParts(tYear, tMonth, thisMonthClamped);
  }

  const prevMonth = tMonth === 1 ? 12 : tMonth - 1;
  const prevYear = tMonth === 1 ? tYear - 1 : tYear;
  const prevMonthClamped = Math.min(anchorDay, daysInMonth(prevYear, prevMonth));
  return formatDateParts(prevYear, prevMonth, prevMonthClamped);
}

export type PaymentStatus = "PAID" | "PENDING" | "OVERDUE" | "PARTIAL";

/**
 * Deterministic payment status evaluation for an active tenant.
 * - Moves PAID / PARTIAL -> PENDING when entering a new billing cycle.
 * - Moves PENDING -> OVERDUE after `overdueGraceDays` (default: 5).
 */
export function evaluateBillingState(input: {
  joiningDate: string;
  todayIST: string;
  currentCycleStart: string | null;
  paymentStatus: PaymentStatus;
  overdueGraceDays?: number;
}): {
  cycleStart: string;
  paymentStatus: PaymentStatus;
  changed: boolean;
} {
  const graceDays = input.overdueGraceDays ?? 5;
  const computed = computeCycleStart(input.joiningDate, input.todayIST);

  let nextStatus: PaymentStatus = input.paymentStatus;
  let changed = false;

  if (!input.currentCycleStart || input.currentCycleStart < computed) {
    changed = true;
    if (nextStatus === "PAID" || nextStatus === "PARTIAL") {
      nextStatus = "PENDING";
    }
  }

  if (nextStatus === "PENDING") {
    const overdueDate = addDaysIso(computed, graceDays);
    if (input.todayIST >= overdueDate) {
      nextStatus = "OVERDUE";
      changed = true;
    }
  }

  return {
    cycleStart: computed,
    paymentStatus: nextStatus,
    changed,
  };
}
