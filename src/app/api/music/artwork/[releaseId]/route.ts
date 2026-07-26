import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const releasePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ releaseId: string }> },
) {
  const { releaseId } = await context.params;
  if (!releasePattern.test(releaseId)) return new NextResponse("Invalid release id.", { status: 400 });

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    const response = await fetch(`https://coverartarchive.org/release/${encodeURIComponent(releaseId)}/front-250`, {
      headers: {
        Accept: "image/avif,image/webp,image/png,image/jpeg,*/*",
        "User-Agent": "Echo89/0.2 (local-first music player hackathon demo)",
      },
      redirect: "follow",
      signal: controller.signal,
      next: { revalidate: 60 * 60 * 24 * 7 },
    });
    clearTimeout(timeout);
    const contentType = response.headers.get("content-type") ?? "";
    if (!response.ok || !contentType.startsWith("image/")) return new NextResponse("Artwork unavailable.", { status: 404 });
    return new NextResponse(response.body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000",
      },
    });
  } catch {
    return new NextResponse("Artwork unavailable.", { status: 502 });
  }
}
