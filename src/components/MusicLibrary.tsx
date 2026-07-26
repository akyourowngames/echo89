/* eslint-disable @next/next/no-img-element -- runtime Blob URLs and Cover Art Archive URLs cannot use Next image optimization. */
import { Track } from "@/types/music";
import { formatDuration } from "@/utils/audio";

export type LibrarySort = "recent" | "title" | "artist";

interface MusicLibraryProps {
  tracks: Track[];
  search: string;
  sort: LibrarySort;
  onPlay: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onRemove: (track: Track) => void;
  onEnrich: (track: Track) => void;
  enriching: Set<string>;
}

function initials(track: Track): string {
  return `${track.artist} ${track.title}`.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

export function MusicLibrary({ tracks, search, sort, onPlay, onAddToQueue, onRemove, onEnrich, enriching }: MusicLibraryProps) {
  const filteredTracks = tracks
    .filter((track) => `${track.title} ${track.artist} ${track.album ?? ""}`.toLowerCase().includes(search.toLowerCase()))
    .sort((left, right) => {
      if (sort === "title") return left.title.localeCompare(right.title);
      if (sort === "artist") return left.artist.localeCompare(right.artist);
      return right.createdAt.localeCompare(left.createdAt);
    });
  if (!filteredTracks.length) return <div className="library-empty">No tracks match that signal. Try a different search.</div>;
  return <div className="track-list" role="list">
    {filteredTracks.map((track, index) => <article className="track-row" key={track.id} role="listitem">
      <span className="track-index">{String(index + 1).padStart(2, "0")}</span>
      <span className="track-art"><i>{initials(track)}</i>{track.cover && <img src={track.cover} alt="" onError={(event) => { event.currentTarget.style.display = "none"; }} />}</span>
      <span className="track-title"><strong>{track.title}</strong><small>{track.artist}{track.album ? ` · ${track.album}` : ""}</small></span>
      <span className={`source-badge ${track.source}`}>{track.source === "demo" ? "DEMO" : "LOCAL"}</span>
      <span className={`metadata-badge ${track.metadataStatus}`}>{enriching.has(track.id) ? "LOOKING UP" : track.metadataStatus}</span>
      <span className="track-duration">{formatDuration(track.duration)}</span>
      <div className="track-actions"><button className="add-track" onClick={() => onPlay(track)} aria-label={`Play ${track.title}`}><span>▶</span> Play</button><button className="row-utility" onClick={() => onAddToQueue(track)} aria-label={`Add ${track.title} to queue`}>+</button>{track.source === "local" && <button className="row-utility artwork-action" onClick={() => onEnrich(track)} disabled={enriching.has(track.id)} aria-label={`Find artwork and metadata for ${track.title}`} title="Find artwork">✦</button>}{track.source === "local" && <button className="row-utility destructive" onClick={() => onRemove(track)} aria-label={`Remove ${track.title} from library`}>×</button>}</div>
    </article>)}
  </div>;
}
