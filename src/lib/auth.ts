import { AppError } from "@/lib/errors";
import { requireEnv } from "@/lib/env";
import { enforceRateLimit } from "@/lib/rate-limit";

export interface AuthenticatedOwner {
  userId: string;
  email: string;
}

/**
 * Verifies a Neon Auth (Managed Better Auth) session against NEON_AUTH_URL
 * and enforces the single-owner allowlist (`OWNER_ALLOWED_EMAIL`) fail-closed.
 *
 * Every `/api/owner/*` route handler MUST call `requireOwner(req)` as line 1.
 */
export async function requireOwner(req: Request): Promise<AuthenticatedOwner> {
  await enforceRateLimit({ req, bucket: "owner-api", limit: 90, windowSeconds: 60 });
  const allowedEmail = requireEnv("OWNER_ALLOWED_EMAIL").trim().toLowerCase();
  const authBaseUrl = requireEnv("NEON_AUTH_BASE_URL").replace(/\/$/, "");

  const cookieHeader = req.headers.get("cookie") ?? "";
  const authHeader = req.headers.get("authorization") ?? "";

  if (!cookieHeader && !authHeader) {
    throw new AppError("UNAUTHORIZED", "Please sign in to continue.", 401);
  }

  let res: Response;
  try {
    res = await fetch(`${authBaseUrl}/get-session`, {
      method: "GET",
      headers: {
        ...(cookieHeader ? { cookie: cookieHeader } : {}),
        ...(authHeader ? { authorization: authHeader } : {}),
        accept: "application/json",
      },
      cache: "no-store",
    });
  } catch {
    throw new AppError(
      "UNAUTHORIZED",
      "Authentication service is temporarily unavailable.",
      401,
    );
  }

  if (!res.ok) {
    throw new AppError("UNAUTHORIZED", "Your session has expired. Please sign in again.", 401);
  }

  const payload = (await res.json().catch(() => null)) as {
    user?: { id?: string; email?: string; emailVerified?: boolean };
  } | null;

  const user = payload?.user;
  if (!user?.id || !user.email) {
    throw new AppError("UNAUTHORIZED", "Please sign in to continue.", 401);
  }

  if (!user.emailVerified) {
    throw new AppError("FORBIDDEN", "Your email address is not verified.", 403);
  }

  const email = user.email.trim().toLowerCase();
  if (email !== allowedEmail) {
    throw new AppError(
      "FORBIDDEN",
      "This account is not authorized to manage this PG.",
      403,
    );
  }

  return {
    userId: user.id,
    email,
  };
}
