import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const ALLOWED_HOSTS = ["coverartarchive.org", "archive.org", "mzstatic.com"];
const MAX_BYTES = 5 * 1024 * 1024;
const CACHE_CONTROL = "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000";

function isAllowedHost(host: string): boolean {
  const lower = host.toLowerCase();
  return ALLOWED_HOSTS.some((allowed) => lower === allowed || lower.endsWith(`.${allowed}`));
}

function isPrivateHost(host: string): boolean {
  const lower = host.toLowerCase();
  if (lower === "localhost" || lower.endsWith(".localhost") || lower.endsWith(".internal")) return true;
  // IPv6 loopback / unique-local
  if (lower === "::1" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80")) return true;
  // IPv4 private / loopback / link-local ranges
  const m = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 127 || a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
  }
  return false;
}

function validateTarget(raw: string | null): URL | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (isPrivateHost(url.hostname)) return null;
  if (!isAllowedHost(url.hostname)) return null;
  return url;
}

export async function GET(request: NextRequest) {
  const initial = validateTarget(request.nextUrl.searchParams.get("src"));
  if (!initial) return new NextResponse("Invalid or disallowed artwork source.", { status: 400 });

  try {
    let target: URL = initial;
    let response: Response | null = null;
    // Follow up to a few validated hops (Cover Art Archive 307s to archive.org, which 302s again).
    for (let hop = 0; hop <= 4; hop += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8_000);
      response = await fetch(target, {
        headers: {
          Accept: "image/avif,image/webp,image/png,image/jpeg,*/*",
          "User-Agent": "Echo89/0.2 (local-first music player hackathon demo)",
        },
        redirect: "manual",
        signal: controller.signal,
        next: { revalidate: 60 * 60 * 24 * 7 },
      });
      clearTimeout(timeout);

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        const nextTarget = validateTarget(location);
        if (!nextTarget) return new NextResponse("Artwork redirect not allowed.", { status: 400 });
        target = nextTarget;
        continue;
      }
      break;
    }

    return finalize(response!);
  } catch {
    return new NextResponse("Artwork unavailable.", { status: 502 });
  }
}

async function finalize(response: Response): Promise<NextResponse> {
  if (!response.ok || !response.body) return new NextResponse("Artwork unavailable.", { status: response.status === 404 ? 404 : 502 });

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.startsWith("image/")) return new NextResponse("Artwork unavailable.", { status: 404 });

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_BYTES) return new NextResponse("Artwork too large.", { status: 502 });
      chunks.push(value);
    }
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": CACHE_CONTROL,
    },
  });
}
