import { NextRequest, NextResponse } from "next/server";
import { requireEnv } from "@/lib/env";

/**
 * Same-origin proxy to Neon Auth (Managed Better Auth).
 * Keeps auth cookies first-party on the app's own domain (no cross-site cookie issues).
 */
async function proxyAuth(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const authBaseUrl = requireEnv("NEON_AUTH_BASE_URL").replace(/\/$/, "");
  const targetUrl = new URL(`${authBaseUrl}/${path.join("/")}`);
  targetUrl.search = req.nextUrl.search;

  const headers = new Headers();
  const forwardHeaders = ["content-type", "accept", "cookie", "authorization", "origin", "referer", "user-agent"];
  for (const name of forwardHeaders) {
    const val = req.headers.get(name);
    if (val) headers.set(name, val);
  }

  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const body = hasBody ? await req.arrayBuffer() : undefined;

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

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: resHeaders,
  });
}

export const GET = proxyAuth;
export const POST = proxyAuth;
export const PUT = proxyAuth;
export const DELETE = proxyAuth;
