// Server-only artwork resolution. Imported solely by API route handlers so all
// external image fetching happens server-side (privacy: upstream services see
// only the server IP, never the browser). No API keys required.

export interface ArtworkQuery {
  title: string;
  artist?: string;
  album?: string;
  /** Already-known MusicBrainz release id (from a prior MB match). Skips a 2nd MB call. */
  musicBrainzReleaseId?: string;
}

export type ArtworkSource = "itunes" | "musicbrainz";

export interface ArtworkResolution {
  url: string;
  source: ArtworkSource;
}

const PROXY_BASE = "/api/music/artwork/proxy";

function proxied(externalUrl: string): string {
  return `${PROXY_BASE}?src=${encodeURIComponent(externalUrl)}`;
}

/** Returns true only if the URL responds with an actual image (used to avoid handing the client dead links). */
async function verifyImageUrl(url: string): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const response = await fetch(url, {
      headers: { "User-Agent": "Echo89/0.2 (local-first music player)", Range: "bytes=0-0" },
      redirect: "follow",
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const contentType = response.headers.get("content-type") ?? "";
    return (response.ok || response.status === 206) && contentType.startsWith("image/");
  } catch {
    return false;
  }
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenOverlap(a: string, b: string): number {
  const A = new Set(a.split(" ").filter(Boolean));
  const B = new Set(b.split(" ").filter(Boolean));
  if (A.size === 0 || B.size === 0) return 0;
  let shared = 0;
  for (const token of A) if (B.has(token)) shared += 1;
  return shared / Math.max(A.size, B.size);
}

function upscaleItunesArtwork(artworkUrl100: string): string {
  return artworkUrl100.replace(/100x100bb\.(jpg|png)$/i, "600x600bb.$1");
}

interface ItunesAlbum {
  collectionName?: string;
  artistName?: string;
  artworkUrl100?: string;
}

async function tryItunes(query: ArtworkQuery): Promise<ArtworkResolution | null> {
  const term = [query.artist, query.title].filter(Boolean).join(" ").trim();
  if (!term) return null;
  const endpoint = new URL("https://itunes.apple.com/search");
  endpoint.searchParams.set("term", term);
  endpoint.searchParams.set("entity", "album");
  endpoint.searchParams.set("limit", "25");

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const response = await fetch(endpoint, {
      headers: { Accept: "application/json", "User-Agent": "Echo89/0.2 (local-first music player)" },
      signal: controller.signal,
      next: { revalidate: 60 * 60 * 24 },
    });
    clearTimeout(timeout);
    if (!response.ok) return null;
    const data = (await response.json()) as { results?: ItunesAlbum[] };
    const results = data.results ?? [];
    if (!results.length) return null;

    const qTitle = normalize(query.title);
    const qArtist = normalize(query.artist ?? "");

    let best: { score: number; album: ItunesAlbum } | null = null;
    for (const album of results) {
      if (!album.artworkUrl100) continue;
      const tTitle = normalize(album.collectionName ?? "");
      const aArtist = normalize(album.artistName ?? "");

      const titleMatch =
        tTitle === qTitle ? 3 : tTitle.includes(qTitle) || qTitle.includes(tTitle) ? 2 : tokenOverlap(tTitle, qTitle) >= 0.6 ? 1 : 0;
      const artistMatch = !qArtist
        ? 1
        : aArtist === qArtist
          ? 3
          : aArtist.includes(qArtist) || qArtist.includes(aArtist)
            ? 2
            : tokenOverlap(aArtist, qArtist) >= 0.5
              ? 1
              : 0;

      // Require a solid title match and at least some artist agreement to avoid wrong-art.
      if (titleMatch < 2) continue;
      if (qArtist && artistMatch < 1) continue;

      const score = titleMatch * 2 + artistMatch;
      if (!best || score > best.score) best = { score, album };
    }

    if (!best?.album.artworkUrl100) return null;
    const original = best.album.artworkUrl100;
    const upscaled = upscaleItunesArtwork(original);
    // Prefer the larger 600x600 image, but only if it actually exists; otherwise fall back to 100x100.
    if (upscaled !== original && (await verifyImageUrl(upscaled))) {
      return { url: proxied(upscaled), source: "itunes" };
    }
    if (await verifyImageUrl(original)) {
      return { url: proxied(original), source: "itunes" };
    }
    return null;
  } catch {
    return null;
  }
}

function musicBrainzResolution(releaseId: string): ArtworkResolution | null {
  const external = `https://coverartarchive.org/release/${releaseId}/front-250`;
  if (!verifyImageUrl(external)) return null;
  return {
    url: proxied(external),
    source: "musicbrainz",
  };
}

/**
 * Resolve the best available artwork URL for a track, trying providers in order:
 * iTunes (broad, high quality) then MusicBrainz + Cover Art Archive (exact-release fallback).
 * Always returns null on any failure — never throws into the enrichment flow.
 */
export async function resolveArtworkSources(query: ArtworkQuery): Promise<ArtworkResolution | null> {
  if (!query.title) return null;

  const itunes = await tryItunes(query);
  if (itunes) return itunes;

  if (query.musicBrainzReleaseId) return musicBrainzResolution(query.musicBrainzReleaseId);

  return null;
}

export { musicBrainzResolution, PROXY_BASE };
