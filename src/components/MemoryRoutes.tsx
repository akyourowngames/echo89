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
}

export function MemoryRoutes({ memories, tracks, routes, initialStartId, initialDestinationId, onGenerate, onStart, onDelete }: MemoryRoutesProps) {
  const [startMemoryId, setStartMemoryId] = useState(initialStartId ?? "");
  const [destinationMemoryId, setDestinationMemoryId] = useState(initialDestinationId ?? "");
  const [startMood, setStartMood] = useState("Nervous");
  const [destinationMood, setDestinationMood] = useState("Confident");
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
    const route = await onGenerate({
      startMemoryId: selectedStart || undefined,
      destinationMemoryId: selectedDestination || undefined,
      startMood: selectedStart ? undefined : startMood,
      destinationMood: selectedDestination ? undefined : destinationMood,
      count,
    });
    if (route) setLatest(route);
    setGenerating(false);
  };

  return <section className="memory-page routes-page" id="routes" aria-labelledby="routes-title">
    <header className="memory-page-heading"><div><p className="eyebrow">DETERMINISTIC JOURNEYS</p><h2 id="routes-title">Memory Routes</h2><p>A reproducible path between two emotional points, scored from the music already available on this device.</p></div></header>
    <div className="route-builder">
      <div className="route-endpoint"><span>01 / ORIGIN</span><label>Memory<select value={selectedStart} onChange={(event) => setStartMemoryId(event.target.value)}><option value="">Use a mood</option>{memories.map((memory) => <option key={memory.id} value={memory.id}>{memory.title}</option>)}</select></label>{!selectedStart && <label>Mood<select value={startMood} onChange={(event) => setStartMood(event.target.value)}>{moodOptions.map((mood) => <option key={mood}>{mood}</option>)}</select></label>}</div>
      <div className="route-line"><i /><span>EMOTIONAL VECTOR</span><i /></div>
      <div className="route-endpoint"><span>02 / DESTINATION</span><label>Memory<select value={selectedDestination} onChange={(event) => setDestinationMemoryId(event.target.value)}><option value="">Use a mood</option>{memories.map((memory) => <option key={memory.id} value={memory.id}>{memory.title}</option>)}</select></label>{!selectedDestination && <label>Mood<select value={destinationMood} onChange={(event) => setDestinationMood(event.target.value)}>{moodOptions.map((mood) => <option key={mood}>{mood}</option>)}</select></label>}</div>
      <div className="route-length"><label>Stops <input type="range" min="1" max={Math.max(1, Math.min(12, tracks.length))} value={Math.min(count, Math.max(1, tracks.length))} onChange={(event) => setCount(Number(event.target.value))} /><output>{Math.min(count, Math.max(1, tracks.length))}</output></label><button onClick={generate} disabled={generating || !tracks.length}>{generating ? "Mapping…" : "Generate route"}</button></div>
    </div>
    <div className="saved-routes">{routeList.length ? routeList.map((route) => <article className="route-card" key={route.id}><div className="route-card-top"><div><p className="eyebrow">SAVED ROUTE · V{route.generationVersion}</p><h3>{route.title}</h3></div><div><button onClick={() => onStart(route)}>Start route</button><button className="danger" onClick={() => onDelete(route)}>Delete</button></div></div><ol>{route.stages.map((stage, index) => {
      const track = tracks.find((item) => item.id === stage.trackId);
      return <li key={`${stage.trackId}-${index}`}><span>{String(index + 1).padStart(2, "0")}</span><i /><div><strong>{stage.label}</strong><b>{track ? `${track.title} — ${track.artist}` : "Unavailable track"}</b><p>{stage.reason}</p></div><output>{Math.round(Math.max(0, Math.min(1, stage.score)) * 100)}</output></li>;
    })}</ol><footer>Seed {route.seed.slice(0, 18)} · {route.trackIds.length} stops · stored locally</footer></article>) : <div className="memory-empty"><span>↝</span><h3>No route saved yet.</h3><p>Choose memories or moods above. The same inputs and seed always produce the same path.</p></div>}</div>
  </section>;
}
