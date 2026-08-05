"use client";
/* eslint-disable @next/next/no-img-element -- local Blob artwork cannot use Next image optimization. */

import { SongMemory, Track } from "@/types/music";
import { formatDuration } from "@/utils/audio";

interface RecentMomentsProps {
  memories: SongMemory[];
  tracks: Track[];
  onReplay: (memory: SongMemory) => void;
  onEdit: (memory: SongMemory) => void;
  onDelete: (memory: SongMemory) => void;
}

export function RecentMoments({ memories, tracks, onReplay, onEdit, onDelete }: RecentMomentsProps) {
  const recent = memories.slice().sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  if (!recent.length) return <div className="memory-empty moments-empty"><span>◎</span><h3>Your first moment starts with a song.</h3><p>Play something and press “Remember this.” Echo89 saves the song and timestamp instantly.</p></div>;
  return <div className="recent-moments">
    {recent.map((memory) => {
      const track = tracks.find((item) => item.id === memory.trackId);
      const artwork = track?.cover || memory.artworkUrl;
      const date = new Date(`${memory.memoryDate}T${memory.approximateTime || "12:00"}`);
      return <article className="recent-moment-card" key={memory.id}>
        <div className="recent-moment-art">{artwork ? <img src={artwork} alt="" /> : <span>{memory.trackTitle.slice(0, 2).toUpperCase()}</span>}</div>
        <div className="recent-moment-copy">
          <p>{Number.isNaN(date.valueOf()) ? memory.memoryDate : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</p>
          <h3>{memory.title}</h3>
          <strong>{memory.trackTitle} · {memory.artist}</strong>
          {memory.note && <blockquote>{memory.note}</blockquote>}
          <div>{memory.moods.slice(0, 3).map((mood) => <span key={mood}>{mood}</span>)}{memory.playbackTimestamp !== undefined && <span>{formatDuration(memory.playbackTimestamp)}</span>}</div>
        </div>
        <div className="recent-moment-actions"><button onClick={() => onReplay(memory)}>Replay</button><button onClick={() => onEdit(memory)}>Edit</button><button className="danger" onClick={() => onDelete(memory)}>Delete</button></div>
      </article>;
    })}
  </div>;
}
