import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

interface MusicBrainzRelease { id: string; title?: string; date?: string; }
interface MusicBrainzRecording {
  id: string;
  score?: number;
  title?: string;
  "artist-credit"?: Array<{ name?: string }>;
  releases?: MusicBrainzRelease[];
  "first-release-date"?: string;
}

const cache = new Map<string, { expiresAt: number; payload: unknown }>();
let nextAllowedRequest = 0;

function safeText(value: unknown, maxLength = 140): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, maxLength) : "";
}

function escapeLucene(value: string): string {
  return value.replace(/[+\-!(){}[\]^"~*?:\\/]|&&|\|\|/g, " ").replace(/\s+/g, " ").trim();
}

function firstYear(value?: string): number | undefined {
  const year = Number(value?.slice(0, 4));
  return Number.isInteger(year) && year > 1800 && year < 2200 ? year : undefined;
}

async function waitForRateLimit(): Promise<void> {
  const delay = Math.max(0, nextAllowedRequest - Date.now());
  if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
  nextAllowedRequest = Date.now() + 1050;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const title = safeText(body.title);
    const artist = safeText(body.artist);
    const album = safeText(body.album);
    if (!title || !artist || artist === "On this device") {
      return NextResponse.json({ error: "A title and artist are required for enrichment." }, { status: 400 });
    }

    const cacheKey = `${title.toLowerCase()}|${artist.toLowerCase()}|${album.toLowerCase()}`;
    const cached = cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return NextResponse.json(cached.payload);

    const clauses = [`recording:\"${escapeLucene(title)}\"`, `artist:\"${escapeLucene(artist)}\"`];
    if (album) clauses.push(`release:\"${escapeLucene(album)}\"`);
    const endpoint = new URL("https://musicbrainz.org/ws/2/recording/");
    endpoint.searchParams.set("query", clauses.join(" AND "));
    endpoint.searchParams.set("fmt", "json");
    endpoint.searchParams.set("limit", "5");

    await waitForRateLimit();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);
    const response = await fetch(endpoint, {
      headers: { "Accept": "application/json", "User-Agent": "Echo98/0.1 (local-first music player hackathon demo)" },
      signal: controller.signal,
      next: { revalidate: 60 * 60 },
    });
    clearTimeout(timeout);
    if (!response.ok) return NextResponse.json({ error: "Metadata service is unavailable." }, { status: 502 });

    const data = await response.json() as { recordings?: MusicBrainzRecording[] };
    const match = data.recordings?.find((recording) => Number(recording.score ?? 0) >= 88 && recording.id && recording.title);
    if (!match) return NextResponse.json({ match: null });

    const release = match.releases?.[0];
    const payload = {
      match: {
        title: match.title,
        artist: match["artist-credit"]?.map((credit) => credit.name).filter(Boolean).join(", ") || artist,
        album: release?.title || album || undefined,
        year: firstYear(release?.date || match["first-release-date"]),
        musicBrainzRecordingId: match.id,
        musicBrainzReleaseId: release?.id,
        artworkUrl: release?.id ? `https://coverartarchive.org/release/${encodeURIComponent(release.id)}/front-250` : undefined,
      },
    };
    cache.set(cacheKey, { payload, expiresAt: Date.now() + 1000 * 60 * 60 * 24 });
    return NextResponse.json(payload);
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    return NextResponse.json({ error: "Metadata enrichment failed." }, { status: 500 });
  }
}
