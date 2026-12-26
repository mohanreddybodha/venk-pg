import { timingSafeEqual } from "crypto";
import { AppError } from "@/lib/errors";

interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

// Local-dev / fallback in-memory bucket (serverless cold starts reset this).
// In production on Vercel, Upstash Redis integration auto-injects KV_REST_API_URL / KV_REST_API_TOKEN.
// UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN are also supported.
const memoryHits = new Map<string, number[]>();

export function getClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]?.trim() || "unknown";
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

/**
 * Constant-time token comparison to avoid timing side-channels.
 */
export function safeTokenEqual(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Rejects cross-origin POST requests from scripts/browsers when an Origin header is sent.
 */
export function assertSameOrigin(req: Request): void {
  const origin = req.headers.get("origin");
  if (!origin) return;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const requestHost = (
      req.headers.get("x-forwarded-host") ||
      req.headers.get("host") ||
      ""
    )
      .split(",")[0]
      ?.trim()
      .toLowerCase();
    if (requestHost && originHost !== requestHost) {
      throw new AppError("FORBIDDEN", "Cross-origin requests are not allowed.", 403);
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("FORBIDDEN", "Invalid request origin.", 403);
  }
}

export async function checkRateLimit(input: {
  key: string;
  limit: number;
  windowSeconds: number;
}): Promise<RateLimitResult> {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

  if (url && token) {
    try {
      const redisKey = `rl:${input.key}`;
      const res = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify([
          ["INCR", redisKey],
          ["EXPIRE", redisKey, input.windowSeconds, "NX"],
        ]),
        cache: "no-store",
      });
      if (res.ok) {
        const payload = (await res.json()) as Array<{ result?: number }>;
        const count = Number(payload[0]?.result ?? 1);
        return {
          allowed: count <= input.limit,
          retryAfterSeconds: input.windowSeconds,
        };
      }
    } catch {
      // Fall through to in-memory limiter if Redis is temporarily unreachable
    }
  }

  const now = Date.now();
  const cutoff = now - input.windowSeconds * 1000;
  const existing = (memoryHits.get(input.key) ?? []).filter((ts) => ts > cutoff);
  if (existing.length >= input.limit) {
    memoryHits.set(input.key, existing);
    return { allowed: false, retryAfterSeconds: input.windowSeconds };
  }
  existing.push(now);
  memoryHits.set(input.key, existing);
  return { allowed: true, retryAfterSeconds: 0 };
}

export async function enforceRateLimit(input: {
  req: Request;
  bucket: string;
  limit: number;
  windowSeconds: number;
  extraKey?: string;
}) {
  const ip = getClientIp(input.req);
  const key = input.extraKey
    ? `${input.bucket}:${ip}:${input.extraKey}`
    : `${input.bucket}:${ip}`;
  const result = await checkRateLimit({
    key,
    limit: input.limit,
    windowSeconds: input.windowSeconds,
  });
  if (!result.allowed) {
    throw new AppError(
      "RATE_LIMITED",
      `Too many requests. Please wait ${result.retryAfterSeconds} seconds and try again.`,
      429,
      undefined,
      { "Retry-After": String(result.retryAfterSeconds) },
    );
  }
}
