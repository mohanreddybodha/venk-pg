import { AppError } from "@/lib/errors";

interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

// Local-dev / fallback in-memory bucket (serverless cold starts reset this).
// In production, set UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN.
const memoryHits = new Map<string, number[]>();

export function getClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]?.trim() || "unknown";
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function checkRateLimit(input: {
  key: string;
  limit: number;
  windowSeconds: number;
}): Promise<RateLimitResult> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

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
        const count = payload[0]?.result ?? 1;
        return {
          allowed: count <= input.limit,
          retryAfterSeconds: input.windowSeconds,
        };
      }
    } catch {
      // Fall through to in-memory limiter if Upstash temporarily unreachable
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
}) {
  const ip = getClientIp(input.req);
  const result = await checkRateLimit({
    key: `${input.bucket}:${ip}`,
    limit: input.limit,
    windowSeconds: input.windowSeconds,
  });
  if (!result.allowed) {
    throw new AppError(
      "RATE_LIMITED",
      `Too many requests. Please wait ${result.retryAfterSeconds} seconds and try again.`,
      429,
    );
  }
}
