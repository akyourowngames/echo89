"use client";

import { PointerEvent, useMemo, useState, WheelEvent } from "react";
import { moodOptions, positionMemory } from "@/lib/memory";
import { SongMemory, Track } from "@/types/music";

interface MemoryConstellationProps {
  memories: SongMemory[];
  tracks: Track[];
  onReplay: (memory: SongMemory) => void;
  onOpenTrack: (trackId: string) => void;
  onUseAsRouteStart: (memoryId: string) => void;
  onUseAsRouteEnd: (memoryId: string) => void;
}

export function MemoryConstellation({ memories, tracks, onReplay, onOpenTrack, onUseAsRouteStart, onUseAsRouteEnd }: MemoryConstellationProps) {
  const [selectedId, setSelectedId] = useState<string>();
  const [mood, setMood] = useState("");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [drag, setDrag] = useState<{ x: number; y: number; originX: number; originY: number }>();
  const visible = useMemo(() => mood ? memories.filter((memory) => memory.moods.includes(mood)) : memories, [memories, mood]);
  const positions = useMemo(() => {
    const placed: Array<{ id: string; x: number; y: number; radius: number }> = [];
    [...visible].sort((left, right) => left.id.localeCompare(right.id)).forEach((memory, memoryIndex) => {
      const base = positionMemory(memory);
      let candidate = { ...base };
      for (let attempt = 0; attempt < 24; attempt += 1) {
        const collides = placed.some((position) => Math.hypot(position.x - candidate.x, position.y - candidate.y) < position.radius + candidate.radius + 3.5);
        if (!collides) break;
        const angle = memoryIndex * 2.399 + attempt * 1.618;
        const distance = 3.5 + attempt * 1.6;
        candidate = {
          ...base,
          x: Math.max(8, Math.min(92, base.x + Math.cos(angle) * distance)),
          y: Math.max(8, Math.min(92, base.y + Math.sin(angle) * distance)),
        };
      }
      placed.push({ id: memory.id, ...candidate });
    });
    return new Map(placed.map((position) => [position.id, position]));
  }, [visible]);
  const selected = memories.find((memory) => memory.id === selectedId);
  const startPan = (event: PointerEvent<SVGSVGElement>) => {
    if ((event.target as Element).closest("[data-memory-node]")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ x: event.clientX, y: event.clientY, originX: pan.x, originY: pan.y });
  };
  const movePan = (event: PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    setPan({ x: drag.originX + (event.clientX - drag.x) / 8, y: drag.originY + (event.clientY - drag.y) / 8 });
  };
  const endPan = () => setDrag(undefined);
  const onWheel = (event: WheelEvent<SVGSVGElement>) => {
    event.preventDefault();
    setZoom((current) => Math.max(0.65, Math.min(2.4, current + (event.deltaY < 0 ? 0.12 : -0.12))));
  };

  return <section className="constellation-page memory-page" id="memories" aria-labelledby="constellation-title">
    <header className="memory-page-heading"><div><p className="eyebrow">EMOTIONAL CARTOGRAPHY</p><h2 id="constellation-title">Memory Constellation</h2><p>Energy moves left to right. Emotional light rises upward. Every position is stable and derived from the memory itself.</p></div><div className="constellation-controls"><label>Mood<select value={mood} onChange={(event) => setMood(event.target.value)}><option value="">All signals</option>{moodOptions.map((option) => <option key={option}>{option}</option>)}</select></label><button onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>Reset view</button></div></header>
    {!visible.length ? <div className="memory-empty"><span>✦</span><h3>Your map begins with one moment.</h3><p>Play a song, capture what it means, and it will appear here.</p></div> : <div className="constellation-layout">
      <div className="constellation-canvas">
        <div className="axis-label axis-calm">STILL</div><div className="axis-label axis-energy">ENERGETIC</div><div className="axis-label axis-dark">DARKER</div><div className="axis-label axis-light">LIGHTER</div>
        <svg viewBox="0 0 100 100" role="img" aria-label={`Emotional map containing ${visible.length} memories`} onPointerDown={startPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan} onWheel={onWheel}>
          <defs><filter id="memoryGlow"><feGaussianBlur stdDeviation="1.5" result="blur" /><feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
          <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
            {visible.map((memory) => {
              const position = positions.get(memory.id) ?? positionMemory(memory);
              const trackOffset = memory.trackId.endsWith("1") ? -5 : 5;
              return <line key={`line-${memory.id}`} x1={position.x} y1={position.y} x2={position.x + trackOffset} y2={position.y + 8} className="constellation-link" />;
            })}
            {visible.map((memory) => {
              const position = positions.get(memory.id) ?? positionMemory(memory);
              const trackOffset = memory.trackId.endsWith("1") ? -5 : 5;
              return <circle key={`track-${memory.id}`} cx={position.x + trackOffset} cy={position.y + 8} r="1.15" className="track-node" />;
            })}
            {visible.map((memory) => {
              const position = positions.get(memory.id) ?? positionMemory(memory);
              const isSelected = memory.id === selectedId;
              return <g data-memory-node key={memory.id} className={isSelected ? "memory-node selected" : "memory-node"} role="button" tabIndex={0} aria-label={`${memory.title}, ${memory.moods.join(", ")}`} onClick={() => setSelectedId(memory.id)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedId(memory.id); } }}>
                <circle cx={position.x} cy={position.y} r={position.radius + memory.emotionalProfile.nostalgia * 2.2} className="memory-halo" style={{ opacity: 0.12 + memory.emotionalProfile.nostalgia * 0.34 }} />
                <circle cx={position.x} cy={position.y} r={position.radius} className="memory-core" filter="url(#memoryGlow)" />
                <text x={position.x} y={position.y + position.radius + 3.4} textAnchor="middle">{memory.title}</text>
              </g>;
            })}
          </g>
        </svg>
        <div className="zoom-readout">{Math.round(zoom * 100)}%</div>
      </div>
      <aside className="constellation-inspector">{selected ? <><p className="eyebrow">{selected.isDemo ? "DEMO MEMORY" : "SELECTED MEMORY"}</p><h3>{selected.title}</h3><p>{selected.note}</p><div className="memory-tags">{selected.moods.map((tag) => <span key={tag}>{tag}</span>)}</div><dl><div><dt>Energy</dt><dd>{Math.round(selected.emotionalProfile.energy * 100)}</dd></div><div><dt>Valence</dt><dd>{Math.round(selected.emotionalProfile.valence * 100)}</dd></div><div><dt>Intensity</dt><dd>{Math.round(selected.emotionalProfile.intensity * 100)}</dd></div></dl><button onClick={() => onReplay(selected)}>Replay moment</button><button onClick={() => onOpenTrack(selected.trackId)} disabled={!tracks.some((track) => track.id === selected.trackId)}>Play associated song</button><div className="route-pair"><button onClick={() => onUseAsRouteStart(selected.id)}>Set as route origin</button><button onClick={() => onUseAsRouteEnd(selected.id)}>Set as destination</button></div></> : <><p className="eyebrow">HOW TO READ THE MAP</p><h3>Select a memory node.</h3><p>Larger nodes carry more intensity. Stronger halos hold more nostalgia. Small nodes are their associated tracks.</p></>}</aside>
    </div>}
    <details className="accessible-memory-list"><summary>Accessible list view</summary>{visible.map((memory) => <button key={memory.id} onClick={() => setSelectedId(memory.id)}>{memory.title} — {memory.trackTitle} — {memory.moods.join(", ")}</button>)}</details>
  </section>;
}
