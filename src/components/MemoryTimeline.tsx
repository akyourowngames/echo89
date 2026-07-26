"use client";
/* eslint-disable @next/next/no-img-element -- memory photos and runtime Blob artwork cannot use Next image optimization. */

import { useEffect, useMemo, useState } from "react";
import { filterMemories, moodOptions } from "@/lib/memory";
import { SongMemory, Track } from "@/types/music";
import { formatDuration } from "@/utils/audio";

function MemoryVisual({ memory, track }: { memory: SongMemory; track?: Track }) {
  const [photoUrl, setPhotoUrl] = useState<string>();
  useEffect(() => {
    if (!memory.photoBlob) { setPhotoUrl(undefined); return; }
    const url = URL.createObjectURL(memory.photoBlob);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [memory.photoBlob]);
  const source = photoUrl || track?.cover || memory.artworkUrl;
  return <div className="memory-visual">{source ? <img src={source} alt="" onError={(event) => { event.currentTarget.style.display = "none"; }} /> : <span>{memory.title.slice(0, 2).toUpperCase()}</span>}<i>{memory.isDemo ? "DEMO" : "LOCAL"}</i></div>;
}

interface MemoryTimelineProps {
  memories: SongMemory[];
  tracks: Track[];
  commandSearch?: string;
  onReplay: (memory: SongMemory) => void;
  onEdit: (memory: SongMemory) => void;
  onDelete: (memory: SongMemory) => void;
  onOpenTrack: (trackId: string) => void;
}

export function MemoryTimeline({ memories, tracks, commandSearch, onReplay, onEdit, onDelete, onOpenTrack }: MemoryTimelineProps) {
  const [query, setQuery] = useState("");
  const [mood, setMood] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [oldestFirst, setOldestFirst] = useState(false);
  useEffect(() => { if (commandSearch) setQuery(commandSearch); }, [commandSearch]);
  const filtered = useMemo(() => filterMemories(memories, { query, mood, dateFrom, dateTo, oldestFirst }), [dateFrom, dateTo, memories, mood, oldestFirst, query]);
  const grouped = useMemo(() => filtered.reduce<Record<string, SongMemory[]>>((result, memory) => {
    const date = new Date(`${memory.memoryDate}T12:00:00`);
    const key = Number.isNaN(date.valueOf()) ? "Undated" : date.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    (result[key] ||= []).push(memory);
    return result;
  }, {}), [filtered]);

  return <section className="memory-page" id="timeline" aria-labelledby="timeline-title">
    <header className="memory-page-heading"><div><p className="eyebrow">CHRONICLE</p><h2 id="timeline-title">Memory Timeline <sup>{memories.length.toString().padStart(2, "0")}</sup></h2><p>Your musical life, arranged by when it happened—not when it was streamed.</p></div></header>
    <div className="memory-toolbar">
      <label className="memory-search"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search notes, songs, moods, places" aria-label="Search memories" /></label>
      <label>Mood<select value={mood} onChange={(event) => setMood(event.target.value)}><option value="">All moods</option>{moodOptions.map((option) => <option key={option}>{option}</option>)}</select></label>
      <label>From<input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
      <label>To<input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
      <button onClick={() => setOldestFirst((current) => !current)}>{oldestFirst ? "Oldest first" : "Newest first"}</button>
    </div>
    {!filtered.length ? <div className="memory-empty"><span>○</span><h3>No memories on this frequency.</h3><p>Play a song and choose “Capture this moment,” or loosen the current filters.</p></div> : Object.entries(grouped).map(([group, entries]) => <section className="timeline-group" key={group}><div className="timeline-date"><span>{group}</span><i /></div><div className="timeline-list">{entries.map((memory) => {
      const track = tracks.find((item) => item.id === memory.trackId);
      return <article className="memory-card" key={memory.id}>
        <MemoryVisual memory={memory} track={track} />
        <div className="memory-card-copy"><div className="memory-meta"><span>{memory.memoryDate}{memory.approximateTime ? ` · ${memory.approximateTime}` : ""}</span><b className={`analysis-status ${memory.aiStatus}`}>{memory.aiStatus === "complete" ? "AI ENRICHED" : memory.aiStatus === "fallback" ? "LOCALLY ANALYZED" : "ENRICHMENT UNAVAILABLE"}</b></div>
          <h3>{memory.title}</h3><p>{memory.note}</p><div className="memory-song"><strong>{memory.trackTitle}</strong> — {memory.artist}{memory.playbackTimestamp !== undefined ? ` · ${formatDuration(memory.playbackTimestamp)}` : ""}</div>
          <div className="memory-tags">{memory.moods.map((tag) => <span key={tag}>{tag}</span>)}{memory.place && <span>⌖ {memory.place}</span>}{!track && <span className="missing">Re-import track</span>}</div>
        </div>
        <div className="memory-card-actions"><button onClick={() => onReplay(memory)}>Replay moment</button><button onClick={() => onOpenTrack(memory.trackId)} disabled={!track}>Open song</button><button onClick={() => onEdit(memory)}>Edit</button><button className="danger" onClick={() => onDelete(memory)}>Delete</button></div>
      </article>;
    })}</div></section>)}
  </section>;
}
