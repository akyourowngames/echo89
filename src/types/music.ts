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
