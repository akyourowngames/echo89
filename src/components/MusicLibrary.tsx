/* eslint-disable @next/next/no-img-element -- runtime Blob URLs and Cover Art Archive URLs cannot use Next image optimization. */
import { useState } from "react";
import { Playlist, Track } from "@/types/music";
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
  playlists?: Playlist[];
  onAddTracksToPlaylist?: (trackIds: string[], playlistId: string) => void;
  onCreatePlaylistFromTracks?: (trackIds: string[]) => void;
  onAddTracksToQueue?: (tracks: Track[]) => void;
  onRemember?: (track: Track) => void;
}

function initials(track: Track): string {
  return `${track.artist} ${track.title}`.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

export function MusicLibrary({ tracks, search, sort, onPlay, onAddToQueue, onRemove, onEnrich, enriching, playlists = [], onAddTracksToPlaylist, onCreatePlaylistFromTracks, onAddTracksToQueue, onRemember }: MusicLibraryProps) {
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const filteredTracks = tracks
    .filter((track) => `${track.title} ${track.artist} ${track.album ?? ""}`.toLowerCase().includes(search.toLowerCase()))
    .sort((left, right) => {
      if (sort === "title") return left.title.localeCompare(right.title);
      if (sort === "artist") return left.artist.localeCompare(right.artist);
      return right.createdAt.localeCompare(left.createdAt);
    });
  if (!filteredTracks.length) return <div className="library-empty">No tracks match that signal. Try a different search.</div>;
  const selectedTracks = filteredTracks.filter((track) => selected.has(track.id));
  return <><div className="library-selection-bar"><button onClick={() => { setSelecting((current) => !current); setSelected(new Set()); }}>{selecting ? "Done selecting" : "Select tracks"}</button>{selecting && <><span>{selected.size} selected</span><button onClick={() => onAddTracksToQueue?.(selectedTracks)} disabled={!selected.size}>Add to queue</button><button onClick={() => onCreatePlaylistFromTracks?.([...selected])} disabled={!selected.size}>Create playlist</button>{playlists.length > 0 && <label>Add to playlist<select defaultValue="" onChange={(event) => { if (event.target.value) onAddTracksToPlaylist?.([...selected], event.target.value); event.target.value = ""; }} disabled={!selected.size}><option value="">Choose…</option>{playlists.filter((playlist) => playlist.type === "manual").map((playlist) => <option value={playlist.id} key={playlist.id}>{playlist.name}</option>)}</select></label>}</>}</div><div className="track-list" role="list">
    {filteredTracks.map((track, index) => <article className="track-row" key={track.id} role="listitem">
      <span className="track-index">{selecting ? <input type="checkbox" checked={selected.has(track.id)} onChange={(event) => setSelected((current) => { const next = new Set(current); if (event.target.checked) next.add(track.id); else next.delete(track.id); return next; })} aria-label={`Select ${track.title}`} /> : String(index + 1).padStart(2, "0")}</span>
      <span className="track-art"><i>{initials(track)}</i>{track.cover && <img src={track.cover} alt="" onError={(event) => { event.currentTarget.style.display = "none"; }} />}</span>
      <span className="track-title"><strong>{track.title}</strong><small>{track.artist}{track.album ? ` · ${track.album}` : ""}</small></span>
      <span className={`source-badge ${track.source}`}>{track.source === "demo" ? "DEMO" : "LOCAL"}</span>
      <span className={`metadata-badge ${track.metadataStatus}`}>{enriching.has(track.id) ? "LOOKING UP" : track.metadataStatus}</span>
      <span className="track-duration">{formatDuration(track.duration)}</span>
      <div className="track-actions"><button className="add-track" onClick={() => onPlay(track)} aria-label={`Play ${track.title}`}><span>▶</span> Play</button><details className="track-more"><summary aria-label={`More actions for ${track.title}`}>•••</summary><div><button onClick={() => onAddToQueue(track)}>Add to queue</button>{playlists.length > 0 && <label>Add to playlist<select defaultValue="" onChange={(event) => { if (event.target.value) onAddTracksToPlaylist?.([track.id], event.target.value); event.target.value = ""; }}><option value="">Choose…</option>{playlists.filter((playlist) => playlist.type === "manual").map((playlist) => <option value={playlist.id} key={playlist.id}>{playlist.name}</option>)}</select></label>}{onRemember && <button onClick={() => onRemember(track)}>Remember this</button>}{track.source === "local" && <button onClick={() => onEnrich(track)} disabled={enriching.has(track.id)}>Find artwork</button>}{track.source === "local" && <button className="danger" onClick={() => onRemove(track)}>Remove from library</button>}</div></details></div>
    </article>)}
  </div></>;
}
