"use client";
/* eslint-disable @next/next/no-img-element -- route art can be a runtime Blob URL. */

import { useEffect } from "react";
import { SavedRoute, SongMemory, Track } from "@/types/music";

interface RouteJourneyOverlayProps {
  route: SavedRoute;
  activeTrackId: string;
  tracks: Track[];
  memories: SongMemory[];
  onExit: () => void;
}

const clampPercent = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 100);

export function RouteJourneyOverlay({ route, activeTrackId, tracks, memories, onExit }: RouteJourneyOverlayProps) {
  const stageIndex = Math.max(0, route.stages.findIndex((stage) => stage.trackId === activeTrackId));
  const stage = route.stages[stageIndex] ?? route.stages[0];
  const track = tracks.find((item) => item.id === stage?.trackId);
  const memory = memories.filter((item) => item.trackId === stage?.trackId).sort((left, right) => right.memoryDate.localeCompare(left.memoryDate))[0];
  const progress = route.stages.length <= 1 ? 1 : stageIndex / (route.stages.length - 1);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onExit(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onExit]);

  if (!stage) return null;
  return <aside
    className="route-journey-overlay"
    role="dialog"
    aria-modal="true"
    aria-label={`Route journey: ${route.title}`}
    style={{ "--journey-energy": stage.target.energy, "--journey-valence": stage.target.valence, "--journey-progress": progress } as React.CSSProperties}
  >
    <div className="route-journey-noise" aria-hidden="true" />
    <header><div><p className="eyebrow">JOURNEY MODE</p><h2>{route.title}</h2></div><button onClick={onExit} autoFocus>Exit Journey <span>Esc</span></button></header>
    <div className="journey-progress" aria-label={`Stage ${stageIndex + 1} of ${route.stages.length}`}>
      {route.stages.map((routeStage, index) => <div className={index === stageIndex ? "active" : index < stageIndex ? "passed" : ""} key={`${routeStage.trackId}-${index}`}><i /><span>{String(index + 1).padStart(2, "0")}</span><b>{routeStage.label}</b></div>)}
      <em style={{ transform: `translateX(${progress * 100}%)` }} aria-hidden="true" />
    </div>
    <div className="journey-grid">
      <section className="journey-art" aria-label="Current route track">
        <div className="journey-artwork">{track?.cover ? <img src={track.cover} alt={`Artwork for ${track.title}`} /> : <span>89</span>}</div>
        <p>NOW CROSSING</p><h3>{track?.title ?? "Unavailable track"}</h3><small>{track ? `${track.artist}${track.album ? ` · ${track.album}` : ""}` : "Re-import this local file to continue."}</small>
      </section>
      <section className="journey-stage" key={`${route.id}-${stageIndex}`}>
        <p className="eyebrow">STAGE {String(stageIndex + 1).padStart(2, "0")} / {String(route.stages.length).padStart(2, "0")}</p>
        <h3>{stage.label}</h3><p className="journey-reason">{stage.reason}</p>
        <details className="journey-analysis"><summary>Why this song?</summary><dl><div><dt>Energy</dt><dd>{clampPercent(stage.target.energy)}</dd></div><div><dt>Light</dt><dd>{clampPercent(stage.target.valence)}</dd></div><div><dt>Intensity</dt><dd>{clampPercent(stage.target.intensity)}</dd></div><div><dt>Focus</dt><dd>{clampPercent(stage.target.focus)}</dd></div></dl><div className="journey-score">FIT <strong>{clampPercent(stage.score)}%</strong></div></details>
      </section>
      <section className="journey-memory" key={memory?.id ?? stage.trackId}>
        <p className="eyebrow">MOMENT ON THIS SONG</p>{memory ? <><h3>{memory.title}</h3>{memory.note && <blockquote>{memory.note}</blockquote>}<div>{memory.moods.map((mood) => <span key={mood}>{mood}</span>)}</div><small>{memory.memoryDate}{memory.place ? ` · ${memory.place}` : ""}</small></> : <><h3>Just the music</h3><p>This stage does not need a saved moment. You can remember it later if it becomes one.</p></>}
      </section>
    </div>
    <footer><span>JOURNEY PROGRESS</span><i><b style={{ width: `${Math.round((stageIndex + 1) / route.stages.length * 100)}%` }} /></i><strong>{Math.round((stageIndex + 1) / route.stages.length * 100)}%</strong></footer>
  </aside>;
}
