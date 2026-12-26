import { NextRequest, NextResponse } from "next/server";
import { requireEnv } from "@/lib/env";
import { handleApiError, AppError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";

const ALLOWED_AUTH_PREFIXES = [
  "get-session",
  "sign-in/social",
  "sign-out",
  "callback/",
  "error",
];

function isAllowedAuthPath(joinedPath: string): boolean {
  return ALLOWED_AUTH_PREFIXES.some(
    (prefix) => joinedPath === prefix || joinedPath.startsWith(prefix),
  );
}

function expireAuthCookies(req: NextRequest, resHeaders: Headers) {
  const rawCookie = req.headers.get("cookie") ?? "";
  if (!rawCookie) return;
  const isProd = process.env.NODE_ENV === "production";
  const seen = new Set<string>();
  for (const part of rawCookie.split(";")) {
    const name = part.split("=")[0]?.trim();
    if (!name || seen.has(name)) continue;
    if (/auth|session|neon|token|state|verifier|csrf/i.test(name)) {
      seen.add(name);
      resHeaders.append(
        "set-cookie",
        `${name}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax${
          isProd ? "; Secure" : ""
        }`,
      );
    }
  }
}

/**
 * Same-origin proxy to Neon Auth (Managed Better Auth).
 * - Restricts forwarded paths to required Google OAuth endpoints only.
 * - Rate limits auth requests per IP.
 * - Forces Google account chooser (`prompt=select_account`) on every sign-in.
 * - Explicitly expires all auth/session cookies on sign-out.
 */
async function proxyAuth(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  try {
    await enforceRateLimit({ req, bucket: "auth-proxy", limit: 30, windowSeconds: 60 });

    const { path } = await ctx.params;
    const joinedPath = path.join("/");
    if (!isAllowedAuthPath(joinedPath)) {
      throw new AppError("NOT_FOUND", "Auth endpoint not found.", 404);
    }

    const authBaseUrl = requireEnv("NEON_AUTH_BASE_URL").replace(/\/$/, "");
    const targetUrl = new URL(`${authBaseUrl}/${joinedPath}`);
    targetUrl.search = req.nextUrl.search;

    const headers = new Headers();
    const forwardHeaders = [
      "content-type",
      "accept",
      "cookie",
      "authorization",
      "origin",
      "referer",
      "user-agent",
    ];
    for (const name of forwardHeaders) {
      const val = req.headers.get(name);
      if (val) headers.set(name, val);
    }

    const hasBody = req.method !== "GET" && req.method !== "HEAD";
    let body: BodyInit | undefined = undefined;
    if (hasBody) {
      if (joinedPath === "sign-in/social") {
        const rawJson = (await req.json().catch(() => ({}))) as Record<string, unknown>;
        // Ask Better Auth / Neon Auth to prompt account selection
        body = JSON.stringify({
          ...rawJson,
          prompt: "select_account",
        });
        headers.set("content-type", "application/json");
      } else {
        body = await req.arrayBuffer();
      }
    }

    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body,
      redirect: "manual",
      cache: "no-store",
    });

    const resHeaders = new Headers();
    const copyHeaders = ["content-type", "location", "cache-control"];
    for (const name of copyHeaders) {
      const val = upstream.headers.get(name);
      if (val) resHeaders.set(name, val);
    }

    // Forward all Set-Cookie headers intact, stripping upstream Domain so cookies stay first-party
    const setCookies =
      typeof upstream.headers.getSetCookie === "function"
        ? upstream.headers.getSetCookie()
        : [];
    for (const cookie of setCookies) {
      const firstParty = cookie.replace(/;\s*domain=[^;]*/gi, "");
      resHeaders.append("set-cookie", firstParty);
    }

    // Force-clear all auth cookies on sign-out so zero stale tokens remain in browser
    if (joinedPath === "sign-out") {
      expireAuthCookies(req, resHeaders);
      resHeaders.set("cache-control", "no-store, max-age=0");
    }

    // Guarantee Google OAuth URL always includes prompt=select_account
    if (joinedPath === "sign-in/social" && upstream.ok) {
      const contentType = upstream.headers.get("content-type") ?? "";
      if (contentType.includes("application/json")) {
        const data = (await upstream.json().catch(() => null)) as {
          url?: string;
          [k: string]: unknown;
        } | null;
        if (data?.url && data.url.startsWith("https://accounts.google.com/")) {
          const googleUrl = new URL(data.url);
          googleUrl.searchParams.set("prompt", "select_account");
          data.url = googleUrl.toString();
        }
        return NextResponse.json(data, { status: upstream.status, headers: resHeaders });
      }
    }

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: resHeaders,
    });
  } catch (err) {
    return handleApiError(err, { route: "AUTH_PROXY" });
  }
}

export const GET = proxyAuth;
export const POST = proxyAuth;
export const PUT = proxyAuth;
export const DELETE = proxyAuth;
