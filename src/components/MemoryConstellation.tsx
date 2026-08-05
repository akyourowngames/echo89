"use client";

import { CSSProperties, PointerEvent, useEffect, useMemo, useState, WheelEvent } from "react";
import { moodOptions, positionMemory } from "@/lib/memory";
import { SongMemory, Track } from "@/types/music";

interface MemoryConstellationProps {
  memories: SongMemory[];
  tracks: Track[];
  onReplay: (memory: SongMemory) => void;
  onOpenTrack: (trackId: string) => void;
  onUseAsRouteStart: (memoryId: string) => void;
  onUseAsRouteEnd: (memoryId: string) => void;
  embedded?: boolean;
}

type Connection = { from: string; to: string; label: string; kind: "song" | "mood" | "scene" };

function shared(values: string[], other: string[]) {
  const theirs = new Set(other.map((value) => value.toLowerCase()));
  return values.find((value) => theirs.has(value.toLowerCase()));
}

function nodeColor(memory: SongMemory) {
  const hue = Math.round(22 + memory.emotionalProfile.valence * 88 + memory.emotionalProfile.energy * 30);
  return `hsl(${hue} 82% ${52 + memory.emotionalProfile.intensity * 14}%)`;
}

function emotionalLabels(memory: SongMemory): string[] {
  const labels: string[] = [];
  labels.push(memory.emotionalProfile.energy > 0.68 ? "Energetic" : memory.emotionalProfile.energy < 0.34 ? "Still" : "Steady");
  labels.push(memory.emotionalProfile.valence > 0.68 ? "Bright" : memory.emotionalProfile.valence < 0.34 ? "Reflective" : "Balanced");
  if (memory.emotionalProfile.focus > 0.7) labels.push("Focused");
  if (memory.emotionalProfile.intensity > 0.7) labels.push("Intense");
  return labels.slice(0, 3);
}

export function MemoryConstellation({ memories, tracks, onReplay, onOpenTrack, onUseAsRouteStart, onUseAsRouteEnd, embedded = false }: MemoryConstellationProps) {
  const [selectedId, setSelectedId] = useState<string>();
  const [mood, setMood] = useState("");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [drag, setDrag] = useState<{ x: number; y: number; originX: number; originY: number }>();
  const visible = useMemo(() => mood ? memories.filter((memory) => memory.moods.includes(mood)) : memories, [memories, mood]);
  useEffect(() => {
    if (visible.length <= 2) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  }, [visible.length]);
  const positions = useMemo(() => {
    const placed: Array<{ id: string; x: number; y: number; radius: number }> = [];
    [...visible].sort((left, right) => left.id.localeCompare(right.id)).forEach((memory, memoryIndex) => {
      const base = visible.length === 1 ? { x: 50, y: 48, radius: 3.6 } : positionMemory(memory);
      let candidate = { ...base };
      for (let attempt = 0; attempt < 24; attempt += 1) {
        const collides = placed.some((position) => Math.hypot(position.x - candidate.x, position.y - candidate.y) < position.radius + candidate.radius + 3.2);
        if (!collides) break;
        const angle = memoryIndex * 2.399 + attempt * 1.618;
        const distance = 3 + attempt * 1.35;
        candidate = { ...base, x: Math.max(8, Math.min(92, base.x + Math.cos(angle) * distance)), y: Math.max(8, Math.min(92, base.y + Math.sin(angle) * distance)) };
      }
      placed.push({ id: memory.id, ...candidate });
    });
    return new Map(placed.map((position) => [position.id, position]));
  }, [visible]);
  const connections = useMemo<Connection[]>(() => {
    const result: Connection[] = [];
    for (let index = 0; index < visible.length; index += 1) {
      for (let compare = index + 1; compare < visible.length; compare += 1) {
        const left = visible[index]; const right = visible[compare];
        if (left.trackId === right.trackId) result.push({ from: left.id, to: right.id, label: "Same song", kind: "song" });
        else {
          const sharedMood = shared(left.moods, right.moods);
          const sharedScene = shared(left.sceneTags, right.sceneTags);
          if (sharedMood) result.push({ from: left.id, to: right.id, label: `Shared mood: ${sharedMood}`, kind: "mood" });
          else if (sharedScene) result.push({ from: left.id, to: right.id, label: `Shared scene: ${sharedScene}`, kind: "scene" });
        }
      }
    }
    return result;
  }, [visible]);
  const selected = visible.length === 1 ? visible[0] : visible.find((memory) => memory.id === selectedId) ?? memories.find((memory) => memory.id === selectedId);
  const startPan = (event: PointerEvent<SVGSVGElement>) => {
    if ((event.target as Element).closest("[data-memory-node]")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ x: event.clientX, y: event.clientY, originX: pan.x, originY: pan.y });
  };
  const movePan = (event: PointerEvent<SVGSVGElement>) => { if (drag) setPan({ x: drag.originX + (event.clientX - drag.x) / 8, y: drag.originY + (event.clientY - drag.y) / 8 }); };
  const endPan = () => setDrag(undefined);
  const onWheel = (event: WheelEvent<SVGSVGElement>) => { event.preventDefault(); setZoom((current) => Math.max(0.65, Math.min(2.4, current + (event.deltaY < 0 ? 0.12 : -0.12)))); };

  return <section className={embedded ? "constellation-page map-view" : "constellation-page memory-page"} id="memory-map" aria-labelledby="constellation-title">
    <header className={embedded ? "map-toolbar" : "memory-page-heading"}><div>{!embedded && <p className="eyebrow">EXPLORE VISUALLY</p>}<h2 id="constellation-title">{embedded ? "Your musical memory map" : "Moment Map"}</h2><p>Each node is one saved moment. Lines appear only when moments share a song, mood, or scene.</p></div><div className="constellation-controls"><label>Mood<select value={mood} onChange={(event) => setMood(event.target.value)}><option value="">All moments</option>{moodOptions.map((option) => <option key={option}>{option}</option>)}</select></label><button onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>Fit map</button></div></header>
    {!visible.length ? <div className="memory-empty"><span>✦</span><h3>Your map is clear.</h3><p>Capture a moment while a song is playing and Echo89 will place it here. No demo memories are added.</p></div> : <div className="constellation-layout">
      <div className="constellation-canvas">
        <div className="axis-label axis-calm">LOW ENERGY</div><div className="axis-label axis-energy">HIGH ENERGY</div><div className="axis-label axis-dark">HEAVIER</div><div className="axis-label axis-light">LIGHTER</div>
        <svg viewBox="0 0 100 100" role="img" aria-label={`Emotional map containing ${visible.length} memories and ${connections.length} relationships`} onPointerDown={startPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan} onWheel={onWheel}>
          <defs><filter id="memoryGlow"><feGaussianBlur stdDeviation=".9" result="blur" /><feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
          <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
            {connections.map((connection) => {
              const from = positions.get(connection.from); const to = positions.get(connection.to);
              if (!from || !to) return null;
              return <line key={`${connection.from}-${connection.to}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} className={`constellation-link ${connection.kind}`}><title>{connection.label}</title></line>;
            })}
            {visible.map((memory, index) => {
              const position = positions.get(memory.id) ?? positionMemory(memory);
              const isSelected = memory.id === selectedId || visible.length === 1;
              const color = nodeColor(memory);
              return <g data-memory-node key={memory.id} className={isSelected ? "memory-node selected" : "memory-node"} role="button" tabIndex={0} aria-label={`${memory.title}, ${memory.moods.join(", ")}`} onClick={() => setSelectedId(memory.id)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedId(memory.id); } }} style={{ color } as CSSProperties}>
                <circle cx={position.x} cy={position.y} r={position.radius + .9 + memory.emotionalProfile.nostalgia * .9} className="memory-halo" />
                <circle cx={position.x} cy={position.y} r={position.radius + .35} className="memory-ring" />
                <circle cx={position.x} cy={position.y} r={position.radius} className="memory-core" filter="url(#memoryGlow)" />
                <text x={position.x} y={position.y + .65} textAnchor="middle" className="memory-node-index">{String(index + 1).padStart(2, "0")}</text>
                <text x={position.x} y={position.y + position.radius + 3} textAnchor="middle" className="memory-node-label">{memory.title}</text>
              </g>;
            })}
          </g>
        </svg>
        <div className="zoom-readout">{Math.round(zoom * 100)}%</div><div className="constellation-caption"><span><i className="memory-key" /> memory</span><span><i className="connection-key" /> shared signal</span><b>{connections.length} links</b></div>
      </div>
      <aside className="constellation-inspector">{selected ? <><p className="eyebrow">SELECTED MOMENT</p><h3>{selected.title}</h3>{selected.note && <p>{selected.note}</p>}<div className="memory-tags">{emotionalLabels(selected).map((tag) => <span key={tag}>{tag}</span>)}</div><p className="constellation-track">{selected.trackTitle} — {selected.artist}</p><button onClick={() => onReplay(selected)}>Replay moment</button><button onClick={() => onOpenTrack(selected.trackId)} disabled={!tracks.some((track) => track.id === selected.trackId)}>Play associated song</button><div className="route-pair"><button onClick={() => onUseAsRouteStart(selected.id)}>Start a journey here</button><button onClick={() => onUseAsRouteEnd(selected.id)}>Journey toward this</button></div><details className="map-details"><summary>Analysis details</summary><dl><div><dt>Energy</dt><dd>{Math.round(selected.emotionalProfile.energy * 100)}</dd></div><div><dt>Light</dt><dd>{Math.round(selected.emotionalProfile.valence * 100)}</dd></div><div><dt>Intensity</dt><dd>{Math.round(selected.emotionalProfile.intensity * 100)}</dd></div></dl></details></> : <><p className="eyebrow">EXPLORE VISUALLY</p><h3>Select a moment.</h3><p>Every numbered node is one saved moment. A line means two moments genuinely share a song, mood, or scene.</p><p className="constellation-track">{visible.length === 1 ? "Your first moment is centered and ready to explore." : "Select a node to replay it or begin a Journey Mix."}</p></>}</aside>
    </div>}
    <details className="accessible-memory-list"><summary>Accessible list view</summary>{visible.map((memory) => <button key={memory.id} onClick={() => setSelectedId(memory.id)}>{memory.title} — {memory.trackTitle} — {memory.moods.join(", ")}</button>)}</details>
  </section>;
}
