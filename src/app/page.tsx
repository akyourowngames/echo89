"use client";

import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RetroPlayer } from "@/components/RetroPlayer";
import { MemoryPreviewDialog } from "@/components/MemoryPreviewDialog";
import { MusicLibrary, LibrarySort } from "@/components/MusicLibrary";
import { StorageIndicator } from "@/components/StorageIndicator";
import { ThemeSwitcher, Theme } from "@/components/ThemeSwitcher";
import { demoTracks } from "@/data/demoTracks";
import { echoDb, readSetting, saveSetting } from "@/lib/db";
import { MetadataEnrichment, PlayerPreferences, StoredTrack, Track } from "@/types/music";
import { fromStoredTrack, isSupportedAudio, parseLocalTrack, revokeTrackUrls, toStoredTrack } from "@/utils/audio";

const themes: Record<Theme, { label: string; description: string }> = {
  neon: { label: "Neon Night", description: "Voltage after dark" },
  silver: { label: "Silver Desktop", description: "Chrome and daylight" },
  midnight: { label: "Midnight Blue", description: "Deep blue frequency" },
};

const defaultPreferences: PlayerPreferences = { volume: 0.78, muted: false, shuffle: false, repeat: "off" };

export default function Home() {
  const [theme, setTheme] = useState<Theme>("neon");
  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const [queueIds, setQueueIds] = useState<string[]>(demoTracks.map((track) => track.id));
  const [activeId, setActiveId] = useState(demoTracks[0].id);
  const [preferences, setPreferences] = useState<PlayerPreferences>(defaultPreferences);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<LibrarySort>("recent");
  const [notice, setNotice] = useState("Ready for a little time travel.");
  const [autoplayRequest, setAutoplayRequest] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [storage, setStorage] = useState<{ usage?: number; quota?: number }>({});
  const [enriching, setEnriching] = useState<Set<string>>(new Set());
  const [memoryDialogOpen, setMemoryDialogOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const localTracksRef = useRef<Track[]>([]);

  const library = useMemo(() => [...demoTracks, ...localTracks], [localTracks]);
  const activeTrack = library.find((track) => track.id === activeId) ?? library[0];
  const queue = useMemo(() => queueIds.map((id) => library.find((track) => track.id === id)).filter((track): track is Track => Boolean(track)), [library, queueIds]);
  const playerQueue = queue.length ? queue : activeTrack ? [activeTrack] : [];

  const updateStorageEstimate = useCallback(async () => {
    if (!navigator.storage?.estimate) return;
    const estimate = await navigator.storage.estimate();
    setStorage({ usage: estimate.usage, quota: estimate.quota });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => { localTracksRef.current = localTracks; }, [localTracks]);

  useEffect(() => {
    const hydrate = async () => {
      if (!echoDb) { setHydrated(true); return; }
      try {
        const [storedTracks, storedQueue, savedTheme, savedPreferences, savedActiveId] = await Promise.all([
          echoDb.tracks.toArray(),
          echoDb.queue.orderBy("position").toArray(),
          readSetting<Theme>("theme"),
          readSetting<PlayerPreferences>("player-preferences"),
          readSetting<string>("active-track"),
        ]);
        const restoredTracks = storedTracks.map(fromStoredTrack).filter((track) => Boolean(track.url));
        const available = [...demoTracks, ...restoredTracks];
        const restoredQueue = storedQueue.map((entry) => entry.trackId).filter((id) => available.some((track) => track.id === id));
        setLocalTracks(restoredTracks);
        if (restoredQueue.length) setQueueIds(restoredQueue);
        if (savedTheme && themes[savedTheme]) setTheme(savedTheme);
        if (savedPreferences) setPreferences({ ...defaultPreferences, ...savedPreferences });
        if (savedActiveId && available.some((track) => track.id === savedActiveId)) setActiveId(savedActiveId);
        await updateStorageEstimate();
      } catch {
        setNotice("Local storage is unavailable. You can still play music this session.");
      } finally {
        setHydrated(true);
      }
    };
    void hydrate();
  }, [updateStorageEstimate]);

  useEffect(() => () => localTracksRef.current.forEach(revokeTrackUrls), []);

  useEffect(() => {
    if (!hydrated) return;
    void saveSetting("theme", theme);
    void saveSetting("player-preferences", preferences);
    void saveSetting("active-track", activeId);
  }, [activeId, hydrated, preferences, theme]);

  useEffect(() => {
    const db = echoDb;
    if (!hydrated || !db) return;
    void db.transaction("rw", db.queue, async () => {
      await db.queue.clear();
      await db.queue.bulkAdd(queueIds.map((trackId, position) => ({ trackId, position })));
    });
  }, [hydrated, queueIds]);

  const updateTrack = useCallback((id: string, update: Partial<Track>) => {
    setLocalTracks((current) => current.map((track) => track.id === id ? { ...track, ...update } : track));
    const db = echoDb;
    if (db) {
      void db.tracks.get(id).then((stored) => {
        if (!stored) return;
        const { url: _url, cover, objectUrl: _objectUrl, artworkObjectUrl: _artworkObjectUrl, ...persistedUpdate } = update;
        void db.tracks.put({ ...stored, ...persistedUpdate, ...(cover?.startsWith("http") ? { artworkUrl: cover } : {}) } as StoredTrack);
      });
    }
  }, []);

  const enrichTrack = useCallback(async (track: Track) => {
    if (track.source !== "local" || track.metadataStatus === "embedded" || track.artist === "On this device") {
      setNotice(track.artist === "On this device" ? "Add artist metadata to this file before enrichment." : "Embedded metadata is already preferred for this track.");
      return;
    }
    setEnriching((current) => new Set(current).add(track.id));
    try {
      const response = await fetch("/api/music/metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: track.title, artist: track.artist, album: track.album }),
      });
      const payload = await response.json() as { match?: MetadataEnrichment | null; error?: string };
      if (!response.ok || !payload.match) {
        updateTrack(track.id, { metadataStatus: "failed" });
        setNotice(payload.error || "No confident online match was found. Your local metadata was kept.");
        return;
      }
      const match = payload.match;
      updateTrack(track.id, { ...match, cover: track.cover || match.artworkUrl, metadataStatus: "enriched" });
      setNotice(`Metadata enriched for ${match.title}. Only text metadata was shared.`);
    } catch {
      updateTrack(track.id, { metadataStatus: "failed" });
      setNotice("Metadata lookup is unavailable. Playback and local metadata still work.");
    } finally {
      setEnriching((current) => { const next = new Set(current); next.delete(track.id); return next; });
    }
  }, [updateTrack]);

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
    setNotice(`${tracks.length} local ${tracks.length === 1 ? "track" : "tracks"} added. Music stays on this device.`);
    event.target.value = "";
  }, [localTracks, updateStorageEstimate]);

  const playTrack = useCallback((track: Track) => {
    setQueueIds((current) => [track.id, ...current.filter((id) => id !== track.id)]);
    setActiveId(track.id);
    setAutoplayRequest((request) => request + 1);
    setNotice(`Now loading ${track.title}.`);
  }, []);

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
    if (activeId === track.id) {
      setActiveId(demoTracks[0].id);
      setAutoplayRequest((request) => request + 1);
    }
    try {
      await echoDb?.tracks.delete(track.id);
      await updateStorageEstimate();
      setNotice(`${track.title} removed from this device.`);
    } catch { setNotice("The track was removed from the library, but browser storage could not be updated."); }
  }, [activeId, updateStorageEstimate]);

  const requestPersistentStorage = async () => {
    if (!navigator.storage?.persist) { setNotice("Persistent storage is not available in this browser."); return; }
    const granted = await navigator.storage.persist();
    setNotice(granted ? "Browser storage protection enabled for Echo98." : "Your browser will manage storage automatically.");
    await updateStorageEstimate();
  };

  return <main className="app-shell">
    <video className="hero-video" autoPlay muted loop playsInline poster="/echo98-still.png" aria-hidden="true"><source src="/video/echo98-sunset.mp4" type="video/mp4" /></video>
    <div className="video-wash" /><div className="grain" aria-hidden="true" />
    <div className="particle-field" aria-hidden="true">{Array.from({ length: 24 }, (_, index) => <span key={index} style={{ "--i": index } as React.CSSProperties} />)}</div>

    <header className="topbar">
      <a className="brand" href="#player" aria-label="Echo98 home"><span className="brand-mark"><i /><i /><i /></span><span>ECHO<span>98</span></span></a>
      <div className="topbar-center"><span className="live-dot" /> LOCAL FREQUENCY <span className="topbar-slash">/</span> 2026</div>
      <button className="import-top" onClick={() => inputRef.current?.click()}><span>+</span> Import music</button>
    </header>

    <div className="workspace">
      <aside className="sidebar"><nav aria-label="Main navigation">
        <a href="#player" className="nav-item active"><span>01</span> Player</a><a href="#library" className="nav-item"><span>02</span> Library <b>{library.length}</b></a><a href="#future" className="nav-item muted"><span>03</span> Memories <em>soon</em></a><a href="#future" className="nav-item muted"><span>04</span> Timeline <em>soon</em></a>
      </nav><div className="sidebar-bottom"><p>YOUR DEVICE<br />YOUR SOUND</p><div className="storage-line"><i /> 100% local</div></div></aside>

      <section className="content">
        <div className="intro-row"><div><p className="eyebrow">PERSONAL AUDIO ARCHIVE</p><h1>Play the songs.<br /><em>Keep the feeling.</em></h1></div><div className="intro-copy">Classic music players played files.<br />Echo98 is built to remember what they meant.</div></div>
        {activeTrack && <section id="player" className="player-stage" aria-label="Music player"><div className="stage-label"><span>NOW PLAYING</span><span>{String(Math.max(0, playerQueue.findIndex((track) => track.id === activeTrack.id)) + 1).padStart(2, "0")} / {String(playerQueue.length).padStart(2, "0")}</span></div><RetroPlayer tracks={playerQueue} activeTrack={activeTrack} onTrackChange={setActiveId} onNotice={setNotice} autoplayRequest={autoplayRequest} preferences={preferences} onPreferencesChange={setPreferences} onRemoveFromQueue={removeFromQueue} onClearQueue={clearQueue} onAddMemory={() => setMemoryDialogOpen(true)} /><div className="stage-noise">ECHO98 // PERSONAL TRANSMISSION</div><p className="player-notice" aria-live="polite">{notice}</p></section>}

        <section id="library" className="library-section"><div className="section-heading"><div><p className="eyebrow">YOUR COLLECTION</p><h2>Library <sup>{library.length.toString().padStart(2, "0")}</sup></h2></div><div className="library-actions"><label className="search"><span>⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tracks" aria-label="Search music library" /></label><button className="import-button" onClick={() => inputRef.current?.click()}>Import music <span>↗</span></button></div></div>
          <div className="library-toolbar"><label>Sort <select value={sort} onChange={(event) => setSort(event.target.value as LibrarySort)} aria-label="Sort music library"><option value="recent">Recently added</option><option value="title">Title</option><option value="artist">Artist</option></select></label><StorageIndicator usage={storage.usage} quota={storage.quota} onRequestPersistentStorage={requestPersistentStorage} /></div>
          <MusicLibrary tracks={library} search={search} sort={sort} onPlay={playTrack} onAddToQueue={addToQueue} onRemove={removeFromLibrary} onEnrich={enrichTrack} enriching={enriching} />
        </section>
        <section id="future" className="future-card"><div className="future-number">02</div><div><p className="eyebrow">THE NEXT FREQUENCY</p><h2>Music is more than metadata.</h2><p>Phase one keeps your sound private and in your hands. Soon, Echo98 will help you trace the people, places, and moments hiding inside each song.</p></div><span className="coming">COMING SOON</span></section>
      </section>
    </div>
    <ThemeSwitcher theme={theme} themes={themes} onChange={setTheme} />
    <MemoryPreviewDialog open={memoryDialogOpen} track={activeTrack} onClose={() => setMemoryDialogOpen(false)} />
    <input ref={inputRef} className="sr-only" type="file" accept="audio/*" multiple onChange={handleImport} aria-label="Import music from your device" />
  </main>;
}
