import {
  EmotionalProfile,
  ListeningEvent,
  Playlist,
  PlaylistType,
  SmartMixDefinition,
  SmartMixDirection,
  SmartMixIntent,
  SongMemory,
  SonicProfile,
  Track,
} from "@/types/music";
import { clamp01, emotionalDistance, estimatedSonicProfile } from "@/lib/memory";

export const SMART_MIX_GENERATION_VERSION = 1;

const neutralTarget: EmotionalProfile = {
  energy: 0.5,
  valence: 0.55,
  intensity: 0.5,
  nostalgia: 0.42,
  focus: 0.62,
};

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function sonicAsEmotion(profile: SonicProfile): EmotionalProfile {
  return {
    energy: profile.energy,
    valence: clamp01(0.18 + profile.brightness * 0.72),
    intensity: clamp01(profile.energy * 0.62 + profile.texture * 0.38),
    nostalgia: clamp01(0.68 - profile.brightness * 0.34 + profile.texture * 0.16),
    focus: clamp01(0.3 + profile.rhythmicity * 0.45 + (1 - profile.texture) * 0.2),
  };
}

function profileWithDefinition(base: EmotionalProfile, definition: SmartMixDefinition): EmotionalProfile {
  const target = {
    ...base,
    energy: definition.target.energy ?? base.energy,
    valence: definition.target.valence ?? base.valence,
    focus: definition.target.focus ?? base.focus,
    nostalgia: definition.target.nostalgia ?? base.nostalgia,
  };
  const direction: Record<SmartMixDirection, Partial<EmotionalProfile>> = {
    stable: {},
    calmer: { energy: target.energy - 0.25, intensity: target.intensity - 0.2 },
    "more-energetic": { energy: target.energy + 0.28, intensity: target.intensity + 0.18 },
    brighter: { valence: target.valence + 0.24 },
    darker: { valence: target.valence - 0.24, nostalgia: target.nostalgia + 0.12 },
    "more-focused": { focus: target.focus + 0.28, energy: Math.max(0.42, target.energy) },
    "more-nostalgic": { nostalgia: target.nostalgia + 0.3, energy: target.energy - 0.08 },
  };
  const adjustment = direction[definition.direction ?? "stable"];
  return {
    energy: clamp01(adjustment.energy ?? target.energy),
    valence: clamp01(adjustment.valence ?? target.valence),
    intensity: clamp01(adjustment.intensity ?? target.intensity),
    nostalgia: clamp01(adjustment.nostalgia ?? target.nostalgia),
    focus: clamp01(adjustment.focus ?? target.focus),
  };
}

function averageMemoryProfile(memories: SongMemory[]): EmotionalProfile | undefined {
  if (!memories.length) return undefined;
  const keys = Object.keys(neutralTarget) as Array<keyof EmotionalProfile>;
  return keys.reduce((profile, key) => {
    profile[key] = memories.reduce((total, memory) => total + memory.emotionalProfile[key], 0) / memories.length;
    return profile;
  }, {} as EmotionalProfile);
}

function blendProfile(sonic: EmotionalProfile, memory?: EmotionalProfile): EmotionalProfile {
  if (!memory) return sonic;
  const keys = Object.keys(neutralTarget) as Array<keyof EmotionalProfile>;
  return keys.reduce((profile, key) => {
    profile[key] = clamp01(sonic[key] * 0.7 + memory[key] * 0.3);
    return profile;
  }, {} as EmotionalProfile);
}

export function defaultMomentTitle(track: Pick<Track, "title">, now: Date): string {
  const hour = now.getHours();
  const day = now.toLocaleDateString("en-US", { weekday: "long" });
  const period = hour >= 21 || hour < 5 ? `${day} night` : hour < 12 ? `${day} morning` : hour < 17 ? `${day} afternoon` : `${day} evening`;
  return `${track.title} · ${period}`;
}

export function createInstantMoment(input: {
  id: string;
  track: Track;
  playbackTimestamp: number;
  now: Date;
  profile: EmotionalProfile;
  moods?: string[];
  sceneTags?: string[];
}): SongMemory {
  const iso = input.now.toISOString();
  const remoteArtwork = input.track.cover && !input.track.cover.startsWith("blob:") ? input.track.cover : undefined;
  return {
    id: input.id,
    trackId: input.track.id,
    trackTitle: input.track.title,
    artist: input.track.artist,
    album: input.track.album,
    artworkUrl: remoteArtwork,
    title: defaultMomentTitle(input.track, input.now),
    note: "",
    memoryDate: iso.slice(0, 10),
    approximateTime: `${String(input.now.getHours()).padStart(2, "0")}:${String(input.now.getMinutes()).padStart(2, "0")}`,
    playbackTimestamp: Math.max(0, input.playbackTimestamp),
    moods: input.moods?.length ? unique(input.moods).slice(0, 6) : ["Reflective"],
    sceneTags: input.sceneTags?.length ? unique(input.sceneTags).slice(0, 8) : ["listening moment"],
    emotionalProfile: input.profile,
    visualProfile: input.profile.valence < 0.35
      ? { atmosphere: "midnight reflection", gradientHint: "ink-blue", motionHint: "slow tide" }
      : { atmosphere: "quiet glow", gradientHint: "forest-gold", motionHint: "measured float" },
    aiStatus: "fallback",
    createdAt: iso,
    updatedAt: iso,
  };
}

export type SmartMixPreset =
  | "continue"
  | "calmer"
  | "energy"
  | "focus"
  | "late-night"
  | "rediscover"
  | "memory-lane"
  | "moment";

export function presetToDefinition(
  preset: SmartMixPreset,
  options: { sourceTrackId?: string; sourceMemoryId?: string; seed?: string } = {},
): SmartMixDefinition {
  const presets: Record<SmartMixPreset, { prompt: string; direction: SmartMixDirection; target: SmartMixDefinition["target"]; rediscoveryWeight?: number }> = {
    continue: { prompt: "Continue this vibe", direction: "stable", target: {} },
    calmer: { prompt: "Make it calmer", direction: "calmer", target: {} },
    energy: { prompt: "Raise the energy", direction: "more-energetic", target: {} },
    focus: { prompt: "Deep focus", direction: "more-focused", target: { focus: 0.92, energy: 0.56 } },
    "late-night": { prompt: "Late-night drive", direction: "stable", target: { energy: 0.58, valence: 0.48, nostalgia: 0.62 } },
    rediscover: { prompt: "Rediscover something", direction: "stable", target: {}, rediscoveryWeight: 0.8 },
    "memory-lane": { prompt: "Memory lane", direction: "more-nostalgic", target: { nostalgia: 0.9 }, rediscoveryWeight: 0.45 },
    moment: { prompt: "Build from this moment", direction: "stable", target: {} },
  };
  const definition = presets[preset];
  return {
    ...definition,
    sourceTrackId: options.sourceTrackId,
    sourceMemoryId: options.sourceMemoryId,
    trackCount: 12,
    excludeRecent: preset === "rediscover",
    generationVersion: SMART_MIX_GENERATION_VERSION,
    seed: options.seed ?? `${preset}|${options.sourceTrackId ?? ""}|${options.sourceMemoryId ?? ""}`,
  };
}

export function parseSmartMixIntent(prompt: string): SmartMixIntent {
  const clean = prompt.trim().slice(0, 280);
  const lower = clean.toLowerCase();
  const durationMatch = lower.match(/\b(15|20|25|30|45|60)\s*(?:minutes?|mins?)\b/);
  const trackMatch = lower.match(/\b(\d{1,2})\s*(?:songs?|tracks?)\b/);
  let direction: SmartMixDirection = "stable";
  if (/\b(calm|calmer|soft|gentle|relax)\w*\b/.test(lower)) direction = "calmer";
  if (/\b(energetic|energy|intense|hype|faster|raise)\w*\b/.test(lower)) direction = "more-energetic";
  if (/\b(focus|focused|coding|study|work)\w*\b/.test(lower)) direction = "more-focused";
  if (/\b(nostalg|memory|old|throwback)\w*\b/.test(lower)) direction = "more-nostalgic";
  if (/\b(bright|happy|hopeful|uplift)\w*\b/.test(lower)) direction = "brighter";
  if (/\b(dark|melanchol|moody|sad)\w*\b/.test(lower)) direction = "darker";
  const moods = [
    ["Focused", /\b(focus|coding|study|work)\w*\b/],
    ["Calm", /\b(calm|soft|gentle|relax)\w*\b/],
    ["Energized", /\b(energy|energetic|hype|intense)\w*\b/],
    ["Nostalgic", /\b(nostalg|memory|throwback)\w*\b/],
    ["Hopeful", /\b(hope|bright|uplift)\w*\b/],
  ].filter(([, pattern]) => (pattern as RegExp).test(lower)).map(([mood]) => mood as string);
  const sceneTags = [
    ["late-night coding", /\b(late.?night|coding|deadline)\b/],
    ["journey home", /\b(drive|ride|travel|train)\b/],
    ["quiet room", /\b(room|quiet|alone)\b/],
    ["summer evening", /\b(summer|sunset|evening)\b/],
  ].filter(([, pattern]) => (pattern as RegExp).test(lower)).map(([scene]) => scene as string);
  const target: SmartMixDefinition["target"] = {};
  if (direction === "more-focused") { target.focus = 0.9; target.energy = 0.56; }
  if (direction === "calmer") { target.energy = 0.28; target.valence = 0.62; }
  if (direction === "more-energetic") target.energy = 0.86;
  if (direction === "more-nostalgic") target.nostalgia = 0.88;
  if (direction === "brighter") target.valence = 0.84;
  if (direction === "darker") target.valence = 0.28;
  return {
    title: clean ? clean.replace(/[.!?]+$/, "").slice(0, 72) : "A mix for right now",
    moods: unique(moods).slice(0, 6),
    direction,
    target,
    sceneTags,
    durationMinutes: durationMatch ? Number(durationMatch[1]) : undefined,
    trackCount: trackMatch ? Math.max(1, Math.min(50, Number(trackMatch[1]))) : undefined,
    useCurrentTrack: /\b(this|continue|vibe|here)\b/.test(lower),
    useMemories: /\b(memory|memories|moment|summer|night)\b/.test(lower),
    preferRediscovery: /\b(rediscover|forgotten|not played|haven't played)\b/.test(lower),
    avoidRecent: !/\brecent favorites?\b/.test(lower),
  };
}

export function definitionFromIntent(intent: SmartMixIntent, sourceTrackId?: string): SmartMixDefinition {
  return {
    prompt: intent.title,
    target: {
      energy: intent.target.energy === undefined ? undefined : clamp01(intent.target.energy),
      valence: intent.target.valence === undefined ? undefined : clamp01(intent.target.valence),
      focus: intent.target.focus === undefined ? undefined : clamp01(intent.target.focus),
      nostalgia: intent.target.nostalgia === undefined ? undefined : clamp01(intent.target.nostalgia),
    },
    direction: intent.direction,
    sourceTrackId: intent.useCurrentTrack ? sourceTrackId : undefined,
    durationMinutes: intent.durationMinutes,
    trackCount: intent.trackCount ?? 12,
    excludeRecent: intent.avoidRecent,
    rediscoveryWeight: intent.preferRediscovery ? 0.75 : 0.2,
    generationVersion: SMART_MIX_GENERATION_VERSION,
    seed: `${intent.title.toLowerCase()}|${sourceTrackId ?? ""}|${intent.durationMinutes ?? ""}|${intent.trackCount ?? ""}`,
  };
}

export function generateSmartMix(input: {
  tracks: Track[];
  memories: SongMemory[];
  definition: SmartMixDefinition;
  sonicProfiles?: Record<string, SonicProfile>;
  recentTrackIds?: string[];
  listeningEvents?: ListeningEvent[];
}): Track[] {
  const playable = input.tracks.filter((track) => Boolean(track.url));
  if (!playable.length) return [];
  const sourceTrack = playable.find((track) => track.id === input.definition.sourceTrackId);
  const sourceProfile = sourceTrack
    ? sonicAsEmotion(input.sonicProfiles?.[sourceTrack.id] ?? estimatedSonicProfile(sourceTrack))
    : neutralTarget;
  const target = profileWithDefinition(sourceProfile, input.definition);
  const requestedCount = Math.max(1, Math.min(playable.length, input.definition.trackCount ?? 12));
  const recent = new Set(input.recentTrackIds ?? []);
  const lastPlayed = new Map<string, number>();
  input.listeningEvents?.forEach((event) => {
    const timestamp = Date.parse(event.startedAt);
    if (Number.isFinite(timestamp)) lastPlayed.set(event.trackId, Math.max(lastPlayed.get(event.trackId) ?? 0, timestamp));
  });
  const newestPlayedAt = Math.max(0, ...lastPlayed.values());
  const selected: Track[] = [];
  const pool = playable.slice();
  while (selected.length < requestedCount && pool.length) {
    const progress = requestedCount <= 1 ? 1 : selected.length / (requestedCount - 1);
    const progressiveTarget = input.definition.direction === "more-energetic"
      ? { ...target, energy: clamp01(sourceProfile.energy + (target.energy - sourceProfile.energy) * progress) }
      : target;
    const scored = pool.map((track) => {
      const sonic = sonicAsEmotion(input.sonicProfiles?.[track.id] ?? estimatedSonicProfile(track));
      const memoryProfile = averageMemoryProfile(input.memories.filter((memory) => memory.trackId === track.id));
      const distance = emotionalDistance(blendProfile(sonic, memoryProfile), progressiveTarget);
      const previousArtist = selected.at(-1)?.artist.toLowerCase();
      const artistPenalty = previousArtist === track.artist.toLowerCase() ? 0.22 : 0;
      const recentPenalty = input.definition.excludeRecent && recent.has(track.id) ? 0.24 : recent.has(track.id) ? 0.08 : 0;
      const playedAt = lastPlayed.get(track.id) ?? 0;
      // Anchor rediscovery to the supplied history instead of wall-clock time so
      // an identical library, definition, and listening history stays reproducible.
      const ageDays = playedAt ? Math.max(0, (newestPlayedAt - playedAt) / 86_400_000) : 365;
      const rediscoveryBoost = Math.min(0.22, Math.log10(ageDays + 1) * 0.08) * (input.definition.rediscoveryWeight ?? 0);
      const sourceBoost = selected.length === 0 && track.id === sourceTrack?.id ? 0.4 : 0;
      const tieBreak = (hashString(`${input.definition.seed}|${selected.length}|${track.id}`) % 10_000) / 10_000_000;
      return { track, score: 1 - distance - artistPenalty - recentPenalty + rediscoveryBoost + sourceBoost + tieBreak };
    }).sort((left, right) => right.score - left.score || left.track.id.localeCompare(right.track.id));
    const winner = scored[0].track;
    selected.push(winner);
    pool.splice(pool.findIndex((track) => track.id === winner.id), 1);
  }
  return selected;
}

export function createPlaylist(input: {
  id: string;
  name: string;
  description?: string;
  trackIds?: string[];
  type?: PlaylistType;
  now?: string;
  smartDefinition?: SmartMixDefinition;
  journeyRouteId?: string;
}): Playlist {
  const now = input.now ?? new Date().toISOString();
  return {
    id: input.id,
    name: input.name.trim().slice(0, 100) || "Untitled playlist",
    description: input.description?.trim().slice(0, 280) || undefined,
    type: input.type ?? "manual",
    trackIds: unique(input.trackIds ?? []),
    coverTrackIds: unique(input.trackIds ?? []).slice(0, 4),
    smartDefinition: input.smartDefinition,
    prompt: input.smartDefinition?.prompt,
    journeyRouteId: input.journeyRouteId,
    createdAt: now,
    updatedAt: now,
  };
}

export function reorderPlaylistTracks(trackIds: string[], from: number, to: number): string[] {
  if (from < 0 || from >= trackIds.length || to < 0 || to >= trackIds.length || from === to) return trackIds.slice();
  const next = trackIds.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export function normalizePlaylist(value: unknown): Playlist | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<Playlist>;
  if (typeof candidate.id !== "string" || typeof candidate.name !== "string" || !Array.isArray(candidate.trackIds)) return null;
  const type: PlaylistType = candidate.type === "smart" || candidate.type === "journey" ? candidate.type : "manual";
  const createdAt = typeof candidate.createdAt === "string" ? candidate.createdAt : new Date().toISOString();
  return {
    id: candidate.id,
    name: candidate.name.slice(0, 100),
    description: typeof candidate.description === "string" ? candidate.description.slice(0, 280) : undefined,
    type,
    trackIds: unique(candidate.trackIds.filter((id): id is string => typeof id === "string")),
    coverTrackIds: Array.isArray(candidate.coverTrackIds) ? unique(candidate.coverTrackIds.filter((id): id is string => typeof id === "string")).slice(0, 4) : undefined,
    prompt: typeof candidate.prompt === "string" ? candidate.prompt.slice(0, 280) : undefined,
    sourceMemoryId: typeof candidate.sourceMemoryId === "string" ? candidate.sourceMemoryId : undefined,
    sourceMood: typeof candidate.sourceMood === "string" ? candidate.sourceMood : undefined,
    smartDefinition: candidate.smartDefinition,
    journeyRouteId: typeof candidate.journeyRouteId === "string" ? candidate.journeyRouteId : undefined,
    createdAt,
    updatedAt: typeof candidate.updatedAt === "string" ? candidate.updatedAt : createdAt,
  };
}
