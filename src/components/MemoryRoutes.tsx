"use client";

import { useEffect, useMemo, useState } from "react";
import { moodOptions } from "@/lib/memory";
import { SavedRoute, SongMemory, Track } from "@/types/music";

interface MemoryRoutesProps {
  memories: SongMemory[];
  tracks: Track[];
  routes: SavedRoute[];
  initialStartId?: string;
  initialDestinationId?: string;
  onGenerate: (input: { startMemoryId?: string; destinationMemoryId?: string; startMood?: string; destinationMood?: string; count: number }) => Promise<SavedRoute | null>;
  onStart: (route: SavedRoute) => void;
  onDelete: (route: SavedRoute) => void;
  onSaveAsPlaylist?: (route: SavedRoute) => void;
  embedded?: boolean;
}

export function MemoryRoutes({ memories, tracks, routes, initialStartId, initialDestinationId, onGenerate, onStart, onDelete, onSaveAsPlaylist, embedded = false }: MemoryRoutesProps) {
  const [startMemoryId, setStartMemoryId] = useState(initialStartId ?? "");
  const [destinationMemoryId, setDestinationMemoryId] = useState(initialDestinationId ?? "");
  const [startMood, setStartMood] = useState("Nervous");
  const [destinationMood, setDestinationMood] = useState("Confident");
  const [length, setLength] = useState<"short" | "medium" | "long">("short");
  const [advanced, setAdvanced] = useState(false);
  const [count, setCount] = useState(Math.min(5, Math.max(1, tracks.length)));
  const [generating, setGenerating] = useState(false);
  const [latest, setLatest] = useState<SavedRoute>();
  useEffect(() => { if (initialStartId) setStartMemoryId(initialStartId); }, [initialStartId]);
  useEffect(() => { if (initialDestinationId) setDestinationMemoryId(initialDestinationId); }, [initialDestinationId]);
  const selectedStart = startMemoryId;
  const selectedDestination = destinationMemoryId;
  const routeList = useMemo(() => latest && !routes.some((route) => route.id === latest.id) ? [latest, ...routes] : routes, [latest, routes]);
  const generate = async () => {
    setGenerating(true);
    const suggestedCount = length === "short" ? 3 : length === "medium" ? 6 : 10;
    const routeCount = advanced ? count : Math.min(Math.max(1, tracks.length), suggestedCount);
    const route = await onGenerate({
      startMemoryId: selectedStart || undefined,
      destinationMemoryId: selectedDestination || undefined,
      startMood: selectedStart ? undefined : startMood,
      destinationMood: selectedDestination ? undefined : destinationMood,
      count: routeCount,
    });
    if (route) setLatest(route);
    setGenerating(false);
  };

  return <section className={embedded ? "journeys-view" : "memory-page routes-page"} id="journeys" aria-labelledby="routes-title">
    {!embedded && <header className="memory-page-heading"><div><p className="eyebrow">PERSONAL JOURNEYS</p><h2 id="routes-title">Journey Mixes</h2><p>Move gradually from one memory or mood toward another, using only music on this device.</p></div></header>}
    <div className="route-builder">
      <div className="route-endpoint"><span>START FROM</span><label>Moment or mood<select value={selectedStart} onChange={(event) => setStartMemoryId(event.target.value)}><option value="">Mood: {startMood}</option>{memories.map((memory) => <option key={memory.id} value={memory.id}>{memory.title}</option>)}</select></label>{!selectedStart && <label>Mood<select value={startMood} onChange={(event) => setStartMood(event.target.value)}>{moodOptions.map((mood) => <option key={mood}>{mood}</option>)}</select></label>}</div>
      <div className="route-line"><i /><span>MOVE TOWARD</span><i /></div>
      <div className="route-endpoint"><span>MOVE TOWARD</span><label>Moment or mood<select value={selectedDestination} onChange={(event) => setDestinationMemoryId(event.target.value)}><option value="">Mood: {destinationMood}</option>{memories.map((memory) => <option key={memory.id} value={memory.id}>{memory.title}</option>)}</select></label>{!selectedDestination && <label>Mood<select value={destinationMood} onChange={(event) => setDestinationMood(event.target.value)}>{moodOptions.map((mood) => <option key={mood}>{mood}</option>)}</select></label>}</div>
      <div className="route-length"><label>Length<select value={length} onChange={(event) => setLength(event.target.value as "short" | "medium" | "long")}><option value="short">Short · 3 songs</option><option value="medium">Medium · 6 songs</option><option value="long">Long · 10 songs</option></select></label><button onClick={generate} disabled={generating || !tracks.length}>{generating ? "Creating…" : "Create Journey"}</button><button className="advanced-toggle" onClick={() => setAdvanced((current) => !current)} aria-expanded={advanced}>Advanced controls</button>{advanced && <label>Exact songs<input type="range" min="1" max={Math.max(1, Math.min(12, tracks.length))} value={Math.min(count, Math.max(1, tracks.length))} onChange={(event) => setCount(Number(event.target.value))} /><output>{Math.min(count, Math.max(1, tracks.length))}</output></label>}</div>
    </div>
    <div className="saved-routes">{routeList.length ? routeList.map((route) => <article className="route-card journey-card" key={route.id}><div className="route-card-top"><div><p className="eyebrow">JOURNEY MIX</p><h3>{route.title}</h3><span>{route.trackIds.length} songs · {route.startMood || memories.find((memory) => memory.id === route.startMemoryId)?.title || "Start"} → {route.destinationMood || memories.find((memory) => memory.id === route.destinationMemoryId)?.title || "Destination"}</span></div><div><button onClick={() => onStart(route)}>Play Journey</button>{onSaveAsPlaylist && <button onClick={() => onSaveAsPlaylist(route)}>Save as playlist</button>}<button className="danger" onClick={() => onDelete(route)}>Delete</button></div></div><details><summary>Why these songs?</summary><ol>{route.stages.map((stage, index) => {
      const track = tracks.find((item) => item.id === stage.trackId);
      return <li key={`${stage.trackId}-${index}`}><span>{String(index + 1).padStart(2, "0")}</span><i /><div><strong>{stage.label}</strong><b>{track ? `${track.title} — ${track.artist}` : "Unavailable track"}</b><p>{stage.reason}</p></div></li>;
    })}</ol></details><footer>{route.trackIds.length} songs · built locally · reproducible</footer></article>) : <div className="memory-empty"><span>↝</span><h3>No Journey Mix yet.</h3><p>Save two moments or choose two moods to create a Journey Mix.</p></div>}</div>
  </section>;
}
