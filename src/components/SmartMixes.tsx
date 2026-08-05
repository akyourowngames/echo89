"use client";
/* eslint-disable @next/next/no-img-element -- local Blob artwork cannot use Next image optimization. */

import { FormEvent, useMemo, useState } from "react";
import { definitionFromIntent, parseSmartMixIntent, presetToDefinition, SmartMixPreset } from "@/lib/mixes";
import { Playlist, SmartMixDefinition, Track } from "@/types/music";
import { formatDuration } from "@/utils/audio";

interface SmartMixesProps {
  tracks: Track[];
  activeTrack?: Track;
  savedMixes: Playlist[];
  onGenerate: (definition: SmartMixDefinition, title: string) => Track[];
  onPlay: (tracks: Track[], title: string) => void;
  onSave: (tracks: Track[], title: string, definition: SmartMixDefinition) => Promise<void>;
}

const presets: Array<[SmartMixPreset, string, string]> = [
  ["continue", "Continue this vibe", "Stay close to the current song"],
  ["calmer", "Make it calmer", "Ease the energy down"],
  ["energy", "Raise the energy", "Build toward a lift"],
  ["focus", "Deep focus", "Steady, clear, and low-distraction"],
  ["late-night", "Late-night drive", "Warm motion after dark"],
  ["rediscover", "Rediscover something", "Bring forgotten tracks forward"],
  ["memory-lane", "Memory lane", "Lean into songs carrying moments"],
  ["moment", "Build from this moment", "Use the current song and memories"],
];

export function SmartMixes({ tracks, activeTrack, savedMixes, onGenerate, onPlay, onSave }: SmartMixesProps) {
  const [prompt, setPrompt] = useState("");
  const [preview, setPreview] = useState<{ title: string; tracks: Track[]; definition: SmartMixDefinition }>();
  const [intentVisible, setIntentVisible] = useState(false);
  const intent = useMemo(() => parseSmartMixIntent(prompt), [prompt]);
  const enoughTracks = tracks.filter((track) => Boolean(track.url)).length >= 2;

  const generate = (definition: SmartMixDefinition, title: string) => {
    const result = onGenerate(definition, title);
    setPreview({ title, tracks: result, definition });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!prompt.trim()) return;
    setIntentVisible(true);
    generate(definitionFromIntent(intent, activeTrack?.id), intent.title);
  };

  return <section className="smart-mixes-view">
    <div className="smart-prompt-panel"><p className="eyebrow">ONE SENTENCE, YOUR MUSIC</p><h3>What should this mix feel like?</h3><form onSubmit={submit}><input value={prompt} onChange={(event) => { setPrompt(event.target.value); setIntentVisible(false); }} maxLength={280} placeholder="Focused coding music that slowly gets more energetic." /><button type="submit" disabled={!prompt.trim() || !enoughTracks}>Create Smart Mix</button></form>{intentVisible && <div className="intent-summary"><span>{intent.direction?.replaceAll("-", " ")}</span>{intent.moods.map((mood) => <span key={mood}>{mood}</span>)}{intent.durationMinutes && <span>{intent.durationMinutes} min</span>}<p>Echo89 interpreted the sentence locally, then scored only tracks on this device.</p></div>}</div>
    <div className="preset-grid">{presets.map(([preset, title, description]) => <button key={preset} onClick={() => generate(presetToDefinition(preset, { sourceTrackId: activeTrack?.id, seed: `${preset}|${activeTrack?.id ?? "library"}` }), title)} disabled={!enoughTracks}><span>↗</span><strong>{title}</strong><small>{description}</small></button>)}</div>
    {!enoughTracks && <div className="inline-empty">Import a few more tracks to create a varied Smart Mix. Local generation works without AI.</div>}
    {preview && <section className="mix-preview"><header><div><p className="eyebrow">MIX PREVIEW</p><h3>{preview.title}</h3><span>{preview.tracks.length} tracks · {formatDuration(preview.tracks.reduce((total, track) => total + (track.duration ?? 0), 0))}</span></div><div><button onClick={() => onPlay(preview.tracks, preview.title)} disabled={!preview.tracks.length}>Play now</button><button onClick={() => onSave(preview.tracks, preview.title, preview.definition)} disabled={!preview.tracks.length}>Save as playlist</button><button onClick={() => generate({ ...preview.definition, seed: `${preview.definition.seed}|again` }, preview.title)}>Regenerate</button></div></header><ol>{preview.tracks.map((track, index) => <li key={track.id}><span>{String(index + 1).padStart(2, "0")}</span><div className="mix-preview-art">{track.cover ? <img src={track.cover} alt="" /> : <i>{track.title.slice(0, 1)}</i>}</div><div><strong>{track.title}</strong><small>{track.artist}</small></div><span>{formatDuration(track.duration)}</span></li>)}</ol></section>}
    {savedMixes.length > 0 && <section className="saved-smart-mixes"><h3>Saved Smart Mixes</h3><p>{savedMixes.length} saved in your local playlists.</p></section>}
  </section>;
}
