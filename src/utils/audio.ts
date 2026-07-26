import { parseBlob } from "music-metadata";
import { StoredTrack, Track } from "@/types/music";

const supportedAudio = new Set(["audio/mpeg", "audio/mp3", "audio/wav", "audio/ogg", "audio/x-wav", "audio/mp4", "audio/aac", "audio/flac", "audio/webm"]);

export function isSupportedAudio(file: File): boolean {
  return supportedAudio.has(file.type) || file.type.startsWith("audio/");
}

export function fingerprintFile(file: File): string {
  return `${file.name.toLowerCase()}-${file.size}-${file.type}-${file.lastModified}`;
}

export function cleanTrackTitle(fileName: string): string {
  return fileName
    .replace(/\.[^/.]+$/, "")
    .replace(/\((?:www\.)?[\w.-]+\.(?:com|net|org|pm|io)\)/gi, "")
    .replace(/\[(?:www\.)?[\w.-]+\.(?:com|net|org|pm|io)\]/gi, "")
    .replace(/^\s*\d{1,3}[.\s_-]+/, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim() || "Untitled local track";
}

export function filenameMetadata(fileName: string): { title: string; artist?: string } {
  const cleaned = cleanTrackTitle(fileName);
  const split = cleaned.split(/\s+-\s+|\s+–\s+|\s+—\s+/).map((part) => part.trim()).filter(Boolean);
  if (split.length >= 2) return { artist: split[0], title: split.slice(1).join(" - ") };
  return { title: cleaned };
}

function artworkFromMetadata(data?: Uint8Array, format?: string): Blob | undefined {
  if (!data?.byteLength) return undefined;
  return new Blob([data.buffer as ArrayBuffer], { type: format || "image/jpeg" });
}

export async function parseLocalTrack(file: File): Promise<{ track: Track; audioBlob: Blob; artworkBlob?: Blob }> {
  const fallback = filenameMetadata(file.name);
  const fallbackTitle = fallback.title;
  const fingerprint = fingerprintFile(file);
  let metadataStatus: Track["metadataStatus"] = "fallback";
  let title = fallbackTitle;
  let artist = fallback.artist || "On this device";
  let album: string | undefined;
  let year: number | undefined;
  let duration: number | undefined;
  let artworkBlob: Blob | undefined;

  try {
    const metadata = await parseBlob(file, { duration: true, skipCovers: false });
    title = metadata.common.title?.trim() || fallbackTitle;
    artist = metadata.common.artist?.trim() || artist;
    album = metadata.common.album?.trim() || undefined;
    year = metadata.common.year || undefined;
    duration = metadata.format.duration && Number.isFinite(metadata.format.duration) ? metadata.format.duration : undefined;
    const picture = metadata.common.picture?.[0];
    artworkBlob = artworkFromMetadata(picture?.data, picture?.format);
    metadataStatus = title !== fallbackTitle || artist !== "On this device" || Boolean(artworkBlob) ? "embedded" : "fallback";
  } catch {
    metadataStatus = "failed";
  }

  return {
    audioBlob: file,
    artworkBlob,
    track: {
      id: `local-${fingerprint}`,
      title,
      artist,
      album,
      year,
      duration,
      url: URL.createObjectURL(file),
      source: "local",
      objectUrl: true,
      fileKey: fingerprint,
      originalFileName: file.name,
      fileType: file.type,
      fileSize: file.size,
      metadataStatus,
      createdAt: new Date().toISOString(),
      cover: artworkBlob ? URL.createObjectURL(artworkBlob) : undefined,
      artworkObjectUrl: Boolean(artworkBlob),
    },
  };
}

export function toStoredTrack(track: Track, audioBlob?: Blob, artworkBlob?: Blob): StoredTrack {
  const { url: _url, cover: _cover, objectUrl: _objectUrl, artworkObjectUrl: _artworkObjectUrl, ...record } = track;
  return { ...record, audioBlob, artworkBlob };
}

export function fromStoredTrack(record: StoredTrack): Track {
  const audioUrl = record.audioBlob ? URL.createObjectURL(record.audioBlob) : "";
  const artworkUrl = record.artworkBlob ? URL.createObjectURL(record.artworkBlob) : record.artworkUrl;
  return { ...record, url: audioUrl, cover: artworkUrl, objectUrl: Boolean(audioUrl), artworkObjectUrl: Boolean(record.artworkBlob) };
}

export function revokeTrackUrls(track: Track): void {
  if (track.objectUrl && track.url) URL.revokeObjectURL(track.url);
  if (track.artworkObjectUrl && track.cover) URL.revokeObjectURL(track.cover);
}

export function getAudioDuration(url: string): Promise<number | undefined> {
  return new Promise((resolve) => {
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    audio.onloadedmetadata = () => { resolve(Number.isFinite(audio.duration) ? audio.duration : undefined); audio.remove(); };
    audio.onerror = () => { resolve(undefined); audio.remove(); };
    audio.src = url;
  });
}

export function formatDuration(duration?: number): string {
  if (!duration || !Number.isFinite(duration)) return "--:--";
  const minutes = Math.floor(duration / 60);
  const seconds = Math.floor(duration % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}
