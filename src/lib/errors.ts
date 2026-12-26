import { NextResponse } from "next/server";
import { ZodError } from "zod";

export type ErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "VALIDATION_ERROR"
  | "DUPLICATE_MOBILE"
  | "ROOM_FULL"
  | "BED_ALREADY_OCCUPIED"
  | "ROOM_HAS_ACTIVE_TENANTS"
  | "INVALID_STATE_TRANSITION"
  | "INVITE_INVALID"
  | "NOT_FOUND"
  | "RATE_LIMITED"
  | "UPLOAD_INVALID"
  | "INTERNAL_ERROR";

export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    fieldErrors?: Record<string, string>;
  };
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly fieldErrors?: Record<string, string>;
  readonly headers?: HeadersInit;

  constructor(
    code: ErrorCode,
    message: string,
    status: number,
    fieldErrors?: Record<string, string>,
    headers?: HeadersInit,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.headers = headers;
  }
}

export function jsonError(
  code: ErrorCode,
  message: string,
  status: number,
  fieldErrors?: Record<string, string>,
  headers?: HeadersInit,
): NextResponse<ApiErrorBody> {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(fieldErrors ? { fieldErrors } : {}),
      },
    },
    { status, headers },
  );
}

/**
 * Extracts a Postgres error code from either direct errors or Drizzle-wrapped causes.
 */
export function getPgErrorCode(err: unknown): { code?: string; constraint?: string } {
  if (!err || typeof err !== "object") return {};
  const record = err as { code?: unknown; constraint?: unknown; cause?: unknown };
  if (typeof record.code === "string") {
    return {
      code: record.code,
      constraint: typeof record.constraint === "string" ? record.constraint : undefined,
    };
  }
  if (record.cause) {
    return getPgErrorCode(record.cause);
  }
  return {};
}

export function zodFieldErrors(err: ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join(".") || "_form";
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}

/**
 * Centralized API error handler. Never leaks stack traces, SQL, or PII.
 */
export function handleApiError(err: unknown, context?: { requestId?: string; route?: string }) {
  if (err instanceof AppError) {
    return jsonError(err.code, err.message, err.status, err.fieldErrors, err.headers);
  }

  if (err instanceof ZodError) {
    return jsonError(
      "VALIDATION_ERROR",
      "Please check the highlighted fields and try again.",
      400,
      zodFieldErrors(err),
    );
  }

  const pg = getPgErrorCode(err);
  if (pg.code === "23505") {
    if (pg.constraint?.includes("live_mobile")) {
      return jsonError(
        "DUPLICATE_MOBILE",
        "A tenant with this mobile number already exists.",
        409,
      );
    }
    if (pg.constraint?.includes("active_bed")) {
      return jsonError(
        "BED_ALREADY_OCCUPIED",
        "This bed is already occupied by an active tenant.",
        409,
      );
    }
    return jsonError("INVALID_STATE_TRANSITION", "A conflicting record already exists.", 409);
  }

  // Structured, PII-free server log
  console.error(
    JSON.stringify({
      level: "error",
      requestId: context?.requestId ?? null,
      route: context?.route ?? null,
      code: "INTERNAL_ERROR",
      pgCode: pg.code ?? null,
      errorName: err instanceof Error ? err.name : typeof err,
    }),
  );

  return jsonError(
    "INTERNAL_ERROR",
    "Something went wrong. Please try again in a moment.",
    500,
  );
}
