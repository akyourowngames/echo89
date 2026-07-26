"use client";

import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CommandBar } from "@/components/CommandBar";
import { MemoryCaptureDialog, MemoryDraft } from "@/components/MemoryCaptureDialog";
import { MemoryConstellation } from "@/components/MemoryConstellation";
import { MemoryReplayOverlay } from "@/components/MemoryReplayOverlay";
import { MemoryRoutes } from "@/components/MemoryRoutes";
import { RouteJourneyOverlay } from "@/components/RouteJourneyOverlay";
import { MemoryTimeline } from "@/components/MemoryTimeline";
import { MusicLibrary, LibrarySort } from "@/components/MusicLibrary";
import { RetroPlayer } from "@/components/RetroPlayer";
import { StorageIndicator } from "@/components/StorageIndicator";
import { Theme, ThemeSwitcher } from "@/components/ThemeSwitcher";
import { demoTracks } from "@/data/demoTracks";
import { echoDb, readSetting, saveSetting } from "@/lib/db";
import {
  CommandIntent,
  analyzeMemoryFallback,
  generateMemoryRoute,
  makeBackup,
  validateBackup,
  validateMemoryDNA,
} from "@/lib/memory";
import {
  AppView,
  EmotionalProfile,
  MetadataEnrichment,
  PlayerPreferences,
  SavedRoute,
  SongMemory,
  SonicProfile,
  StoredTrack,
  Track,
} from "@/types/music";
import { fromStoredTrack, isSupportedAudio, parseLocalTrack, revokeTrackUrls, toStoredTrack } from "@/utils/audio";

const themes: Record<Theme, { label: string; description: string }> = {
  neon: { label: "Neon Night", description: "Voltage after dark" },
  silver: { label: "Silver Desktop", description: "Chrome and daylight" },
  midnight: { label: "Midnight Blue", description: "Deep blue frequency" },
};

const defaultPreferences: PlayerPreferences = { volume: 0.78, muted: false, shuffle: false, repeat: "off" };

function moodProfile(mood: string): EmotionalProfile {
  return analyzeMemoryFallback({ note: mood, moods: mood ? [mood] : ["Reflective"] }).emotionalProfile;
}

export default function Home() {
  const [view, setView] = useState<AppView>("player");
  const [theme, setTheme] = useState<Theme>("neon");
  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const [queueIds, setQueueIds] = useState<string[]>(demoTracks.map((track) => track.id));
  const [activeId, setActiveId] = useState(demoTracks[0].id);
  const [preferences, setPreferences] = useState<PlayerPreferences>(defaultPreferences);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<LibrarySort>("recent");
  const [notice, setNotice] = useState("Ready for a little time travel.");
  const [autoplayRequest, setAutoplayRequest] = useState(0);
  const [seekRequest, setSeekRequest] = useState<{ trackId: string; time: number; nonce: number }>();
  const [hydrated, setHydrated] = useState(false);
  const [storage, setStorage] = useState<{ usage?: number; quota?: number }>({});
  const [enriching, setEnriching] = useState<Set<string>>(new Set());
  const [memories, setMemories] = useState<SongMemory[]>([]);
  const [routes, setRoutes] = useState<SavedRoute[]>([]);
  const [sonicProfiles, setSonicProfiles] = useState<Record<string, SonicProfile>>({});
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureTimestamp, setCaptureTimestamp] = useState(0);
  const [editingMemory, setEditingMemory] = useState<SongMemory>();
  const [replayMemory, setReplayMemory] = useState<SongMemory>();
  const [routeStartId, setRouteStartId] = useState<string>();
  const [routeDestinationId, setRouteDestinationId] = useState<string>();
  const [activeRoute, setActiveRoute] = useState<SavedRoute>();
  const [journeyOpen, setJourneyOpen] = useState(false);
  const [recentTrackIds, setRecentTrackIds] = useState<string[]>([]);
  const [timelineSearch, setTimelineSearch] = useState("");
  const [online, setOnline] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);
  const localTracksRef = useRef<Track[]>([]);

  const library = useMemo(() => [...demoTracks, ...localTracks], [localTracks]);
  const activeTrack = library.find((track) => track.id === activeId) ?? library[0];
  const queue = useMemo(() => queueIds.map((id) => library.find((track) => track.id === id)).filter((track): track is Track => Boolean(track)), [library, queueIds]);
  const playerQueue = queue.length ? queue : activeTrack ? [activeTrack] : [];
  const captureTrack = useMemo<Track | undefined>(() => {
    if (!editingMemory) return activeTrack;
    return library.find((track) => track.id === editingMemory.trackId) ?? {
      id: editingMemory.trackId,
      title: editingMemory.trackTitle,
      artist: editingMemory.artist,
      album: editingMemory.album,
      url: "",
      source: "local",
      metadataStatus: "fallback",
      createdAt: editingMemory.createdAt,
    };
  }, [activeTrack, editingMemory, library]);

  const updateStorageEstimate = useCallback(async () => {
    if (!navigator.storage?.estimate) return;
    const estimate = await navigator.storage.estimate();
    setStorage({ usage: estimate.usage, quota: estimate.quota });
  }, []);

  const updateTrack = useCallback((id: string, update: Partial<Track>) => {
    setLocalTracks((current) => current.map((track) => track.id === id ? { ...track, ...update } : track));
    const db = echoDb;
    if (!db) return;
    void db.tracks.get(id).then((stored) => {
      if (!stored) return;
      const { url: _url, cover, objectUrl: _objectUrl, artworkObjectUrl: _artworkObjectUrl, ...persistedUpdate } = update;
      const artworkUrl = cover && !cover.startsWith("blob:") ? cover : stored.artworkUrl;
      void db.tracks.put({ ...stored, ...persistedUpdate, artworkUrl } as StoredTrack);
    });
  }, []);

  const enrichTrack = useCallback(async (track: Track, silent = false) => {
    if (track.source !== "local") return;
    if (track.cover && track.metadataStatus === "embedded") {
      if (!silent) setNotice("This file already contains embedded artwork and metadata.");
      return;
    }
    setEnriching((current) => new Set(current).add(track.id));
    try {
      const response = await fetch("/api/music/metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: track.title, artist: track.artist, album: track.album, originalFileName: track.originalFileName }),
      });
      const payload = await response.json() as { match?: MetadataEnrichment | null; error?: string };
      if (!response.ok || !payload.match) {
        updateTrack(track.id, { metadataStatus: "failed" });
        if (!silent) setNotice(payload.error || "No confident artwork match was found. Your local metadata was kept.");
        return;
      }
      const match = payload.match;
      updateTrack(track.id, { ...match, cover: track.cover || match.artworkUrl, metadataStatus: "enriched" });
      if (!silent) setNotice(`Artwork and metadata found for ${match.title}. Only text metadata was shared.`);
    } catch {
      updateTrack(track.id, { metadataStatus: "failed" });
      if (!silent) setNotice("Artwork lookup is offline. Playback and local metadata still work.");
    } finally {
      setEnriching((current) => { const next = new Set(current); next.delete(track.id); return next; });
    }
  }, [updateTrack]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    setOnline(navigator.onLine);
    const refresh = () => setOnline(navigator.onLine);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    return () => { window.removeEventListener("online", refresh); window.removeEventListener("offline", refresh); };
  }, []);

  useEffect(() => { localTracksRef.current = localTracks; }, [localTracks]);

  useEffect(() => {
    const hydrate = async () => {
      if (!echoDb) { setHydrated(true); return; }
      try {
        const [storedTracks, storedQueue, storedMemories, storedRoutes, storedSonicProfiles, savedTheme, savedPreferences, savedActiveId, savedRecentTrackIds] = await Promise.all([
          echoDb.tracks.toArray(),
          echoDb.queue.orderBy("position").toArray(),
          echoDb.memories.toArray(),
          echoDb.routes.orderBy("createdAt").reverse().toArray(),
          echoDb.sonicProfiles.toArray(),
          readSetting<Theme>("theme"),
          readSetting<PlayerPreferences>("player-preferences"),
          readSetting<string>("active-track"),
          readSetting<string[]>("recent-track-ids"),
        ]);
        const restoredTracks = storedTracks.map(fromStoredTrack).filter((track) => Boolean(track.url));
        const available = [...demoTracks, ...restoredTracks];
        const restoredQueue = storedQueue.map((entry) => entry.trackId).filter((id) => available.some((track) => track.id === id));
        const staleDemoMemoryIds = storedMemories.filter((memory) => memory.isDemo || memory.id.startsWith("demo-memory-")).map((memory) => memory.id);
        const initialMemories = storedMemories.filter((memory) => !staleDemoMemoryIds.includes(memory.id));
        if (staleDemoMemoryIds.length) await echoDb.memories.bulkDelete(staleDemoMemoryIds);
        setLocalTracks(restoredTracks);
        setMemories(initialMemories);
        setRoutes(storedRoutes);
        setSonicProfiles(Object.fromEntries(storedSonicProfiles.map((profile) => [profile.trackId, profile])));
        if (restoredQueue.length) setQueueIds(restoredQueue);
        if (savedTheme && themes[savedTheme]) setTheme(savedTheme);
        if (savedPreferences) setPreferences({ ...defaultPreferences, ...savedPreferences });
        if (savedActiveId && available.some((track) => track.id === savedActiveId)) setActiveId(savedActiveId);
        if (Array.isArray(savedRecentTrackIds)) setRecentTrackIds(savedRecentTrackIds.filter((id): id is string => typeof id === "string").slice(0, 20));
        await updateStorageEstimate();
        restoredTracks.filter((track) => !track.cover).forEach((track) => { void enrichTrack(track, true); });
      } catch {
        setNotice("Local storage is unavailable. You can still play music this session.");
      } finally {
        setHydrated(true);
      }
    };
    void hydrate();
  }, [enrichTrack, updateStorageEstimate]);

  useEffect(() => () => localTracksRef.current.forEach(revokeTrackUrls), []);

  useEffect(() => {
    if (!hydrated) return;
    void saveSetting("theme", theme);
    void saveSetting("player-preferences", preferences);
    void saveSetting("active-track", activeId);
    void saveSetting("recent-track-ids", recentTrackIds);
  }, [activeId, hydrated, preferences, recentTrackIds, theme]);

  useEffect(() => {
    const db = echoDb;
    if (!hydrated || !db) return;
    void db.transaction("rw", db.queue, async () => {
      await db.queue.clear();
      await db.queue.bulkAdd(queueIds.map((trackId, position) => ({ trackId, position })));
    });
  }, [hydrated, queueIds]);

  const handleImport = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) { setNotice("Choose one or more audio files to start your local collection."); return; }
    const existingKeys = new Set(localTracks.map((track) => track.fileKey));
    const accepted = files.filter(isSupportedAudio).filter((file) => !existingKeys.has(`${file.name.toLowerCase()}-${file.size}-${file.type}-${file.lastModified}`));
    if (!accepted.length) {
      setNotice(files.some((file) => !isSupportedAudio(file)) ? "No supported audio files were found." : "Those files are already in your local collection.");
      event.target.value = "";
      return;
    }
    const parsed = await Promise.allSettled(accepted.map(parseLocalTrack));
    const successful = parsed.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
    if (!successful.length) { setNotice("Those files could not be read. Try a different audio format."); event.target.value = ""; return; }
    const tracks = successful.map((item) => item.track);
    setLocalTracks((current) => [...current, ...tracks]);
    if (echoDb) {
      try {
        await echoDb.tracks.bulkPut(successful.map((item) => toStoredTrack(item.track, item.audioBlob, item.artworkBlob)));
        await updateStorageEstimate();
      } catch (error) {
        setNotice(error instanceof DOMException && error.name === "QuotaExceededError" ? "Browser storage is full. The tracks remain available for this session." : "Tracks imported, but could not be saved for the next visit.");
      }
    }
    tracks.filter((track) => !track.cover).forEach((track) => { void enrichTrack(track, true); });
    setNotice(`${tracks.length} local ${tracks.length === 1 ? "track" : "tracks"} added. Coverless files are being matched automatically.`);
    event.target.value = "";
  }, [enrichTrack, localTracks, updateStorageEstimate]);

  const playTrack = useCallback((track: Track) => {
    setQueueIds((current) => [track.id, ...current.filter((id) => id !== track.id)]);
    setActiveId(track.id);
    setAutoplayRequest((request) => request + 1);
    setView("player");
    setNotice(`Now loading ${track.title}.`);
  }, []);

  const rememberPlayback = useCallback((trackId: string) => {
    setRecentTrackIds((current) => [trackId, ...current.filter((id) => id !== trackId)].slice(0, 20));
  }, []);

  const openTrack = useCallback((trackId: string) => {
    const track = library.find((item) => item.id === trackId);
    if (track) playTrack(track);
    else setNotice("That memory is safe, but its track needs to be re-imported.");
  }, [library, playTrack]);

  const addToQueue = useCallback((track: Track) => {
    setQueueIds((current) => current.includes(track.id) ? current : [...current, track.id]);
    setNotice(`${track.title} added to the queue.`);
  }, []);

  const removeFromQueue = useCallback((trackId: string) => {
    setQueueIds((current) => current.filter((id) => id !== trackId));
    if (trackId === activeId) setNotice("Removed from queue. The current audio will finish normally.");
  }, [activeId]);

  const clearQueue = useCallback(() => {
    setQueueIds([]);
    setNotice("Queue cleared. The current track stays on deck.");
  }, []);

  const removeFromLibrary = useCallback(async (track: Track) => {
    if (track.source === "demo") return;
    revokeTrackUrls(track);
    setLocalTracks((current) => current.filter((item) => item.id !== track.id));
    setQueueIds((current) => current.filter((id) => id !== track.id));
    if (activeId === track.id) setActiveId(demoTracks[0].id);
    try {
      await echoDb?.tracks.delete(track.id);
      await updateStorageEstimate();
      setNotice(`${track.title} removed. Its memories remain in your timeline.`);
    } catch { setNotice("The track left the library, but browser storage could not be updated."); }
  }, [activeId, updateStorageEstimate]);

  const openCapture = useCallback((timestamp: number) => {
    setEditingMemory(undefined);
    setCaptureTimestamp(timestamp);
    setCaptureOpen(true);
  }, []);

  const saveMemory = useCallback(async (draft: MemoryDraft) => {
    if (!captureTrack) return;
    const now = new Date().toISOString();
    const fallback = analyzeMemoryFallback(draft);
    const remoteArtwork = captureTrack.cover && !captureTrack.cover.startsWith("blob:") ? captureTrack.cover : undefined;
    const memory: SongMemory = {
      id: editingMemory?.id ?? `memory-${crypto.randomUUID()}`,
      trackId: editingMemory?.trackId ?? captureTrack.id,
      trackTitle: editingMemory?.trackTitle ?? captureTrack.title,
      artist: editingMemory?.artist ?? captureTrack.artist,
      album: editingMemory?.album ?? captureTrack.album,
      artworkUrl: editingMemory?.artworkUrl ?? remoteArtwork,
      title: draft.title || `${captureTrack.title} — ${new Date(`${draft.memoryDate}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`,
      note: draft.note,
      memoryDate: draft.memoryDate,
      approximateTime: draft.approximateTime,
      place: draft.place,
      people: draft.people,
      photoBlob: draft.photoBlob,
      playbackTimestamp: draft.playbackTimestamp,
      moods: fallback.moods,
      sceneTags: fallback.sceneTags,
      emotionalProfile: fallback.emotionalProfile,
      visualProfile: fallback.visualProfile,
      aiStatus: "pending",
      isDemo: editingMemory?.isDemo ? false : undefined,
      createdAt: editingMemory?.createdAt ?? now,
      updatedAt: now,
    };

    try {
      await echoDb?.memories.put(memory);
      setMemories((current) => [memory, ...current.filter((item) => item.id !== memory.id)]);
      const locallyAnalyzed = { ...memory, aiStatus: "fallback" as const };
      await echoDb?.memories.put(locallyAnalyzed);
      setMemories((current) => current.map((item) => item.id === memory.id ? locallyAnalyzed : item));
      setCaptureOpen(false);
      setEditingMemory(undefined);
      setNotice("Memory saved locally. Deterministic Memory DNA is ready.");

      void fetch("/api/memories/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: memory.title,
          note: memory.note,
          moods: draft.moods,
          place: memory.place,
          trackTitle: memory.trackTitle,
          artist: memory.artist,
          album: memory.album,
        }),
      }).then(async (response) => {
        const payload = await response.json() as { dna?: unknown; model?: string; error?: string };
        if (!response.ok) {
          const failed: SongMemory = { ...locallyAnalyzed, aiStatus: "failed", updatedAt: new Date().toISOString() };
          await echoDb?.memories.put(failed);
          setMemories((current) => current.map((item) => item.id === failed.id ? failed : item));
          setNotice(payload.error || "Kilo could not enrich this moment. Local Memory DNA remains active.");
          return;
        }
        const dna = validateMemoryDNA(payload.dna);
        if (!dna) return;
        const enriched: SongMemory = { ...locallyAnalyzed, ...dna, aiStatus: "complete", updatedAt: new Date().toISOString() };
        await echoDb?.memories.put(enriched);
        setMemories((current) => current.map((item) => item.id === enriched.id ? enriched : item));
        setNotice(`Kilo enriched this memory${payload.model ? ` with ${payload.model}` : ""}.`);
      }).catch(async () => {
        const failed: SongMemory = { ...locallyAnalyzed, aiStatus: "failed", updatedAt: new Date().toISOString() };
        await echoDb?.memories.put(failed);
        setMemories((current) => current.map((item) => item.id === failed.id ? failed : item));
        setNotice("Kilo is unreachable. Local Memory DNA remains active.");
      });
    } catch (error) {
      setNotice(error instanceof DOMException && error.name === "QuotaExceededError" ? "Browser storage is full. Export your memories, then free some local space." : "This memory could not be saved. Your note remains open.");
    }
  }, [captureTrack, editingMemory]);

  const replayMoment = useCallback((memory: SongMemory) => {
    setReplayMemory(memory);
    const track = library.find((item) => item.id === memory.trackId);
    if (!track) { setNotice("The memory is open, but its audio needs to be re-imported."); setView("player"); return; }
    setQueueIds((current) => [track.id, ...current.filter((id) => id !== track.id)]);
    setActiveId(track.id);
    setSeekRequest({ trackId: track.id, time: memory.playbackTimestamp ?? 0, nonce: Date.now() });
    setAutoplayRequest((request) => request + 1);
    setView("player");
    setNotice(`Replaying “${memory.title}”.`);
  }, [library]);

  const editMemory = useCallback((memory: SongMemory) => {
    setEditingMemory(memory);
    setCaptureTimestamp(memory.playbackTimestamp ?? 0);
    setCaptureOpen(true);
  }, []);

  const deleteMemory = useCallback(async (memory: SongMemory) => {
    if (!window.confirm(`Delete “${memory.title}”? The associated song will stay in your library.`)) return;
    await echoDb?.memories.delete(memory.id);
    setMemories((current) => current.filter((item) => item.id !== memory.id));
    if (replayMemory?.id === memory.id) setReplayMemory(undefined);
    setNotice("Memory deleted. The song was not touched.");
  }, [replayMemory?.id]);

  const generateRoute = useCallback(async (input: { startMemoryId?: string; destinationMemoryId?: string; startMood?: string; destinationMood?: string; count: number }): Promise<SavedRoute | null> => {
    if (!library.length) { setNotice("Import or restore a track before generating a route."); return null; }
    const startMemory = memories.find((memory) => memory.id === input.startMemoryId);
    const destinationMemory = memories.find((memory) => memory.id === input.destinationMemoryId);
    const start = startMemory?.emotionalProfile ?? moodProfile(input.startMood ?? "Reflective");
    const destination = destinationMemory?.emotionalProfile ?? moodProfile(input.destinationMood ?? "Hopeful");
    const startLabel = startMemory?.title ?? input.startMood ?? "Origin";
    const destinationLabel = destinationMemory?.title ?? input.destinationMood ?? "Destination";
    const seed = `${startMemory?.id ?? input.startMood}|${destinationMemory?.id ?? input.destinationMood}|${input.count}|${library.map((track) => track.id).sort().join(",")}`;
    const generated = generateMemoryRoute({ tracks: library, memories, start, destination, count: input.count, seed, sonicProfiles, recentTrackIds });
    const route: SavedRoute = {
      ...generated,
      id: `route-${crypto.randomUUID()}`,
      title: `From ${startLabel} to ${destinationLabel}`,
      startMemoryId: startMemory?.id,
      destinationMemoryId: destinationMemory?.id,
      startMood: input.startMood,
      destinationMood: input.destinationMood,
      createdAt: new Date().toISOString(),
    };
    await echoDb?.routes.put(route);
    setRoutes((current) => [route, ...current]);
    setNotice(`Route saved with ${route.trackIds.length} reproducible stages.`);
    return route;
  }, [library, memories, recentTrackIds, sonicProfiles]);

  const saveSonicProfile = useCallback((profile: SonicProfile) => {
    setSonicProfiles((current) => ({ ...current, [profile.trackId]: profile }));
    void echoDb?.sonicProfiles.put(profile);
  }, []);

  const startRoute = useCallback((route: SavedRoute) => {
    const routeTracks = route.trackIds.map((id) => library.find((track) => track.id === id)).filter((track): track is Track => Boolean(track));
    const firstPlayable = routeTracks.find((track) => Boolean(track.url));
    if (!firstPlayable) { setNotice("This route has no available audio. Re-import one of its tracks."); return; }
    setQueueIds(routeTracks.map((track) => track.id));
    setActiveId(firstPlayable.id);
    setActiveRoute(route);
    setJourneyOpen(true);
    setReplayMemory(undefined);
    setAutoplayRequest((request) => request + 1);
    setView("player");
    setNotice(`Route mode started: ${route.title}.`);
  }, [library]);

  const deleteRoute = useCallback(async (route: SavedRoute) => {
    if (!window.confirm(`Delete route “${route.title}”?`)) return;
    await echoDb?.routes.delete(route.id);
    setRoutes((current) => current.filter((item) => item.id !== route.id));
    if (activeRoute?.id === route.id) { setActiveRoute(undefined); setJourneyOpen(false); }
  }, [activeRoute?.id]);

  const exportData = useCallback(() => {
    const backup = makeBackup(memories, routes, { theme, preferences });
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `echo89-memory-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setNotice("Memory backup exported. Audio and photos were intentionally excluded.");
  }, [memories, preferences, routes, theme]);

  const importData = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const backup = validateBackup(JSON.parse(await file.text()));
      if (!backup) { setNotice("That file is not a valid Echo89 memory backup."); return; }
      const memoryMap = new Map(memories.map((memory) => [memory.id, memory]));
      backup.memories.forEach((memory) => {
        const existing = memoryMap.get(memory.id);
        if (!existing || memory.updatedAt > existing.updatedAt) memoryMap.set(memory.id, memory);
      });
      const routeMap = new Map(routes.map((route) => [route.id, route]));
      backup.routes.forEach((route) => { if (!routeMap.has(route.id)) routeMap.set(route.id, route); });
      const mergedMemories = [...memoryMap.values()];
      const mergedRoutes = [...routeMap.values()];
      await echoDb?.memories.bulkPut(mergedMemories);
      await echoDb?.routes.bulkPut(mergedRoutes);
      const importedTheme = backup.settings.theme;
      const importedPreferences = backup.settings.preferences;
      if (importedTheme && importedTheme in themes) {
        setTheme(importedTheme as Theme);
        await saveSetting("theme", importedTheme);
      }
      if (importedPreferences && typeof importedPreferences === "object") {
        const restoredPreferences = { ...defaultPreferences, ...importedPreferences };
        setPreferences(restoredPreferences);
        await saveSetting("player-preferences", restoredPreferences);
      }
      setMemories(mergedMemories);
      setRoutes(mergedRoutes);
      setNotice(`Imported ${backup.memories.length} memories and restored available settings.`);
    } catch {
      setNotice("That backup could not be read. No existing data was changed.");
    }
  }, [memories, routes]);

  const executeCommand = useCallback((intent: CommandIntent) => {
    if (intent.type === "navigate") { setView(intent.view); return; }
    if (intent.type === "search") { setTimelineSearch(intent.query); setView("timeline"); return; }
    if (intent.type === "replay-latest") {
      const latest = memories.slice().sort((left, right) => right.memoryDate.localeCompare(left.memoryDate))[0];
      if (latest) replayMoment(latest); else setNotice("Capture a memory before trying to replay one.");
      return;
    }
    if (intent.type === "route") {
      setView("routes");
      void generateRoute({ startMood: intent.startMood, destinationMood: intent.destinationMood, count: Math.min(5, library.length) });
    }
  }, [generateRoute, library.length, memories, replayMoment]);

  const requestPersistentStorage = async () => {
    if (!navigator.storage?.persist) { setNotice("Persistent storage is not available in this browser."); return; }
    const granted = await navigator.storage.persist();
    setNotice(granted ? "Browser storage protection enabled for Echo89." : "Your browser will manage storage automatically.");
    await updateStorageEstimate();
  };

  const activeRouteStage = activeRoute?.stages.findIndex((stage) => stage.trackId === activeId) ?? -1;

  return <main className="app-shell">
    <video className="hero-video" autoPlay muted loop playsInline poster="/echo89-still.png" aria-hidden="true"><source src="/video/echo89-sunset.mp4" type="video/mp4" /></video>
    <div className="video-wash" /><div className="grain" aria-hidden="true" />
    <div className="particle-field" aria-hidden="true">{Array.from({ length: 24 }, (_, index) => <span key={index} style={{ "--i": index } as React.CSSProperties} />)}</div>

    <header className="topbar">
      <button className="brand brand-button" onClick={() => setView("player")} aria-label="Echo89 home"><span className="brand-mark"><i /><i /><i /></span><span>ECHO<span>89</span></span></button>
      <div className="topbar-center"><span className={online ? "live-dot" : "live-dot offline"} /> {online ? "LOCAL FREQUENCY" : "OFFLINE · LOCAL MODE"} <span className="topbar-slash">/</span> 2026</div>
      <div className="topbar-actions"><CommandBar onExecute={executeCommand} /><button className="import-top" onClick={() => inputRef.current?.click()}><span>+</span> Import music</button></div>
    </header>

    <div className="workspace">
      <aside className="sidebar"><nav aria-label="Main navigation">
        {([
          ["player", "01", "Player", ""],
          ["library", "02", "Library", library.length.toString()],
          ["memories", "03", "Memories", memories.length.toString()],
          ["timeline", "04", "Timeline", memories.length.toString()],
          ["routes", "05", "Routes", routes.length.toString()],
        ] as Array<[AppView, string, string, string]>).map(([key, index, label, count]) => <button key={key} onClick={() => setView(key)} className={view === key ? "nav-item active" : "nav-item"}><span>{index}</span>{label}{count && <b>{count}</b>}</button>)}
      </nav><div className="sidebar-bottom"><p>YOUR DEVICE<br />YOUR SOUND<br />YOUR MEMORIES</p><div className="storage-line"><i /> 100% local</div><div className="data-actions"><button onClick={exportData}>Export memories</button><button onClick={() => backupInputRef.current?.click()}>Import backup</button></div></div></aside>

      <section className="content">
        {(view === "player" || view === "library") && <div className="intro-row"><div><p className="eyebrow">PERSONAL AUDIO ARCHIVE</p><h1>Play the songs.<br /><em>Keep the feeling.</em></h1></div><div className="intro-copy">Classic music players played files.<br />Echo89 remembers what they meant.</div></div>}

        {activeTrack && <section id="player" className={view === "player" ? "player-stage" : "player-stage player-stage-background"} aria-label="Music player" aria-hidden={view !== "player"}><div className="stage-label"><span>NOW PLAYING</span><span>{String(Math.max(0, playerQueue.findIndex((track) => track.id === activeTrack.id)) + 1).padStart(2, "0")} / {String(playerQueue.length).padStart(2, "0")}</span></div>
          <RetroPlayer tracks={playerQueue} activeTrack={activeTrack} onTrackChange={setActiveId} onPlaybackStart={rememberPlayback} onNotice={setNotice} autoplayRequest={autoplayRequest} seekRequest={seekRequest} preferences={preferences} onPreferencesChange={setPreferences} onRemoveFromQueue={removeFromQueue} onClearQueue={clearQueue} onAddMemory={openCapture} onSonicProfile={saveSonicProfile} />
          {activeRoute && <div className="route-mode-banner"><div><p>MEMORY ROUTE ACTIVE</p><strong>{activeRoute.title}</strong></div><div><span>Stage {Math.max(1, activeRouteStage + 1)} / {activeRoute.stages.length}</span><b>{activeRoute.stages[Math.max(0, activeRouteStage)]?.label}</b></div><i><b style={{ width: `${((Math.max(0, activeRouteStage) + 1) / activeRoute.stages.length) * 100}%` }} /></i><button onClick={() => setJourneyOpen(true)}>Open journey</button><button onClick={() => { setActiveRoute(undefined); setJourneyOpen(false); }}>Exit route</button></div>}
          <div className="stage-noise">ECHO89 // PERSONAL TRANSMISSION</div><p className="player-notice" aria-live="polite">{notice}</p>
          {replayMemory && <MemoryReplayOverlay memory={replayMemory} track={library.find((track) => track.id === replayMemory.trackId)} onClose={() => setReplayMemory(undefined)} />}
        </section>}

        {view === "library" && <section id="library" className="library-section library-standalone"><div className="section-heading"><div><p className="eyebrow">YOUR COLLECTION</p><h2>Library <sup>{library.length.toString().padStart(2, "0")}</sup></h2></div><div className="library-actions"><label className="search"><span>⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tracks" aria-label="Search music library" /></label><button className="import-button" onClick={() => inputRef.current?.click()}>Import music <span>↗</span></button></div></div>
          <div className="library-toolbar"><label>Sort <select value={sort} onChange={(event) => setSort(event.target.value as LibrarySort)} aria-label="Sort music library"><option value="recent">Recently added</option><option value="title">Title</option><option value="artist">Artist</option></select></label><StorageIndicator usage={storage.usage} quota={storage.quota} onRequestPersistentStorage={requestPersistentStorage} /></div>
          <MusicLibrary tracks={library} search={search} sort={sort} onPlay={playTrack} onAddToQueue={addToQueue} onRemove={removeFromLibrary} onEnrich={enrichTrack} enriching={enriching} />
          <p className="player-notice" aria-live="polite">{notice}</p>
        </section>}

        {view === "memories" && <MemoryConstellation memories={memories} tracks={library} onReplay={replayMoment} onOpenTrack={openTrack} onUseAsRouteStart={(id) => { setRouteStartId(id); setView("routes"); }} onUseAsRouteEnd={(id) => { setRouteDestinationId(id); setView("routes"); }} />}
        {view === "timeline" && <MemoryTimeline memories={memories} tracks={library} commandSearch={timelineSearch} onReplay={replayMoment} onEdit={editMemory} onDelete={deleteMemory} onOpenTrack={openTrack} />}
        {view === "routes" && <MemoryRoutes memories={memories} tracks={library} routes={routes} initialStartId={routeStartId} initialDestinationId={routeDestinationId} onGenerate={generateRoute} onStart={startRoute} onDelete={deleteRoute} />}
      </section>
    </div>
    <ThemeSwitcher theme={theme} themes={themes} onChange={setTheme} />
    <MemoryCaptureDialog open={captureOpen} track={captureTrack} playbackTimestamp={captureTimestamp} initialMemory={editingMemory} onClose={() => { setCaptureOpen(false); setEditingMemory(undefined); }} onSave={saveMemory} />
    {activeRoute && journeyOpen && <RouteJourneyOverlay route={activeRoute} activeTrackId={activeId} tracks={library} memories={memories} onExit={() => { setJourneyOpen(false); setActiveRoute(undefined); }} />}
    <input ref={inputRef} className="sr-only" type="file" accept="audio/*" multiple onChange={handleImport} aria-label="Import music from your device" />
    <input ref={backupInputRef} className="sr-only" type="file" accept="application/json,.json" onChange={importData} aria-label="Import Echo89 memory backup" />
  </main>;
}
