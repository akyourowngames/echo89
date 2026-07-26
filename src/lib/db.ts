"use client";

import Dexie, { Table } from "dexie";
import { QueueRecord, SettingRecord, StoredTrack } from "@/types/music";

class Echo98Database extends Dexie {
  tracks!: Table<StoredTrack, string>;
  settings!: Table<SettingRecord, string>;
  queue!: Table<QueueRecord, number>;

  constructor() {
    super("echo98-local-library");
    this.version(1).stores({
      tracks: "id, fileKey, source, createdAt, title, artist, album",
      settings: "key",
      queue: "++id, position, trackId",
    });
  }
}

export const echoDb = typeof window === "undefined" ? null : new Echo98Database();

export async function saveSetting<T>(key: string, value: T): Promise<void> {
  await echoDb?.settings.put({ key, value });
}

export async function readSetting<T>(key: string): Promise<T | undefined> {
  return (await echoDb?.settings.get(key))?.value as T | undefined;
}
