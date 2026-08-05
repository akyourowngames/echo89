"use client";

import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CommandBar } from "@/components/CommandBar";
import { MemoryCaptureDialog, MemoryDraft } from "@/components/MemoryCaptureDialog";
import { MemoryReplayOverlay } from "@/components/MemoryReplayOverlay";
import { MixesHub } from "@/components/MixesHub";
import { MomentsHub } from "@/components/MomentsHub";
import { QuickMomentToast } from "@/components/QuickMomentToast";
import { RouteJourneyOverlay } from "@/components/RouteJourneyOverlay";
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
  createInstantMoment,
  createPlaylist,
  generateSmartMix,
  normalizePlaylist,
  parseSmartMixIntent,
  presetToDefinition,
  SmartMixPreset,
} from "@/lib/mixes";
import {
  AppView,
  EmotionalProfile,
  ListeningEvent,
  ListeningSource,
  MetadataEnrichment,
  MixesView,
  MomentsView,
  Playlist,
  PlayerPreferences,
  SavedRoute,
  SongMemory,
  SonicProfile,
  SmartMixDefinition,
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
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [listeningEvents, setListeningEvents] = useState<ListeningEvent[]>([]);
  const [sonicProfiles, setSonicProfiles] = useState<Record<string, SonicProfile>>({});
  const [momentsView, setMomentsView] = useState<MomentsView>("recent");
  const [mixesView, setMixesView] = useState<MixesView>("playlists");
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureTimestamp, setCaptureTimestamp] = useState(0);
  const [editingMemory, setEditingMemory] = useState<SongMemory>();
  const [quickMoment, setQuickMoment] = useState<SongMemory>();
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
  const playbackContextRef = useRef<{ source: ListeningSource; playlistId?: string; routeId?: string }>({ source: "direct" });
  const activeListeningRef = useRef<ListeningEvent | undefined>(undefined);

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
      let artworkBlob: Blob | undefined;
      let artworkCover: string | undefined = track.cover;
      if (!track.cover && match.artworkUrl) {
        try {
          const artworkResponse = await fetch(match.artworkUrl, { cache: "force-cache" });
          const contentType = artworkResponse.headers.get("content-type") ?? "";
          if (artworkResponse.ok && contentType.startsWith("image/")) {
            artworkBlob = await artworkResponse.blob();
            artworkCover = URL.createObjectURL(artworkBlob);
          } else {
            artworkCover = undefined; // No usable art: show the placeholder instead of a broken link.
          }
        } catch {
          artworkCover = undefined;
        }
      }
      setLocalTracks((current) => current.map((item) => item.id === track.id ? {
        ...item,
        ...match,
        cover: artworkCover,
        artworkObjectUrl: Boolean(artworkBlob) || item.artworkObjectUrl,
        metadataStatus: "enriched",
      } : item));
      const stored = await echoDb?.tracks.get(track.id);
      if (stored) {
        await echoDb?.tracks.put({
          ...stored,
          ...match,
          artworkBlob: artworkBlob ?? stored.artworkBlob,
          // Clear any stale/dead artwork URL when we have a local blob or no online art.
          artworkUrl: artworkBlob ? undefined : match.artworkUrl,
          metadataStatus: "enriched",
        });
      }
      const sourceLabel = match.artworkSource === "itunes" ? "iTunes" : match.artworkSource === "musicbrainz" ? "MusicBrainz" : "an online source";
      if (!silent) setNotice(artworkCover ? `Artwork found via ${sourceLabel} and saved locally for ${match.title}.` : `Metadata found for ${match.title}; no cover was published for this release.`);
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
        const [storedTracks, storedQueue, storedMemories, storedRoutes, storedPlaylists, storedListeningEvents, storedSonicProfiles, savedTheme, savedPreferences, savedActiveId, savedRecentTrackIds] = await Promise.all([
          echoDb.tracks.toArray(),
          echoDb.queue.orderBy("position").toArray(),
          echoDb.memories.toArray(),
          echoDb.routes.orderBy("createdAt").reverse().toArray(),
          echoDb.playlists.orderBy("updatedAt").reverse().toArray(),
          echoDb.listeningEvents.orderBy("startedAt").reverse().limit(500).toArray(),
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
        const staleDemoRouteIds = storedRoutes.filter((route) => route.seed.includes("demo-memory-")).map((route) => route.id);
        if (staleDemoRouteIds.length) await echoDb.routes.bulkDelete(staleDemoRouteIds);
        setLocalTracks(restoredTracks);
        setMemories(initialMemories);
        setRoutes(storedRoutes.filter((route) => !staleDemoRouteIds.includes(route.id)));
        setPlaylists(storedPlaylists.map(normalizePlaylist).filter((playlist): playlist is Playlist => Boolean(playlist)));
        setListeningEvents(storedListeningEvents);
        setSonicProfiles(Object.fromEntries(storedSonicProfiles.map((profile) => [profile.trackId, profile])));
        if (restoredQueue.length) setQueueIds(restoredQueue);
        if (savedTheme && themes[savedTheme]) setTheme(savedTheme);
        if (savedPreferences) setPreferences({ ...defaultPreferences, ...savedPreferences });
        if (savedActiveId && available.some((track) => track.id === savedActiveId)) setActiveId(savedActiveId);
        if (Array.isArray(savedRecentTrackIds)) setRecentTrackIds(savedRecentTrackIds.filter((id): id is string => typeof id === "string").slice(0, 20));
        await updateStorageEstimate();
        restoredTracks.filter((track) => !track.cover || track.cover.startsWith("/api/music/artwork/proxy")).forEach((track) => { void enrichTrack(track, true); });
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
    tracks.filter((track) => !track.cover || track.cover.startsWith("/api/music/artwork/proxy")).forEach((track) => { void enrichTrack(track, true); });
    setNotice(`${tracks.length} local ${tracks.length === 1 ? "track" : "tracks"} added. Coverless files are being matched automatically.`);
    event.target.value = "";
  }, [enrichTrack, localTracks, updateStorageEstimate]);

  const playTrack = useCallback((track: Track) => {
    playbackContextRef.current = { source: "direct" };
    setQueueIds((current) => [track.id, ...current.filter((id) => id !== track.id)]);
    setActiveId(track.id);
    setAutoplayRequest((request) => request + 1);
    setView("player");
    setNotice(`Now loading ${track.title}.`);
  }, []);

  const rememberPlayback = useCallback((trackId: string) => {
    setRecentTrackIds((current) => [trackId, ...current.filter((id) => id !== trackId)].slice(0, 20));
  }, []);

  const recordPlaybackStart = useCallback((trackId: string) => {
    rememberPlayback(trackId);
    const current = activeListeningRef.current;
    if (current && current.trackId === trackId && !current.completed) return;
    if (current && !current.completed) {
      const skipped = { ...current, skipped: current.listenedSeconds < 30, meaningful: current.meaningful || current.listenedSeconds >= 20 };
      void echoDb?.listeningEvents.put(skipped);
      setListeningEvents((events) => [skipped, ...events.filter((event) => event.id !== skipped.id)].slice(0, 500));
    }
    const context = playbackContextRef.current;
    const event: ListeningEvent = {
      id: `listen-${crypto.randomUUID()}`,
      trackId,
      startedAt: new Date().toISOString(),
      listenedSeconds: 0,
      meaningful: false,
      completed: false,
      skipped: false,
      source: context.source,
      playlistId: context.playlistId,
      routeId: context.routeId,
    };
    activeListeningRef.current = event;
    void echoDb?.listeningEvents.put(event);
    setListeningEvents((events) => [event, ...events].slice(0, 500));
  }, [rememberPlayback]);

  const recordListeningProgress = useCallback((trackId: string, currentTime: number, duration: number) => {
    const event = activeListeningRef.current;
    if (!event || event.trackId !== trackId || event.completed) return;
    const meaningfulAt = Math.min(30, Number.isFinite(duration) && duration > 0 ? duration * 0.5 : 30);
    const becameMeaningful = !event.meaningful && currentTime >= meaningfulAt;
    const updated = { ...event, listenedSeconds: Math.max(event.listenedSeconds, currentTime), meaningful: event.meaningful || becameMeaningful };
    activeListeningRef.current = updated;
    if (becameMeaningful) {
      void echoDb?.listeningEvents.put(updated);
      setListeningEvents((events) => events.map((item) => item.id === updated.id ? updated : item));
    }
  }, []);

  const recordPlaybackComplete = useCallback((trackId: string, duration: number) => {
    const event = activeListeningRef.current;
    if (!event || event.trackId !== trackId) return;
    const completed: ListeningEvent = {
      ...event,
      completedAt: new Date().toISOString(),
      listenedSeconds: Math.max(event.listenedSeconds, Number.isFinite(duration) ? duration : event.listenedSeconds),
      meaningful: true,
      completed: true,
      skipped: false,
    };
    activeListeningRef.current = completed;
    void echoDb?.listeningEvents.put(completed);
    setListeningEvents((events) => events.map((item) => item.id === completed.id ? completed : item));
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

  const enrichMemory = useCallback(async (memory: SongMemory, suggestedMoods: string[] = []) => {
    try {
      const response = await fetch("/api/memories/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: memory.title,
          note: memory.note,
          moods: suggestedMoods,
          place: memory.place,
          trackTitle: memory.trackTitle,
          artist: memory.artist,
          album: memory.album,
        }),
      });
      const payload = await response.json() as { dna?: unknown };
      const dna = response.ok ? validateMemoryDNA(payload.dna) : null;
      const updated: SongMemory = dna
        ? { ...memory, ...dna, aiStatus: "complete", updatedAt: new Date().toISOString() }
        : { ...memory, aiStatus: "failed", updatedAt: new Date().toISOString() };
      await echoDb?.memories.put(updated);
      setMemories((current) => current.map((item) => item.id === updated.id ? updated : item));
      setQuickMoment((current) => current?.id === updated.id ? updated : current);
    } catch {
      const failed: SongMemory = { ...memory, aiStatus: "failed", updatedAt: new Date().toISOString() };
      await echoDb?.memories.put(failed);
      setMemories((current) => current.map((item) => item.id === failed.id ? failed : item));
      setQuickMoment((current) => current?.id === failed.id ? failed : current);
    }
  }, []);

  const rememberMoment = useCallback(async (track: Track, playbackTimestamp = 0) => {
    const now = new Date();
    const fallback = analyzeMemoryFallback({ title: track.title, note: "", moods: [], place: undefined });
    const sonic = sonicProfiles[track.id];
    const profile = sonic ? {
      energy: sonic.energy,
      valence: Math.max(0, Math.min(1, 0.18 + sonic.brightness * 0.72)),
      intensity: Math.max(0, Math.min(1, sonic.energy * 0.62 + sonic.texture * 0.38)),
      nostalgia: Math.max(0, Math.min(1, 0.68 - sonic.brightness * 0.34 + sonic.texture * 0.16)),
      focus: Math.max(0, Math.min(1, 0.3 + sonic.rhythmicity * 0.45 + (1 - sonic.texture) * 0.2)),
    } : fallback.emotionalProfile;
    const memory = createInstantMoment({
      id: `memory-${crypto.randomUUID()}`,
      track,
      playbackTimestamp,
      now,
      profile,
      moods: fallback.moods,
      sceneTags: fallback.sceneTags,
    });
    try {
      await echoDb?.memories.put(memory);
      setMemories((current) => [memory, ...current]);
      setQuickMoment(memory);
      setNotice("Moment saved locally. Playback keeps going.");
      void enrichMemory(memory);
    } catch (error) {
      setNotice(error instanceof DOMException && error.name === "QuotaExceededError" ? "Browser storage is full. Export your moments, then free some local space." : "This moment could not be saved.");
    }
  }, [enrichMemory, sonicProfiles]);

  const updateQuickMomentNote = useCallback(async (memory: SongMemory, note: string) => {
    const dna = analyzeMemoryFallback({ title: memory.title, note, moods: memory.moods, place: memory.place });
    const updated: SongMemory = { ...memory, ...dna, note, aiStatus: "fallback", updatedAt: new Date().toISOString() };
    await echoDb?.memories.put(updated);
    setMemories((current) => current.map((item) => item.id === updated.id ? updated : item));
    void enrichMemory(updated, updated.moods);
  }, [enrichMemory]);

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
      title: draft.title || editingMemory?.title || `${captureTrack.title} · ${new Date(`${draft.memoryDate}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`,
      note: draft.note,
      memoryDate: draft.memoryDate,
      approximateTime: draft.approximateTime,
      place: draft.place,
      people: draft.people,
      photoBlob: draft.photoBlob,
      playbackTimestamp: draft.playbackTimestamp,
      ...fallback,
      aiStatus: "fallback",
      createdAt: editingMemory?.createdAt ?? now,
      updatedAt: now,
    };
    try {
      await echoDb?.memories.put(memory);
      setMemories((current) => [memory, ...current.filter((item) => item.id !== memory.id)]);
      setCaptureOpen(false);
      setEditingMemory(undefined);
      setNotice("Moment details saved locally.");
      void enrichMemory(memory, draft.moods);
    } catch (error) {
      setNotice(error instanceof DOMException && error.name === "QuotaExceededError" ? "Browser storage is full. Export your moments, then free some local space." : "This moment could not be saved. Your changes remain open.");
    }
  }, [captureTrack, editingMemory, enrichMemory]);

  const replayMoment = useCallback((memory: SongMemory) => {
    setReplayMemory(memory);
    const track = library.find((item) => item.id === memory.trackId);
    if (!track) { setNotice("The memory is open, but its audio needs to be re-imported."); setView("player"); return; }
    playbackContextRef.current = { source: "replay-moment" };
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
    playbackContextRef.current = { source: "journey", routeId: route.id };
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

  const persistPlaylist = useCallback(async (playlist: Playlist) => {
    await echoDb?.playlists.put(playlist);
    setPlaylists((current) => [playlist, ...current.filter((item) => item.id !== playlist.id)].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)));
  }, []);

  const createLocalPlaylist = useCallback(async (name: string, description?: string, trackIds: string[] = []) => {
    const playlist = createPlaylist({ id: `playlist-${crypto.randomUUID()}`, name, description, trackIds });
    await persistPlaylist(playlist);
    setNotice(`Playlist “${playlist.name}” saved locally.`);
    return playlist;
  }, [persistPlaylist]);

  const updatePlaylist = useCallback(async (playlist: Playlist) => {
    await persistPlaylist({ ...playlist, updatedAt: new Date().toISOString() });
    setNotice(`Playlist “${playlist.name}” updated.`);
  }, [persistPlaylist]);

  const deletePlaylist = useCallback(async (playlist: Playlist) => {
    if (!window.confirm(`Delete playlist “${playlist.name}”? Your music files will stay in the library.`)) return;
    await echoDb?.playlists.delete(playlist.id);
    setPlaylists((current) => current.filter((item) => item.id !== playlist.id));
    setNotice("Playlist deleted. No music files were removed.");
  }, []);

  const duplicatePlaylist = useCallback(async (playlist: Playlist) => {
    await persistPlaylist(createPlaylist({
      id: `playlist-${crypto.randomUUID()}`,
      name: `${playlist.name} copy`,
      description: playlist.description,
      trackIds: playlist.trackIds,
      type: playlist.type,
      smartDefinition: playlist.smartDefinition,
      journeyRouteId: playlist.journeyRouteId,
    }));
    setNotice(`Duplicated “${playlist.name}”.`);
  }, [persistPlaylist]);

  const playPlaylist = useCallback((playlist: Playlist, startTrackId?: string, shuffle = false) => {
    const availableIds = playlist.trackIds.filter((id) => library.some((track) => track.id === id && track.url));
    if (!availableIds.length) { setNotice("This playlist needs its local tracks to be re-imported."); return; }
    let ordered = availableIds;
    if (shuffle) ordered = availableIds.slice().sort((left, right) => left.localeCompare(right)).sort(() => Math.random() - 0.5);
    const startId = startTrackId && ordered.includes(startTrackId) ? startTrackId : ordered[0];
    if (startId !== ordered[0]) ordered = [startId, ...ordered.filter((id) => id !== startId)];
    playbackContextRef.current = { source: playlist.type === "smart" ? "smart-mix" : playlist.type === "journey" ? "journey" : "playlist", playlistId: playlist.id, routeId: playlist.journeyRouteId };
    setQueueIds(ordered);
    setActiveId(startId);
    setAutoplayRequest((request) => request + 1);
    setView("player");
    setNotice(`Playing “${playlist.name}”.`);
  }, [library]);

  const queuePlaylist = useCallback((playlist: Playlist) => {
    const available = playlist.trackIds.filter((id) => library.some((track) => track.id === id));
    setQueueIds((current) => [...current, ...available.filter((id) => !current.includes(id))]);
    setNotice(`${available.length} tracks from “${playlist.name}” added to the queue.`);
  }, [library]);

  const addTracksToPlaylist = useCallback((trackIds: string[], playlistId: string) => {
    const playlist = playlists.find((item) => item.id === playlistId);
    if (!playlist) return;
    const nextIds = [...playlist.trackIds, ...trackIds.filter((id) => !playlist.trackIds.includes(id))];
    void updatePlaylist({ ...playlist, trackIds: nextIds, coverTrackIds: nextIds.slice(0, 4), updatedAt: new Date().toISOString() });
  }, [playlists, updatePlaylist]);

  const createPlaylistFromTracks = useCallback((trackIds: string[]) => {
    const name = window.prompt("Playlist name", "New playlist");
    if (name?.trim()) void createLocalPlaylist(name, undefined, trackIds);
  }, [createLocalPlaylist]);

  const addTracksToQueue = useCallback((tracks: Track[]) => {
    setQueueIds((current) => [...current, ...tracks.map((track) => track.id).filter((id) => !current.includes(id))]);
    setNotice(`${tracks.length} selected ${tracks.length === 1 ? "track" : "tracks"} added to the queue.`);
  }, []);

  const generateLocalSmartMix = useCallback((definition: SmartMixDefinition, _title: string) => generateSmartMix({
    tracks: library,
    memories,
    definition,
    sonicProfiles,
    recentTrackIds,
    listeningEvents,
  }), [library, listeningEvents, memories, recentTrackIds, sonicProfiles]);

  const playSmartMix = useCallback((tracks: Track[], title: string) => {
    if (!tracks.length) { setNotice("Import a few more tracks to build this mix."); return; }
    playbackContextRef.current = { source: "smart-mix" };
    setQueueIds(tracks.map((track) => track.id));
    setActiveId(tracks[0].id);
    setAutoplayRequest((request) => request + 1);
    setView("player");
    setNotice(`Playing Smart Mix “${title}”.`);
  }, []);

  const saveSmartMix = useCallback(async (tracks: Track[], title: string, definition: SmartMixDefinition) => {
    const playlist = createPlaylist({
      id: `playlist-${crypto.randomUUID()}`,
      name: title,
      description: definition.prompt ? `Built from: ${definition.prompt}` : "Generated locally from your music.",
      trackIds: tracks.map((track) => track.id),
      type: "smart",
      smartDefinition: definition,
    });
    await persistPlaylist(playlist);
    setNotice(`Smart Mix “${title}” saved as a playlist.`);
  }, [persistPlaylist]);

  const saveJourneyAsPlaylist = useCallback(async (route: SavedRoute) => {
    const playlist = createPlaylist({
      id: `playlist-${crypto.randomUUID()}`,
      name: route.title,
      description: "A Journey Mix saved from your moments and moods.",
      trackIds: route.trackIds,
      type: "journey",
      journeyRouteId: route.id,
    });
    await persistPlaylist(playlist);
    setNotice(`Journey “${route.title}” saved as a playlist.`);
  }, [persistPlaylist]);

  const mixFromHere = useCallback((preset: SmartMixPreset) => {
    const definition = presetToDefinition(preset, { sourceTrackId: activeTrack?.id, seed: `${preset}|${activeTrack?.id ?? "library"}` });
    const title = definition.prompt ?? "Smart Mix";
    const result = generateLocalSmartMix(definition, title);
    if (result.length < 2) { setNotice("Import a few more tracks to create a varied Smart Mix."); setView("mixes"); setMixesView("smart"); return; }
    playSmartMix(result, title);
  }, [activeTrack?.id, generateLocalSmartMix, playSmartMix]);

  const exportData = useCallback(() => {
    const backup = makeBackup(memories, routes, playlists, { theme, preferences });
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `echo89-memory-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setNotice("Backup exported. Audio, photos, and listening history were intentionally excluded.");
  }, [memories, playlists, preferences, routes, theme]);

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
      const playlistMap = new Map(playlists.map((playlist) => [playlist.id, playlist]));
      backup.playlists.forEach((playlist) => {
        const normalized = normalizePlaylist(playlist);
        const existing = normalized && playlistMap.get(normalized.id);
        if (normalized && (!existing || normalized.updatedAt > existing.updatedAt)) playlistMap.set(normalized.id, normalized);
      });
      const mergedPlaylists = [...playlistMap.values()];
      await echoDb?.memories.bulkPut(mergedMemories);
      await echoDb?.routes.bulkPut(mergedRoutes);
      await echoDb?.playlists.bulkPut(mergedPlaylists);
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
      setPlaylists(mergedPlaylists);
      setNotice(`Imported ${backup.memories.length} moments and ${backup.playlists.length} playlists.`);
    } catch {
      setNotice("That backup could not be read. No existing data was changed.");
    }
  }, [memories, playlists, routes]);

  const executeCommand = useCallback((intent: CommandIntent) => {
    if (intent.type === "navigate") {
      setView(intent.view);
      if (intent.view === "moments" && ["recent", "timeline", "map"].includes(intent.tab ?? "")) setMomentsView(intent.tab as MomentsView);
      if (intent.view === "mixes" && ["playlists", "smart", "journeys"].includes(intent.tab ?? "")) setMixesView(intent.tab as MixesView);
      return;
    }
    if (intent.type === "search") { setTimelineSearch(intent.query); setView("moments"); setMomentsView("timeline"); return; }
    if (intent.type === "replay-latest") {
      const latest = memories.slice().sort((left, right) => right.memoryDate.localeCompare(left.memoryDate))[0];
      if (latest) replayMoment(latest); else setNotice("Capture a memory before trying to replay one.");
      return;
    }
    if (intent.type === "route") {
      setView("mixes");
      setMixesView("journeys");
      void generateRoute({ startMood: intent.startMood, destinationMood: intent.destinationMood, count: Math.min(5, library.length) });
      return;
    }
    if (intent.type === "create-playlist") {
      void createLocalPlaylist(intent.name);
      setView("mixes"); setMixesView("playlists");
      return;
    }
    if (intent.type === "save-queue") {
      void createLocalPlaylist(intent.name, undefined, queueIds);
      setView("mixes"); setMixesView("playlists");
      return;
    }
    if (intent.type === "play-playlist") {
      const playlist = playlists.find((item) => item.name.toLowerCase().includes(intent.name.toLowerCase()));
      if (playlist) playPlaylist(playlist); else setNotice(`No playlist named “${intent.name}” is saved yet.`);
      return;
    }
    if (intent.type === "smart-mix") {
      const parsed = parseSmartMixIntent(intent.prompt);
      const definition: SmartMixDefinition = {
        ...presetToDefinition(parsed.direction === "calmer" ? "calmer" : parsed.direction === "more-energetic" ? "energy" : parsed.direction === "more-focused" ? "focus" : "continue", { sourceTrackId: activeTrack?.id }),
        prompt: parsed.title,
        target: parsed.target,
        durationMinutes: parsed.durationMinutes,
        trackCount: parsed.trackCount ?? 12,
        excludeRecent: parsed.avoidRecent,
      };
      playSmartMix(generateLocalSmartMix(definition, parsed.title), parsed.title);
    }
  }, [activeTrack?.id, createLocalPlaylist, generateLocalSmartMix, generateRoute, library.length, memories, playPlaylist, playSmartMix, playlists, queueIds, replayMoment]);

  const requestPersistentStorage = async () => {
    if (!navigator.storage?.persist) { setNotice("Persistent storage is not available in this browser."); return; }
    const granted = await navigator.storage.persist();
    setNotice(granted ? "Browser storage protection enabled for Echo89." : "Your browser will manage storage automatically.");
    await updateStorageEstimate();
  };

  const clearListeningHistory = useCallback(async () => {
    if (!window.confirm("Clear local listening history? Playlists, moments, and music files will stay.")) return;
    await echoDb?.listeningEvents.clear();
    activeListeningRef.current = undefined;
    setListeningEvents([]);
    setRecentTrackIds([]);
    setNotice("Listening history cleared. Your music and moments are untouched.");
  }, []);

  const activeRouteStage = activeRoute?.stages.findIndex((stage) => stage.trackId === activeId) ?? -1;

  return <main className="app-shell">
    <video className="hero-video" autoPlay muted loop playsInline poster="/echo89-still.png" aria-hidden="true"><source src="/video/echo89-sunset.mp4" type="video/mp4" /></video>
    <div className="video-wash" /><div className="grain" aria-hidden="true" />
    <div className="particle-field" aria-hidden="true">{Array.from({ length: 24 }, (_, index) => <span key={index} style={{ "--i": index } as React.CSSProperties} />)}</div>

    <header className="topbar">
      <button className="brand brand-button" onClick={() => setView("player")} aria-label="Echo89 home"><span className="brand-mark"><i /><i /><i /></span><span>ECHO<span>89</span></span></button>
      <div className="topbar-center"><span className={online ? "live-dot" : "live-dot offline"} /> {online ? "MUSIC STAYS ON THIS DEVICE" : "OFFLINE · EVERYTHING STILL WORKS"}</div>
      <div className="topbar-actions"><CommandBar onExecute={executeCommand} /><button className="import-top" onClick={() => inputRef.current?.click()}><span>+</span> Import music</button></div>
    </header>

    <div className="workspace">
      <aside className="sidebar"><nav aria-label="Main navigation">
        {([
          ["player", "01", "Player", ""],
          ["library", "02", "Library", library.length.toString()],
          ["mixes", "03", "Mixes", playlists.length.toString()],
          ["moments", "04", "Moments", memories.length.toString()],
        ] as Array<[AppView, string, string, string]>).map(([key, index, label, count]) => <button key={key} onClick={() => setView(key)} className={view === key ? "nav-item active" : "nav-item"}><span>{index}</span>{label}{count && <b>{count}</b>}</button>)}
      </nav><div className="sidebar-bottom"><p>YOUR MUSIC<br />YOUR MIXES<br />YOUR MOMENTS</p><div className="storage-line"><i /> 100% local</div><div className="data-actions"><button onClick={exportData}>Export backup</button><button onClick={() => backupInputRef.current?.click()}>Import backup</button><button onClick={clearListeningHistory}>Clear listening history</button></div></div></aside>

      <section className="content">
        {view === "player" && <div className="intro-row"><div><p className="eyebrow">LOCAL-FIRST MUSIC PLAYER</p><h1>Play the songs.<br /><em>Keep the feeling.</em></h1></div><div className="intro-copy">Import your music. Remember a moment in one click. Build a mix in one sentence.</div></div>}

        {activeTrack && <section id="player" className={view === "player" ? "player-stage" : "player-stage player-stage-background"} aria-label="Music player" aria-hidden={view !== "player"}><div className="stage-label"><span>NOW PLAYING</span><span>{String(Math.max(0, playerQueue.findIndex((track) => track.id === activeTrack.id)) + 1).padStart(2, "0")} / {String(playerQueue.length).padStart(2, "0")}</span></div>
          <RetroPlayer tracks={playerQueue} activeTrack={activeTrack} onTrackChange={(trackId) => { playbackContextRef.current = activeRoute ? { source: "journey", routeId: activeRoute.id } : { source: "queue" }; setActiveId(trackId); }} onPlaybackStart={recordPlaybackStart} onListeningProgress={recordListeningProgress} onPlaybackComplete={recordPlaybackComplete} onNotice={setNotice} autoplayRequest={autoplayRequest} seekRequest={seekRequest} preferences={preferences} onPreferencesChange={setPreferences} onRemoveFromQueue={removeFromQueue} onClearQueue={clearQueue} onAddMemory={(timestamp) => { void rememberMoment(activeTrack, timestamp); }} onMixFromHere={mixFromHere} onSonicProfile={saveSonicProfile} />
          {activeRoute && <div className="route-mode-banner"><div><p>JOURNEY MODE</p><strong>{activeRoute.title}</strong></div><div><span>Song {Math.max(1, activeRouteStage + 1)} of {activeRoute.stages.length}</span><b>{activeRoute.stages[Math.max(0, activeRouteStage)]?.label}</b></div><i><b style={{ width: `${((Math.max(0, activeRouteStage) + 1) / activeRoute.stages.length) * 100}%` }} /></i><button onClick={() => setJourneyOpen(true)}>Open Journey</button><button onClick={() => { setActiveRoute(undefined); setJourneyOpen(false); }}>Exit</button></div>}
          <div className="stage-noise">ECHO89 // LOCAL PLAYBACK</div><p className="player-notice" aria-live="polite">{notice}</p>
          {replayMemory && <MemoryReplayOverlay memory={replayMemory} track={library.find((track) => track.id === replayMemory.trackId)} onClose={() => setReplayMemory(undefined)} />}
          <section className="player-home-rail" aria-label="Personal listening shortcuts">
            <div><p className="eyebrow">CONTINUE LISTENING</p><h3>{playlists[0]?.name ?? "Your next mix starts here"}</h3><p>{playlists[0] ? `${playlists[0].trackIds.length} tracks ready` : "Create a playlist or ask Echo89 for a Smart Mix."}</p>{playlists[0] && <button onClick={() => playPlaylist(playlists[0])}>Play playlist</button>}</div>
            <div><p className="eyebrow">RECENTLY REMEMBERED</p><h3>{memories[0]?.title ?? "No moments yet"}</h3><p>{memories[0] ? `${memories[0].trackTitle} · ${memories[0].artist}` : "Press Remember this while a song is playing."}</p>{memories[0] && <button onClick={() => replayMoment(memories[0])}>Replay moment</button>}</div>
          </section>
        </section>}

        {view === "library" && <section id="library" className="library-section library-standalone"><div className="section-heading"><div><p className="eyebrow">MUSIC ON THIS DEVICE</p><h2>Library <sup>{library.length.toString().padStart(2, "0")}</sup></h2><p>Artwork is read from your file first, then matched and saved locally when available.</p></div><div className="library-actions"><label className="search"><span>⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tracks" aria-label="Search music library" /></label><button className="import-button" onClick={() => inputRef.current?.click()}>Import music <span>↗</span></button></div></div>
          <div className="library-toolbar"><label>Sort <select value={sort} onChange={(event) => setSort(event.target.value as LibrarySort)} aria-label="Sort music library"><option value="recent">Recently added</option><option value="title">Title</option><option value="artist">Artist</option></select></label><StorageIndicator usage={storage.usage} quota={storage.quota} onRequestPersistentStorage={requestPersistentStorage} /></div>
          <MusicLibrary tracks={library} search={search} sort={sort} onPlay={playTrack} onAddToQueue={addToQueue} onRemove={removeFromLibrary} onEnrich={enrichTrack} enriching={enriching} playlists={playlists} onAddTracksToPlaylist={addTracksToPlaylist} onCreatePlaylistFromTracks={createPlaylistFromTracks} onAddTracksToQueue={addTracksToQueue} onRemember={(track) => { void rememberMoment(track, 0); }} />
          <p className="player-notice" aria-live="polite">{notice}</p>
        </section>}

        {view === "mixes" && <MixesHub tab={mixesView} playlists={playlists} tracks={library} activeTrack={activeTrack} queueIds={queueIds} memories={memories} routes={routes} journeyStartId={routeStartId} journeyDestinationId={routeDestinationId} onTabChange={setMixesView} onCreatePlaylist={createLocalPlaylist} onUpdatePlaylist={updatePlaylist} onDeletePlaylist={deletePlaylist} onDuplicatePlaylist={duplicatePlaylist} onPlayPlaylist={playPlaylist} onQueuePlaylist={queuePlaylist} onGenerateSmartMix={generateLocalSmartMix} onPlaySmartMix={playSmartMix} onSaveSmartMix={saveSmartMix} onGenerateJourney={generateRoute} onStartJourney={startRoute} onDeleteJourney={deleteRoute} onSaveJourney={saveJourneyAsPlaylist} />}
        {view === "moments" && <MomentsHub tab={momentsView} memories={memories} tracks={library} commandSearch={timelineSearch} onTabChange={setMomentsView} onReplay={replayMoment} onEdit={editMemory} onDelete={deleteMemory} onOpenTrack={openTrack} onUseAsJourneyStart={(id) => { setRouteStartId(id); setView("mixes"); setMixesView("journeys"); }} onUseAsJourneyEnd={(id) => { setRouteDestinationId(id); setView("mixes"); setMixesView("journeys"); }} />}
      </section>
    </div>
    <ThemeSwitcher theme={theme} themes={themes} onChange={setTheme} />
    <MemoryCaptureDialog open={captureOpen} track={captureTrack} playbackTimestamp={captureTimestamp} initialMemory={editingMemory} onClose={() => { setCaptureOpen(false); setEditingMemory(undefined); }} onSave={saveMemory} />
    {quickMoment && <QuickMomentToast memory={quickMoment} onUpdateNote={updateQuickMomentNote} onAddDetails={(memory) => { setQuickMoment(undefined); editMemory(memory); }} onClose={() => setQuickMoment(undefined)} />}
    {activeRoute && journeyOpen && <RouteJourneyOverlay route={activeRoute} activeTrackId={activeId} tracks={library} memories={memories} onExit={() => { setJourneyOpen(false); setActiveRoute(undefined); }} />}
    <input ref={inputRef} className="sr-only" type="file" accept="audio/*" multiple onChange={handleImport} aria-label="Import music from your device" />
    <input ref={backupInputRef} className="sr-only" type="file" accept="application/json,.json" onChange={importData} aria-label="Import Echo89 backup" />
  </main>;
}
