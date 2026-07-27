import { describe, expect, it } from "vitest";
import {
  analyzeMemoryFallback,
  emotionalDistance,
  estimatedSonicProfile,
  filterMemories,
  generateMemoryRoute,
  interpolateProfile,
  makeBackup,
  normalizeMemory,
  parseCommand,
  sonicDistance,
  validateBackup,
  validateMemoryDNA,
} from "@/lib/memory";
import { EmotionalProfile, SongMemory, Track } from "@/types/music";

const calm: EmotionalProfile = { energy: 0.1, valence: 0.7, intensity: 0.2, nostalgia: 0.5, focus: 0.8 };
const charged: EmotionalProfile = { energy: 0.9, valence: 0.9, intensity: 0.9, nostalgia: 0.2, focus: 0.7 };

function track(id: string, artist = "Echo89 Studio", available = true): Track {
  return { id, title: `Track ${id}`, artist, url: available ? `/audio/${id}.wav` : "", source: "demo", metadataStatus: "fallback", createdAt: "2026-01-01T00:00:00.000Z" };
}

function memory(id: string, overrides: Partial<SongMemory> = {}): SongMemory {
  const dna = analyzeMemoryFallback({ note: "quiet focused coding night", moods: ["Focused"] });
  return {
    id,
    trackId: "a",
    trackTitle: "Track a",
    artist: "Echo89 Studio",
    title: `Memory ${id}`,
    note: "quiet focused coding night",
    memoryDate: "2026-07-20",
    moods: dna.moods,
    sceneTags: dna.sceneTags,
    emotionalProfile: dna.emotionalProfile,
    visualProfile: dna.visualProfile,
    aiStatus: "fallback",
    createdAt: "2026-07-20T20:00:00.000Z",
    updatedAt: "2026-07-20T20:00:00.000Z",
    ...overrides,
  };
}

describe("Memory DNA", () => {
  it("derives bounded deterministic fallback values and scene tags", () => {
    const first = analyzeMemoryFallback({ title: "Before submission", note: "Late night coding!!! I was nervous but hopeful.", moods: ["Nervous", "Hopeful"], place: "My room" });
    const second = analyzeMemoryFallback({ title: "Before submission", note: "Late night coding!!! I was nervous but hopeful.", moods: ["Nervous", "Hopeful"], place: "My room" });
    expect(first).toEqual(second);
    expect(first.sceneTags).toContain("late-night coding");
    expect(Object.values(first.emotionalProfile).every((value) => value >= 0 && value <= 1)).toBe(true);
  });

  it("rejects malformed AI data and clamps valid values", () => {
    expect(validateMemoryDNA({ moods: [] })).toBeNull();
    const valid = validateMemoryDNA({
      moods: ["Focused"],
      sceneTags: ["quiet room"],
      emotionalProfile: { energy: 2, valence: -1, intensity: 0.5, nostalgia: 0.4, focus: 0.8 },
      visualProfile: { atmosphere: "quiet glow", gradientHint: "forest-gold", motionHint: "measured float" },
    });
    expect(valid?.emotionalProfile.energy).toBe(1);
    expect(valid?.emotionalProfile.valence).toBe(0);
  });
});

describe("distance and interpolation", () => {
  it("computes zero self-distance and symmetric emotional distance", () => {
    expect(emotionalDistance(calm, calm)).toBe(0);
    expect(emotionalDistance(calm, charged)).toBeCloseTo(emotionalDistance(charged, calm));
  });

  it("computes sonic distance and interpolates endpoints", () => {
    const left = estimatedSonicProfile(track("a"));
    const right = estimatedSonicProfile(track("b"));
    expect(sonicDistance(left, left)).toBe(0);
    expect(sonicDistance(left, right)).toBeGreaterThanOrEqual(0);
    expect(interpolateProfile(calm, charged, 0)).toEqual(calm);
    expect(interpolateProfile(calm, charged, 1)).toEqual(charged);
  });
});

describe("route generation", () => {
  const tracks = [track("a", "Artist One"), track("b", "Artist One"), track("c", "Artist Two"), track("d", "Artist Three")];

  it("is deterministic for the same library and seed", () => {
    const input = { tracks, memories: [], start: calm, destination: charged, count: 4, seed: "same-seed" };
    expect(generateMemoryRoute(input)).toEqual(generateMemoryRoute(input));
  });

  it("returns real scoring explanations and applies artist/recent penalties", () => {
    const route = generateMemoryRoute({ tracks, memories: [], start: calm, destination: charged, count: 4, seed: "penalties", recentTrackIds: ["a"] });
    expect(route.stages).toHaveLength(4);
    expect(route.stages.every((stage) => stage.reason.startsWith("Selected because"))).toBe(true);
    expect(new Set(route.trackIds).size).toBe(4);
  });

  it("reports the recent-playback penalty when the only candidate was played recently", () => {
    const route = generateMemoryRoute({ tracks: [track("recent", "Artist One")], memories: [], start: calm, destination: charged, count: 1, seed: "recent", recentTrackIds: ["recent"] });
    expect(route.stages[0].reason).toContain("recent playback");
  });

  it("penalizes unavailable tracks for short routes", () => {
    const available = track("available", "Artist A", true);
    const missing = track("missing", "Artist B", false);
    const route = generateMemoryRoute({ tracks: [missing, available], memories: [], start: calm, destination: charged, count: 1, seed: "availability" });
    expect(route.trackIds[0]).toBe("available");
  });

  it("uses attached memories as a weighted emotional signal and clamps stage scores", () => {
    const sonicProfiles = {
      a: { trackId: "a", energy: 0.1, brightness: 0.1, texture: 0.1, rhythmicity: 0.1, status: "analyzed" as const, analysisVersion: 1, updatedAt: "2026-01-01T00:00:00.000Z" },
      b: { trackId: "b", energy: 0.1, brightness: 0.1, texture: 0.1, rhythmicity: 0.1, status: "analyzed" as const, analysisVersion: 1, updatedAt: "2026-01-01T00:00:00.000Z" },
    };
    const route = generateMemoryRoute({
      tracks: [track("a", "Artist One"), track("b", "Artist Two")],
      memories: [memory("attached", { trackId: "b", emotionalProfile: charged })],
      start: charged,
      destination: charged,
      count: 1,
      seed: "memory-weight",
      sonicProfiles,
    });
    expect(route.trackIds[0]).toBe("b");
    expect(route.stages[0].reason).toContain("saved memory");
    expect(route.stages[0].score).toBeGreaterThanOrEqual(0);
    expect(route.stages[0].score).toBeLessThanOrEqual(1);
  });
});

describe("commands, filtering, migration, and backup", () => {
  it("parses routes and replay commands deterministically", () => {
    expect(parseCommand("Build a journey from nervous to confident")).toMatchObject({ type: "route", startMood: "Nervous", destinationMood: "Confident" });
    expect(parseCommand("Replay my latest memory")).toMatchObject({ type: "replay-latest" });
  });

  it("filters across notes, moods, songs, and dates", () => {
    const records = [memory("one"), memory("two", { title: "Summer train", note: "looking out of the window", moods: ["Nostalgic"], sceneTags: ["journey home"], memoryDate: "2025-06-01" })];
    expect(filterMemories(records, { query: "coding" })).toHaveLength(1);
    expect(filterMemories(records, { mood: "Nostalgic" })).toHaveLength(1);
    expect(filterMemories(records, { dateFrom: "2026-01-01" })).toHaveLength(1);
  });

  it("normalizes legacy records and validates export/import data", () => {
    const legacy = { ...memory("legacy"), emotionalProfile: undefined, visualProfile: undefined, sceneTags: undefined } as unknown as SongMemory;
    expect(normalizeMemory(legacy).emotionalProfile.energy).toBeGreaterThanOrEqual(0);
    const backup = makeBackup([memory("one")], [], [], { theme: "midnight", preferences: { volume: 0.4, muted: true, shuffle: false, repeat: "all" } });
    expect(validateBackup(backup)?.memories).toHaveLength(1);
    expect(validateBackup(backup)?.settings.theme).toBe("midnight");
    expect(validateBackup({ ...backup, version: 1, playlists: undefined })?.playlists).toEqual([]);
    expect(validateBackup({ ...backup, format: "wrong" })).toBeNull();
  });
});
