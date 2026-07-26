"use client";

import { SongMemory, Track } from "@/types/music";
import { formatDuration } from "@/utils/audio";

interface MemoryReplayOverlayProps {
  memory: SongMemory;
  track?: Track;
  onClose: () => void;
}

export function MemoryReplayOverlay({ memory, track, onClose }: MemoryReplayOverlayProps) {
  return <aside className={`replay-overlay atmosphere-${memory.visualProfile.gradientHint}`} aria-label="Replaying memory">
    <button onClick={onClose} aria-label="Exit memory replay">Exit moment ×</button>
    <p className="eyebrow">REPLAYING A MOMENT</p>
    <h2>{memory.title}</h2>
    <blockquote>{memory.note}</blockquote>
    <div className="replay-meta"><span>{memory.memoryDate}</span>{memory.place && <span>⌖ {memory.place}</span>}{memory.playbackTimestamp !== undefined && <span>↳ {formatDuration(memory.playbackTimestamp)}</span>}</div>
    <div className="memory-tags">{memory.moods.map((mood) => <span key={mood}>{mood}</span>)}</div>
    <p className="replay-track">{memory.trackTitle} — {memory.artist}</p>
    {!track && <p className="replay-missing">This memory is safe, but its audio needs to be re-imported before it can play.</p>}
  </aside>;
}
