import {
  EchoBackup,
  EmotionalProfile,
  MemoryDNA,
  Playlist,
  SavedRoute,
  SongMemory,
  SonicProfile,
  Track,
  VisualProfile,
} from "@/types/music";

export const MEMORY_ANALYSIS_VERSION = 1;
export const ROUTE_GENERATION_VERSION = 1;

export const moodOptions = [
  "Calm", "Focused", "Hopeful", "Nervous", "Nostalgic", "Joyful",
  "Lonely", "Confident", "Restless", "Grateful", "Melancholy", "Energized",
] as const;

const neutralProfile: EmotionalProfile = {
  energy: 0.5,
  valence: 0.5,
  intensity: 0.5,
  nostalgia: 0.45,
  focus: 0.55,
};

const moodProfiles: Record<string, EmotionalProfile> = {
  calm: { energy: 0.2, valence: 0.68, intensity: 0.3, nostalgia: 0.42, focus: 0.72 },
  focused: { energy: 0.56, valence: 0.58, intensity: 0.58, nostalgia: 0.28, focus: 0.95 },
  hopeful: { energy: 0.58, valence: 0.86, intensity: 0.62, nostalgia: 0.38, focus: 0.66 },
  nervous: { energy: 0.66, valence: 0.25, intensity: 0.76, nostalgia: 0.25, focus: 0.72 },
  nostalgic: { energy: 0.32, valence: 0.56, intensity: 0.65, nostalgia: 0.96, focus: 0.68 },
  joyful: { energy: 0.78, valence: 0.94, intensity: 0.75, nostalgia: 0.42, focus: 0.42 },
  lonely: { energy: 0.2, valence: 0.17, intensity: 0.58, nostalgia: 0.72, focus: 0.78 },
  confident: { energy: 0.82, valence: 0.82, intensity: 0.78, nostalgia: 0.24, focus: 0.82 },
  restless: { energy: 0.84, valence: 0.38, intensity: 0.7, nostalgia: 0.2, focus: 0.34 },
  grateful: { energy: 0.42, valence: 0.9, intensity: 0.6, nostalgia: 0.68, focus: 0.64 },
  melancholy: { energy: 0.24, valence: 0.22, intensity: 0.66, nostalgia: 0.82, focus: 0.76 },
  energized: { energy: 0.95, valence: 0.78, intensity: 0.84, nostalgia: 0.18, focus: 0.54 },
  victorious: { energy: 0.94, valence: 0.94, intensity: 0.92, nostalgia: 0.38, focus: 0.82 },
};

export function clamp01(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0.5));
}

function averageProfiles(profiles: EmotionalProfile[]): EmotionalProfile {
  if (!profiles.length) return { ...neutralProfile };
  const keys = Object.keys(neutralProfile) as Array<keyof EmotionalProfile>;
  return keys.reduce((result, key) => {
    result[key] = clamp01(profiles.reduce((sum, profile) => sum + profile[key], 0) / profiles.length);
    return result;
  }, {} as EmotionalProfile);
}

function unique(values: string[], limit = 8): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].slice(0, limit);
}

function atmosphereFor(profile: EmotionalProfile): VisualProfile {
  if (profile.valence < 0.34) return { atmosphere: "midnight reflection", gradientHint: "ink-blue", motionHint: profile.energy > 0.6 ? "electric drift" : "slow tide" };
  if (profile.energy > 0.72) return { atmosphere: "charged horizon", gradientHint: "acid-amber", motionHint: "forward pulse" };
  if (profile.nostalgia > 0.7) return { atmosphere: "warm afterimage", gradientHint: "sepia-lime", motionHint: "soft orbit" };
  return { atmosphere: "quiet glow", gradientHint: "forest-gold", motionHint: "measured float" };
}

export function analyzeMemoryFallback(input: {
  title?: string;
  note: string;
  moods: string[];
  place?: string;
}): MemoryDNA {
  const text = `${input.title ?? ""} ${input.note} ${input.place ?? ""}`.toLowerCase();
  const inferredMoods = Object.keys(moodProfiles).filter((mood) => text.includes(mood));
  const profiles = unique([...input.moods, ...inferredMoods]).map((mood) => moodProfiles[mood.toLowerCase()]).filter(Boolean);
  const emotionalProfile = averageProfiles(profiles);
  const exclamations = (input.note.match(/!/g) ?? []).length;
  emotionalProfile.intensity = clamp01(emotionalProfile.intensity + Math.min(0.18, exclamations * 0.04));
  if (/\b(midnight|late night|after midnight|coding|deadline|submission)\b/.test(text)) emotionalProfile.focus = clamp01(emotionalProfile.focus + 0.12);
  if (/\b(remember|years ago|childhood|school|again|back then)\b/.test(text)) emotionalProfile.nostalgia = clamp01(emotionalProfile.nostalgia + 0.2);
  if (/\b(won|worked|finished|success|selected|celebrat)\w*\b/.test(text)) {
    emotionalProfile.valence = clamp01(emotionalProfile.valence + 0.18);
    emotionalProfile.energy = clamp01(emotionalProfile.energy + 0.12);
  }

  const sceneTags: string[] = [];
  const scenes: Array<[RegExp, string]> = [
    [/\b(code|coding|build|deadline|submission|hackathon)\b/, "late-night coding"],
    [/\b(rain|rainy|storm)\b/, "rainy travel"],
    [/\b(school|exam|class|study)\b/, "school memories"],
    [/\b(celebrat|won|victory|selected)\w*\b/, "celebration"],
    [/\b(room|alone|quiet|peaceful)\b/, "quiet room"],
    [/\b(friend|together|we)\b/, "friendship"],
    [/\b(worried|uncertain|nervous|afraid)\b/, "uncertainty"],
    [/\b(finished|worked|achievement|finally)\b/, "achievement"],
    [/\b(summer|sunset|evening)\b/, "summer evening"],
    [/\b(train|bus|ride|travel|home)\b/, "journey home"],
  ];
  scenes.forEach(([pattern, label]) => { if (pattern.test(text)) sceneTags.push(label); });
  if (!sceneTags.length) sceneTags.push(input.place ? "remembered place" : "personal moment");

  const moods = unique(input.moods.length ? input.moods : inferredMoods.length ? inferredMoods.map(capitalize) : ["Reflective"], 6);
  return { moods, sceneTags: unique(sceneTags), emotionalProfile, visualProfile: atmosphereFor(emotionalProfile) };
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function validateMemoryDNA(value: unknown): MemoryDNA | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<MemoryDNA>;
  const profile = candidate.emotionalProfile as Partial<EmotionalProfile> | undefined;
  const visual = candidate.visualProfile as Partial<VisualProfile> | undefined;
  const numbers = profile && [profile.energy, profile.valence, profile.intensity, profile.nostalgia, profile.focus];
  if (!profile || !Array.isArray(candidate.moods) || !Array.isArray(candidate.sceneTags) || !numbers?.every((number) => typeof number === "number") || !visual) return null;
  if (![visual.atmosphere, visual.gradientHint, visual.motionHint].every((entry) => typeof entry === "string")) return null;
  return {
    moods: unique(candidate.moods.filter((entry): entry is string => typeof entry === "string"), 6),
    sceneTags: unique(candidate.sceneTags.filter((entry): entry is string => typeof entry === "string"), 8),
    emotionalProfile: {
      energy: clamp01(profile.energy!),
      valence: clamp01(profile.valence!),
      intensity: clamp01(profile.intensity!),
      nostalgia: clamp01(profile.nostalgia!),
      focus: clamp01(profile.focus!),
    },
    visualProfile: {
      atmosphere: visual.atmosphere!.slice(0, 60),
      gradientHint: visual.gradientHint!.slice(0, 40),
      motionHint: visual.motionHint!.slice(0, 40),
    },
  };
}

export function emotionalDistance(left: EmotionalProfile, right: EmotionalProfile): number {
  const keys = Object.keys(neutralProfile) as Array<keyof EmotionalProfile>;
  return Math.sqrt(keys.reduce((sum, key) => sum + (left[key] - right[key]) ** 2, 0) / keys.length);
}

export function sonicDistance(left: SonicProfile, right: SonicProfile): number {
  return Math.sqrt(((left.energy - right.energy) ** 2 + (left.brightness - right.brightness) ** 2 + (left.texture - right.texture) ** 2 + (left.rhythmicity - right.rhythmicity) ** 2) / 4);
}

export function interpolateProfile(start: EmotionalProfile, destination: EmotionalProfile, progress: number): EmotionalProfile {
  const amount = clamp01(progress);
  if (amount === 0) return { ...start };
  if (amount === 1) return { ...destination };
  const keys = Object.keys(neutralProfile) as Array<keyof EmotionalProfile>;
  return keys.reduce((result, key) => {
    result[key] = clamp01(start[key] + (destination[key] - start[key]) * amount);
    return result;
  }, {} as EmotionalProfile);
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function estimatedSonicProfile(track: Track): SonicProfile {
  const hash = hashString(`${track.id}|${track.title}|${track.artist}`);
  const pick = (shift: number) => 0.25 + (((hash >>> shift) & 255) / 255) * 0.58;
  return {
    trackId: track.id,
    energy: pick(0),
    brightness: pick(6),
    texture: pick(12),
    rhythmicity: pick(18),
    status: track.url ? "estimated" : "unavailable",
    analysisVersion: MEMORY_ANALYSIS_VERSION,
    updatedAt: new Date().toISOString(),
  };
}

function sonicAsEmotion(profile: SonicProfile): EmotionalProfile {
  return {
    energy: profile.energy,
    valence: clamp01(0.18 + profile.brightness * 0.72),
    intensity: clamp01(profile.energy * 0.6 + profile.texture * 0.4),
    nostalgia: clamp01(0.65 - profile.brightness * 0.3 + profile.texture * 0.18),
    focus: clamp01(0.3 + profile.rhythmicity * 0.45 + (1 - profile.texture) * 0.2),
  };
}

function blendProfiles(sonic: EmotionalProfile, memory: EmotionalProfile | undefined, memoryWeight: number): EmotionalProfile {
  if (!memory || memoryWeight <= 0) return sonic;
  const keys = Object.keys(neutralProfile) as Array<keyof EmotionalProfile>;
  return keys.reduce((result, key) => {
    result[key] = clamp01(sonic[key] * (1 - memoryWeight) + memory[key] * memoryWeight);
    return result;
  }, {} as EmotionalProfile);
}

function attachedMemoryProfile(trackId: string, memories: SongMemory[]): { profile?: EmotionalProfile; weight: number; count: number } {
  const attached = memories.filter((memory) => memory.trackId === trackId);
  if (!attached.length) return { weight: 0, count: 0 };
  // A single saved moment contributes 30%; repeated memories can carry up to
  // half of the route decision without erasing what the audio itself sounds like.
  const weight = Math.min(0.5, 0.3 + Math.log2(attached.length) * 0.08);
  return { profile: averageProfiles(attached.map((memory) => memory.emotionalProfile)), weight, count: attached.length };
}

function stageLabel(progress: number): string {
  if (progress <= 0.15) return "Origin";
  if (progress <= 0.42) return "Signal rising";
  if (progress <= 0.68) return "Crossing";
  if (progress <= 0.9) return "Arrival";
  return "Release";
}

export function generateMemoryRoute(input: {
  tracks: Track[];
  memories: SongMemory[];
  start: EmotionalProfile;
  destination: EmotionalProfile;
  count: number;
  seed: string;
  recentTrackIds?: string[];
  sonicProfiles?: Record<string, SonicProfile>;
}): Omit<SavedRoute, "id" | "title" | "createdAt" | "startMemoryId" | "destinationMemoryId" | "startMood" | "destinationMood"> {
  const count = Math.max(1, Math.min(input.tracks.length, Math.round(input.count)));
  const available = input.tracks.slice();
  const selected: Track[] = [];
  const stages = Array.from({ length: count }, (_, index) => {
    const progress = count === 1 ? 1 : index / (count - 1);
    const target = interpolateProfile(input.start, input.destination, progress);
    const scored = available.map((track) => {
      const sonic = input.sonicProfiles?.[track.id] ?? estimatedSonicProfile(track);
      const memoryProfile = attachedMemoryProfile(track.id, input.memories);
      const distance = emotionalDistance(blendProfiles(sonicAsEmotion(sonic), memoryProfile.profile, memoryProfile.weight), target);
      const previousArtist = selected.at(-1)?.artist;
      const artistPenalty = previousArtist && previousArtist.toLowerCase() === track.artist.toLowerCase() ? 0.18 : 0;
      const repeatPenalty = input.recentTrackIds?.includes(track.id) ? 0.12 : 0;
      const unavailablePenalty = !track.url ? 0.75 : 0;
      const tieBreak = (hashString(`${input.seed}|${index}|${track.id}`) % 1000) / 1_000_000;
      return { track, sonic, distance, artistPenalty, repeatPenalty, unavailablePenalty, memoryProfile, score: 1 - distance - artistPenalty - repeatPenalty - unavailablePenalty + tieBreak };
    }).sort((left, right) => right.score - left.score || left.track.id.localeCompare(right.track.id));
    const winner = scored[0];
    selected.push(winner.track);
    available.splice(available.findIndex((track) => track.id === winner.track.id), 1);
    const reasonBits = [
      `its profile is ${winner.distance < 0.22 ? "very close" : winner.distance < 0.4 ? "a useful bridge" : "the closest available match"} to this stage`,
      winner.memoryProfile.count ? `blending ${Math.round(winner.memoryProfile.weight * 100)}% from ${winner.memoryProfile.count} saved ${winner.memoryProfile.count === 1 ? "memory" : "memories"}` : "",
      winner.artistPenalty ? "with an artist-repeat penalty applied" : "",
      winner.repeatPenalty ? "while accounting for recent playback" : "",
      winner.unavailablePenalty ? "although its audio is currently unavailable" : "",
    ].filter(Boolean);
    return {
      trackId: winner.track.id,
      label: stageLabel(progress),
      reason: `Selected because ${reasonBits.join(", ")}.`,
      target,
      score: Number(clamp01(winner.score).toFixed(4)),
    };
  });
  return { trackIds: selected.map((track) => track.id), seed: input.seed, generationVersion: ROUTE_GENERATION_VERSION, stages };
}

export function positionMemory(memory: SongMemory): { x: number; y: number; radius: number } {
  const jitter = hashString(memory.id);
  const jitterX = ((jitter & 255) / 255 - 0.5) * 4;
  const jitterY = (((jitter >>> 8) & 255) / 255 - 0.5) * 4;
  return {
    x: 10 + memory.emotionalProfile.energy * 80 + jitterX,
    y: 90 - memory.emotionalProfile.valence * 80 + jitterY,
    radius: 1.8 + memory.emotionalProfile.intensity * 2.5,
  };
}

export type CommandIntent =
  | { type: "navigate"; view: "moments" | "mixes"; tab?: "recent" | "timeline" | "map" | "playlists" | "smart" | "journeys"; label: string }
  | { type: "search"; query: string; label: string }
  | { type: "replay-latest"; label: string }
  | { type: "route"; startMood: string; destinationMood: string; label: string }
  | { type: "create-playlist"; name: string; label: string }
  | { type: "save-queue"; name: string; label: string }
  | { type: "play-playlist"; name: string; label: string }
  | { type: "smart-mix"; prompt: string; label: string }
  | { type: "unknown"; label: string };

export function parseCommand(value: string): CommandIntent {
  const query = value.trim();
  const lower = query.toLowerCase();
  const route = lower.match(/(?:journey|route|from)\s+(?:from\s+)?([a-z-]+)\s+(?:to|into)\s+([a-z-]+)/);
  if (route) return { type: "route", startMood: capitalize(route[1]), destinationMood: capitalize(route[2]), label: `Build a route from ${route[1]} to ${route[2]}` };
  const createPlaylist = query.match(/create (?:a )?playlist (?:called|named)\s+(.+)/i);
  if (createPlaylist) return { type: "create-playlist", name: createPlaylist[1].trim(), label: `Create playlist “${createPlaylist[1].trim()}”` };
  const saveQueue = query.match(/save (?:my|the) queue as\s+(.+)/i);
  if (saveQueue) return { type: "save-queue", name: saveQueue[1].trim(), label: `Save the queue as “${saveQueue[1].trim()}”` };
  const playPlaylist = query.match(/play (?:my )?(.+?) playlist$/i);
  if (playPlaylist) return { type: "play-playlist", name: playPlaylist[1].trim(), label: `Play the “${playPlaylist[1].trim()}” playlist` };
  if (/\b(continue this vibe|make it calmer|raise the energy|focus mix|rediscover)\b/.test(lower)) {
    return { type: "smart-mix", prompt: query, label: `Create a Smart Mix: “${query}”` };
  }
  if (/\b(latest|last|recent)\b/.test(lower) && /\b(replay|memory|moment)\b/.test(lower)) return { type: "replay-latest", label: "Replay the latest memory" };
  if (/\b(constellation|map)\b/.test(lower)) return { type: "navigate", view: "moments", tab: "map", label: "Open your musical memory map" };
  if (/\b(timeline|summer|month|year)\b/.test(lower)) return { type: "navigate", view: "moments", tab: "timeline", label: "Open the Moments timeline" };
  if (/\b(moment|memory|recent)\b/.test(lower)) return { type: "navigate", view: "moments", tab: "recent", label: "Open recent Moments" };
  if (/\b(route|journey)\b/.test(lower)) return { type: "navigate", view: "mixes", tab: "journeys", label: "Open Journey Mixes" };
  if (/\b(playlist|mixes)\b/.test(lower)) return { type: "navigate", view: "mixes", tab: "playlists", label: "Open Mixes" };
  const search = lower.replace(/^(show|find|play|take me back to)\s+/, "").replace(/\b(memories|moments)\b/g, "").trim();
  if (search) return { type: "search", query: search, label: `Search memories for “${search}”` };
  return { type: "unknown", label: "Try mentioning a mood, memory, timeline, map, or route" };
}

export function filterMemories(memories: SongMemory[], options: {
  query?: string;
  mood?: string;
  dateFrom?: string;
  dateTo?: string;
  oldestFirst?: boolean;
}): SongMemory[] {
  const query = options.query?.trim().toLowerCase() ?? "";
  return memories.filter((memory) => {
    const haystack = `${memory.title} ${memory.note} ${memory.trackTitle} ${memory.artist} ${memory.place ?? ""} ${memory.moods.join(" ")} ${memory.sceneTags.join(" ")}`.toLowerCase();
    return (!query || haystack.includes(query))
      && (!options.mood || memory.moods.some((mood) => mood.toLowerCase() === options.mood!.toLowerCase()))
      && (!options.dateFrom || memory.memoryDate >= options.dateFrom)
      && (!options.dateTo || memory.memoryDate <= options.dateTo);
  }).sort((left, right) => (options.oldestFirst ? 1 : -1) * left.memoryDate.localeCompare(right.memoryDate));
}

export function makeBackup(memories: SongMemory[], routes: SavedRoute[], playlists: Playlist[], settings: EchoBackup["settings"]): EchoBackup {
  return {
    format: "echo89-memory-backup",
    version: 2,
    exportedAt: new Date().toISOString(),
    memories: memories.map(({ photoBlob: _photoBlob, ...memory }) => memory),
    routes,
    playlists,
    settings,
  };
}

export function validateBackup(value: unknown): EchoBackup | null {
  if (!value || typeof value !== "object") return null;
  const backup = value as Partial<EchoBackup> & { version?: number; playlists?: unknown };
  if (backup.format !== "echo89-memory-backup" || ![1, 2].includes(backup.version ?? 0) || !Array.isArray(backup.memories) || !Array.isArray(backup.routes)) return null;
  const memories = backup.memories.filter((memory): memory is Omit<SongMemory, "photoBlob"> => {
    if (!memory || typeof memory !== "object") return false;
    const candidate = memory as SongMemory;
    return typeof candidate.id === "string" && typeof candidate.trackId === "string" && typeof candidate.note === "string" && Boolean(validateMemoryDNA(candidate));
  });
  const routes = backup.routes.filter((route): route is SavedRoute => Boolean(route && typeof route.id === "string" && Array.isArray(route.trackIds) && Array.isArray(route.stages)));
  const playlists = Array.isArray(backup.playlists)
    ? backup.playlists.filter((playlist): playlist is Playlist => Boolean(
      playlist
      && typeof playlist === "object"
      && typeof (playlist as Playlist).id === "string"
      && typeof (playlist as Playlist).name === "string"
      && Array.isArray((playlist as Playlist).trackIds),
    ))
    : [];
  return {
    format: "echo89-memory-backup",
    version: 2,
    exportedAt: typeof backup.exportedAt === "string" ? backup.exportedAt : new Date().toISOString(),
    memories,
    routes,
    playlists,
    settings: backup.settings && typeof backup.settings === "object" ? backup.settings : {},
  };
}

export function normalizeMemory(memory: SongMemory): SongMemory {
  const dna = validateMemoryDNA(memory) ?? analyzeMemoryFallback(memory);
  return {
    ...memory,
    ...dna,
    moods: dna.moods,
    sceneTags: dna.sceneTags,
    emotionalProfile: dna.emotionalProfile,
    visualProfile: dna.visualProfile,
    aiStatus: memory.aiStatus ?? "fallback",
    updatedAt: memory.updatedAt || memory.createdAt || new Date().toISOString(),
  };
}
