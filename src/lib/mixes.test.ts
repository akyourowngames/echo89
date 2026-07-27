import { describe, expect, it } from "vitest";
import {
  createInstantMoment,
  createPlaylist,
  defaultMomentTitle,
  definitionFromIntent,
  generateSmartMix,
  normalizePlaylist,
  parseSmartMixIntent,
  presetToDefinition,
  reorderPlaylistTracks,
} from "@/lib/mixes";
import { EmotionalProfile, ListeningEvent, SongMemory, Track } from "@/types/music";

function track(id: string, artist = `Artist ${id}`, available = true): Track {
  return {
    id,
    title: `Track ${id}`,
    artist,
    duration: 180,
    url: available ? `/audio/${id}.mp3` : "",
    source: "local",
    metadataStatus: "embedded",
    createdAt: "2026-07-20T00:00:00.000Z",
  };
}

const profile: EmotionalProfile = { energy: 0.55, valence: 0.62, intensity: 0.5, nostalgia: 0.42, focus: 0.72 };

function memory(trackId: string): SongMemory {
  return {
    id: `memory-${trackId}`,
    trackId,
    trackTitle: `Track ${trackId}`,
    artist: `Artist ${trackId}`,
    title: "A moment",
    note: "",
    memoryDate: "2026-07-20",
    moods: ["Focused"],
    sceneTags: ["late-night coding"],
    emotionalProfile: profile,
    visualProfile: { atmosphere: "quiet glow", gradientHint: "forest-gold", motionHint: "measured float" },
    aiStatus: "fallback",
    createdAt: "2026-07-20T00:00:00.000Z",
    updatedAt: "2026-07-20T00:00:00.000Z",
  };
}

describe("one-click moments", () => {
  it("creates a complete local moment without requiring a note", () => {
    const now = new Date("2026-07-26T22:42:00.000Z");
    const moment = createInstantMoment({ id: "moment-1", track: track("a"), playbackTimestamp: 91, now, profile });
    expect(moment.note).toBe("");
    expect(moment.playbackTimestamp).toBe(91);
    expect(moment.trackId).toBe("a");
    expect(moment.aiStatus).toBe("fallback");
    expect(moment.title).toContain("Track a");
  });

  it("generates honest default titles from the song and current time context", () => {
    expect(defaultMomentTitle(track("a"), new Date("2026-07-26T22:42:00"))).toMatch(/Track a · \w+ night/);
  });
});

describe("playlists", () => {
  it("creates, normalizes, and preserves missing-track entries", () => {
    const playlist = createPlaylist({ id: "playlist-1", name: " Hackathon ", trackIds: ["a", "missing", "a"], now: "2026-07-26T00:00:00.000Z" });
    expect(playlist.name).toBe("Hackathon");
    expect(playlist.trackIds).toEqual(["a", "missing"]);
    expect(normalizePlaylist(playlist)?.trackIds).toContain("missing");
  });

  it("reorders tracks without mutating the source", () => {
    const source = ["a", "b", "c"];
    expect(reorderPlaylistTracks(source, 0, 2)).toEqual(["b", "c", "a"]);
    expect(source).toEqual(["a", "b", "c"]);
  });
});

describe("Smart Mixes", () => {
  const tracks = [track("a", "Shared"), track("b", "Shared"), track("c"), track("d"), track("missing", "Missing", false)];

  it("parses a one-sentence request into bounded structured intent", () => {
    const intent = parseSmartMixIntent("Focused coding music that slowly gets more energetic for 25 minutes.");
    expect(intent.moods).toContain("Focused");
    expect(intent.durationMinutes).toBe(25);
    expect(intent.target.focus).toBeLessThanOrEqual(1);
  });

  it("translates working presets and generates a deterministic real queue", () => {
    const definition = presetToDefinition("continue", { sourceTrackId: "a", seed: "fixed" });
    const first = generateSmartMix({ tracks, memories: [memory("c")], definition });
    const second = generateSmartMix({ tracks, memories: [memory("c")], definition });
    expect(first.map((item) => item.id)).toEqual(second.map((item) => item.id));
    expect(first[0].id).toBe("a");
    expect(first.every((item) => Boolean(item.url))).toBe(true);
  });

  it("uses listening history and recent penalties for rediscovery", () => {
    const recent: ListeningEvent = {
      id: "event-a",
      trackId: "a",
      startedAt: new Date().toISOString(),
      listenedSeconds: 120,
      meaningful: true,
      completed: false,
      skipped: false,
      source: "direct",
    };
    const definition = presetToDefinition("rediscover", { seed: "rediscover" });
    const mix = generateSmartMix({ tracks, memories: [], definition: { ...definition, trackCount: 1 }, recentTrackIds: ["a"], listeningEvents: [recent] });
    expect(mix[0].id).not.toBe("a");
  });

  it("clamps AI-like intent into a safe local definition", () => {
    const definition = definitionFromIntent({ title: "Test", moods: [], target: { energy: 8, valence: -4 }, avoidRecent: true }, "a");
    expect(definition.target.energy).toBe(1);
    expect(definition.target.valence).toBe(0);
  });
});
