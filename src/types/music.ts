export type TrackSource = "demo" | "local";
export type MetadataStatus = "pending" | "embedded" | "enriched" | "fallback" | "failed";
export type RepeatMode = "off" | "all" | "one";

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  year?: number;
  duration?: number;
  url: string;
  cover?: string;
  source: TrackSource;
  objectUrl?: boolean;
  artworkObjectUrl?: boolean;
  fileKey?: string;
  originalFileName?: string;
  fileType?: string;
  fileSize?: number;
  musicBrainzRecordingId?: string;
  musicBrainzReleaseId?: string;
  metadataStatus: MetadataStatus;
  createdAt: string;
}

export interface StoredTrack extends Omit<Track, "url" | "cover" | "objectUrl" | "artworkObjectUrl"> {
  audioBlob?: Blob;
  artworkBlob?: Blob;
  artworkUrl?: string;
}

export interface QueueRecord {
  id?: number;
  position: number;
  trackId: string;
}

export interface SettingRecord {
  key: string;
  value: unknown;
}

export interface PlayerPreferences {
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
}

export interface MetadataEnrichment {
  title: string;
  artist: string;
  album?: string;
  year?: number;
  musicBrainzRecordingId: string;
  musicBrainzReleaseId?: string;
  artworkUrl?: string;
}

export type MemoryAnalysisStatus = "not-requested" | "pending" | "complete" | "fallback" | "failed";

export interface EmotionalProfile {
  energy: number;
  valence: number;
  intensity: number;
  nostalgia: number;
  focus: number;
}

export interface VisualProfile {
  atmosphere: string;
  gradientHint: string;
  motionHint: string;
}

export interface SongMemory {
  id: string;
  trackId: string;
  trackTitle: string;
  artist: string;
  album?: string;
  artworkUrl?: string;
  title: string;
  note: string;
  memoryDate: string;
  approximateTime?: string;
  place?: string;
  people?: string[];
  photoBlob?: Blob;
  playbackTimestamp?: number;
  moods: string[];
  sceneTags: string[];
  emotionalProfile: EmotionalProfile;
  visualProfile: VisualProfile;
  aiStatus: MemoryAnalysisStatus;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryDNA {
  moods: string[];
  sceneTags: string[];
  emotionalProfile: EmotionalProfile;
  visualProfile: VisualProfile;
}

export interface SonicProfile {
  trackId: string;
  energy: number;
  brightness: number;
  texture: number;
  rhythmicity: number;
  status: "analyzed" | "estimated" | "unavailable";
  analysisVersion: number;
  updatedAt: string;
}

export interface RouteStage {
  trackId: string;
  label: string;
  reason: string;
  target: EmotionalProfile;
  score: number;
}

export interface SavedRoute {
  id: string;
  title: string;
  startMemoryId?: string;
  destinationMemoryId?: string;
  startMood?: string;
  destinationMood?: string;
  trackIds: string[];
  seed: string;
  generationVersion: number;
  stages: RouteStage[];
  createdAt: string;
}

export interface EchoBackup {
  format: "echo89-memory-backup";
  version: 1;
  exportedAt: string;
  memories: Array<Omit<SongMemory, "photoBlob">>;
  routes: SavedRoute[];
  settings: {
    theme?: string;
    preferences?: PlayerPreferences;
  };
}

export type AppView = "player" | "library" | "memories" | "timeline" | "routes";
