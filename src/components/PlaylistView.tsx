"use client";
/* eslint-disable @next/next/no-img-element -- local Blob artwork cannot use Next image optimization. */

import { FormEvent, useMemo, useState } from "react";
import { Playlist, Track } from "@/types/music";
import { formatDuration } from "@/utils/audio";

interface PlaylistViewProps {
  playlists: Playlist[];
  tracks: Track[];
  activeTrack?: Track;
  queueIds: string[];
  onCreate: (name: string, description?: string, trackIds?: string[]) => Promise<Playlist>;
  onUpdate: (playlist: Playlist) => Promise<void>;
  onDelete: (playlist: Playlist) => Promise<void>;
  onDuplicate: (playlist: Playlist) => Promise<void>;
  onPlay: (playlist: Playlist, startTrackId?: string, shuffle?: boolean) => void;
  onAddToQueue: (playlist: Playlist) => void;
}

function PlaylistCover({ playlist, tracks }: { playlist: Playlist; tracks: Track[] }) {
  const covers = (playlist.coverTrackIds?.length ? playlist.coverTrackIds : playlist.trackIds).map((id) => tracks.find((track) => track.id === id)?.cover).filter((cover): cover is string => Boolean(cover)).slice(0, 4);
  return <div className={`playlist-cover cover-count-${covers.length}`}>{covers.length ? covers.map((cover, index) => <img src={cover} alt="" key={`${cover}-${index}`} />) : <span>{playlist.name.slice(0, 2).toUpperCase()}</span>}</div>;
}

export function PlaylistView({ playlists, tracks, activeTrack, queueIds, onCreate, onUpdate, onDelete, onDuplicate, onPlay, onAddToQueue }: PlaylistViewProps) {
  const [selectedId, setSelectedId] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const selected = playlists.find((playlist) => playlist.id === selectedId);
  const durationFor = (playlist: Playlist) => playlist.trackIds.reduce((total, id) => total + (tracks.find((track) => track.id === id)?.duration ?? 0), 0);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    const playlist = await onCreate(name, description);
    setName(""); setDescription(""); setCreating(false); setSelectedId(playlist.id);
  };
  const manualPlaylists = useMemo(() => playlists.filter((playlist) => playlist.type === "manual"), [playlists]);

  if (selected) {
    const move = async (index: number, direction: -1 | 1) => {
      const target = index + direction;
      if (target < 0 || target >= selected.trackIds.length) return;
      const next = selected.trackIds.slice();
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      await onUpdate({ ...selected, trackIds: next, coverTrackIds: next.slice(0, 4), updatedAt: new Date().toISOString() });
    };
    return <section className="playlist-detail">
      <button className="back-link" onClick={() => setSelectedId(undefined)}>← All playlists</button>
      <header><PlaylistCover playlist={selected} tracks={tracks} /><div><p className="eyebrow">{selected.type.toUpperCase()} PLAYLIST</p><h3>{selected.name}</h3><p>{selected.description || "Your music, in your order."}</p><span>{selected.trackIds.length} tracks · {formatDuration(durationFor(selected))}</span><div className="playlist-primary-actions"><button onClick={() => onPlay(selected)}>Play</button><button onClick={() => onPlay(selected, undefined, true)}>Shuffle</button><button onClick={() => onAddToQueue(selected)}>Add to queue</button></div></div></header>
      <div className="playlist-track-list">{selected.trackIds.map((trackId, index) => {
        const track = tracks.find((item) => item.id === trackId);
        return <article className={!track?.url ? "missing" : ""} key={`${trackId}-${index}`}>
          <span>{String(index + 1).padStart(2, "0")}</span>
          <div><strong>{track?.title ?? "Local track unavailable"}</strong><small>{track ? track.artist : "Re-import required"}</small></div>
          <span>{track?.duration ? formatDuration(track.duration) : "—"}</span>
          <div><button onClick={() => move(index, -1)} disabled={index === 0} aria-label={`Move track ${index + 1} up`}>↑</button><button onClick={() => move(index, 1)} disabled={index === selected.trackIds.length - 1} aria-label={`Move track ${index + 1} down`}>↓</button><button onClick={() => track && onPlay(selected, track.id)} disabled={!track?.url}>▶</button><button className="danger" onClick={() => onUpdate({ ...selected, trackIds: selected.trackIds.filter((_, itemIndex) => itemIndex !== index), updatedAt: new Date().toISOString() })}>×</button></div>
        </article>;
      })}</div>
      <footer className="playlist-detail-footer"><button onClick={async () => {
        const next = window.prompt("Playlist name", selected.name);
        if (next?.trim()) await onUpdate({ ...selected, name: next.trim(), updatedAt: new Date().toISOString() });
      }}>Rename</button><button onClick={() => onDuplicate(selected)}>Duplicate</button><button className="danger" onClick={() => onDelete(selected)}>Delete playlist</button></footer>
    </section>;
  }

  return <section className="playlists-view">
    <div className="mix-section-actions"><div><h3>Your playlists</h3><p>Build them manually, save the queue, or keep a generated mix.</p></div><div><button onClick={() => setCreating((current) => !current)}>New playlist</button><button onClick={() => { setName(`Queue · ${new Date().toLocaleDateString(undefined, { month: "short", day: "numeric" })}`); setCreating(true); }}>Save current queue</button></div></div>
    {creating && <form className="playlist-create" onSubmit={async (event) => {
      if (name.startsWith("Queue · ")) {
        event.preventDefault();
        if (!name.trim()) return;
        const playlist = await onCreate(name, description, queueIds);
        setName(""); setDescription(""); setCreating(false); setSelectedId(playlist.id);
        return;
      }
      await submit(event);
    }}><label>Name<input autoFocus value={name} onChange={(event) => setName(event.target.value)} maxLength={100} placeholder="Late Night" required /></label><label>Description <span>optional</span><input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={280} placeholder="Music for the final stretch" /></label><div><button type="button" onClick={() => setCreating(false)}>Cancel</button><button type="submit">Create</button></div></form>}
    {!manualPlaylists.length ? <div className="memory-empty"><span>＋</span><h3>No playlists yet.</h3><p>Create a playlist, save the current queue, or let Echo89 build a mix from your music.</p></div> : <div className="playlist-grid">{manualPlaylists.map((playlist) => <article className="playlist-card" key={playlist.id}><button className="playlist-open" onClick={() => setSelectedId(playlist.id)}><PlaylistCover playlist={playlist} tracks={tracks} /><div><p>{playlist.trackIds.length} tracks · {formatDuration(durationFor(playlist))}</p><h3>{playlist.name}</h3><span>{playlist.description || "Personal playlist"}</span></div></button><footer><button onClick={() => onPlay(playlist)}>▶ Play</button>{activeTrack && !playlist.trackIds.includes(activeTrack.id) && <button onClick={() => onUpdate({ ...playlist, trackIds: [...playlist.trackIds, activeTrack.id], coverTrackIds: [...playlist.trackIds, activeTrack.id].slice(0, 4), updatedAt: new Date().toISOString() })}>+ Current song</button>}<button onClick={() => setSelectedId(playlist.id)}>Open</button></footer></article>)}</div>}
  </section>;
}
