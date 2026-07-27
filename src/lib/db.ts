"use client";

import Dexie, { Table } from "dexie";
import {
  ListeningEvent,
  Playlist,
  QueueRecord,
  SavedRoute,
  SettingRecord,
  SongMemory,
  SonicProfile,
  StoredTrack,
} from "@/types/music";
import { normalizeMemory } from "@/lib/memory";

class Echo89Database extends Dexie {
  tracks!: Table<StoredTrack, string>;
  settings!: Table<SettingRecord, string>;
  queue!: Table<QueueRecord, number>;
  memories!: Table<SongMemory, string>;
  sonicProfiles!: Table<SonicProfile, string>;
  routes!: Table<SavedRoute, string>;
  playlists!: Table<Playlist, string>;
  listeningEvents!: Table<ListeningEvent, string>;

  constructor() {
    // Keep the original physical database name so existing local libraries
    // survive the product branding migration from Echo98 to Echo89.
    super("echo98-local-library");
    this.version(1).stores({
      tracks: "id, fileKey, source, createdAt, title, artist, album",
      settings: "key",
      queue: "++id, position, trackId",
    });
    this.version(2).stores({
      tracks: "id, fileKey, source, createdAt, title, artist, album",
      settings: "key",
      queue: "++id, position, trackId",
      memories: "id, trackId, memoryDate, createdAt, updatedAt, *moods, isDemo",
      sonicProfiles: "trackId, status, analysisVersion, updatedAt",
      routes: "id, createdAt, startMemoryId, destinationMemoryId, *trackIds",
    }).upgrade(async (transaction) => {
      const memories = transaction.table<SongMemory, string>("memories");
      await memories.toCollection().modify((memory) => {
        Object.assign(memory, normalizeMemory(memory));
      });
    });
    this.version(3).stores({
      tracks: "id, fileKey, source, createdAt, title, artist, album",
      settings: "key",
      queue: "++id, position, trackId",
      memories: "id, trackId, memoryDate, createdAt, updatedAt, *moods, isDemo",
      sonicProfiles: "trackId, status, analysisVersion, updatedAt",
      routes: "id, createdAt, startMemoryId, destinationMemoryId, *trackIds",
      playlists: "id, name, type, createdAt, updatedAt, *trackIds",
      listeningEvents: "id, trackId, startedAt, completedAt, source, playlistId, routeId",
    });
  }
}

export const echoDb = typeof window === "undefined" ? null : new Echo89Database();

export async function saveSetting<T>(key: string, value: T): Promise<void> {
  await echoDb?.settings.put({ key, value });
}

export async function readSetting<T>(key: string): Promise<T | undefined> {
  return (await echoDb?.settings.get(key))?.value as T | undefined;
}
