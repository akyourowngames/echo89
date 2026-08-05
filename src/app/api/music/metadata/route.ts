import { NextRequest, NextResponse } from "next/server";
import { resolveArtworkSources } from "@/lib/artwork";

export const runtime = "nodejs";

interface MusicBrainzRelease {
  id: string;
  title?: string;
  date?: string;
  "cover-art-archive"?: { artwork?: boolean; front?: boolean; back?: boolean; count?: number };
}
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

function filenameHypothesisQuery(title: string): string {
  const words = escapeLucene(title).split(" ").filter(Boolean);
  if (words.length < 3) return escapeLucene(title);
  const splits = Array.from({ length: Math.min(3, words.length - 1) }, (_, index) => index + 1);
  return splits.map((split) => {
    const possibleArtist = words.slice(0, split).join(" ");
    const possibleTitle = words.slice(split).join(" ");
    return `(recording:\"${possibleTitle}\" AND artist:\"${possibleArtist}\")`;
  }).join(" OR ");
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
    if (!title) {
      return NextResponse.json({ error: "A title is required for enrichment." }, { status: 400 });
    }

    const reliableArtist = artist && artist.toLowerCase() !== "on this device" ? artist : "";
    const cacheKey = `${title.toLowerCase()}|${reliableArtist.toLowerCase()}|${album.toLowerCase()}`;
    const cached = cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return NextResponse.json(cached.payload);

    const clauses = reliableArtist
      ? [`recording:\"${escapeLucene(title)}\"`, `artist:\"${escapeLucene(reliableArtist)}\"`]
      : [filenameHypothesisQuery(title)];
    if (album && reliableArtist) clauses.push(`release:\"${escapeLucene(album)}\"`);
    const endpoint = new URL("https://musicbrainz.org/ws/2/recording/");
    endpoint.searchParams.set("query", clauses.join(" AND "));
    endpoint.searchParams.set("fmt", "json");
    endpoint.searchParams.set("limit", "5");

    await waitForRateLimit();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);
    const response = await fetch(endpoint, {
      headers: { "Accept": "application/json", "User-Agent": "Echo89/0.2 (local-first music player hackathon demo)" },
      signal: controller.signal,
      next: { revalidate: 60 * 60 },
    });
    clearTimeout(timeout);
    if (!response.ok) return NextResponse.json({ error: "Metadata service is unavailable." }, { status: 502 });

    const data = await response.json() as { recordings?: MusicBrainzRecording[] };
    const minimumScore = reliableArtist ? 82 : 68;
    const candidates = data.recordings?.filter((recording) => Number(recording.score ?? 0) >= minimumScore && recording.id && recording.title) ?? [];
    const match = candidates.find((recording) => recording.releases?.length) ?? candidates[0];
    if (!match) return NextResponse.json({ match: null });

    const release = match.releases?.find((candidate) => candidate["cover-art-archive"]?.front)
      ?? match.releases?.find((candidate) => candidate["cover-art-archive"]?.artwork)
      ?? match.releases?.[0];
    let artwork: { url: string; source: "itunes" | "musicbrainz" } | null = null;
    try {
      artwork = await resolveArtworkSources({
        title: match.title ?? title,
        artist: reliableArtist || match["artist-credit"]?.[0]?.name,
        album: release?.title || album,
        musicBrainzReleaseId: release?.id,
      });
    } catch {
      artwork = null;
    }
    const payload = {
      match: {
        title: match.title,
        artist: match["artist-credit"]?.map((credit) => credit.name).filter(Boolean).join(", ") || reliableArtist || "Unknown artist",
        album: release?.title || album || undefined,
        year: firstYear(release?.date || match["first-release-date"]),
        musicBrainzRecordingId: match.id,
        musicBrainzReleaseId: release?.id,
        artworkUrl: artwork?.url,
        artworkSource: artwork?.source,
      },
    };
    cache.set(cacheKey, { payload, expiresAt: Date.now() + 1000 * 60 * 60 * 24 });
    return NextResponse.json(payload);
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    return NextResponse.json({ error: "Metadata enrichment failed." }, { status: 500 });
  }
}
