"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { moodOptions } from "@/lib/memory";
import { SongMemory, Track } from "@/types/music";
import { formatDuration } from "@/utils/audio";

export interface MemoryDraft {
  title: string;
  note: string;
  memoryDate: string;
  approximateTime?: string;
  place?: string;
  people: string[];
  moods: string[];
  photoBlob?: Blob;
  playbackTimestamp?: number;
}

interface MemoryCaptureDialogProps {
  open: boolean;
  track?: Track;
  playbackTimestamp: number;
  initialMemory?: SongMemory;
  onClose: () => void;
  onSave: (draft: MemoryDraft) => Promise<void>;
}

export function MemoryCaptureDialog({ open, track, playbackTimestamp, initialMemory, onClose, onSave }: MemoryCaptureDialogProps) {
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [memoryDate, setMemoryDate] = useState("");
  const [approximateTime, setApproximateTime] = useState("");
  const [place, setPlace] = useState("");
  const [people, setPeople] = useState("");
  const [moods, setMoods] = useState<string[]>([]);
  const [photoBlob, setPhotoBlob] = useState<Blob>();
  const [rememberPosition, setRememberPosition] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(initialMemory?.title ?? "");
    setNote(initialMemory?.note ?? "");
    setMemoryDate(initialMemory?.memoryDate ?? new Date().toISOString().slice(0, 10));
    setApproximateTime(initialMemory?.approximateTime ?? "");
    setPlace(initialMemory?.place ?? "");
    setPeople(initialMemory?.people?.join(", ") ?? "");
    setMoods(initialMemory?.moods ?? []);
    setPhotoBlob(initialMemory?.photoBlob);
    setRememberPosition(initialMemory?.playbackTimestamp !== undefined || !initialMemory);
    window.setTimeout(() => noteRef.current?.focus(), 0);
  }, [initialMemory, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  if (!open) return null;
  const toggleMood = (mood: string) => setMoods((current) => current.includes(mood) ? current.filter((item) => item !== mood) : [...current, mood].slice(-6));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!track) return;
    setSaving(true);
    await onSave({
      title: title.trim(),
      note: note.trim(),
      memoryDate,
      approximateTime: approximateTime || undefined,
      place: place.trim() || undefined,
      people: people.split(",").map((person) => person.trim()).filter(Boolean).slice(0, 12),
      moods,
      photoBlob,
      playbackTimestamp: rememberPosition ? playbackTimestamp : undefined,
    });
    setSaving(false);
  };

  return <div className="memory-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <form className="memory-dialog capture-dialog" role="dialog" aria-modal="true" aria-labelledby="capture-title" onSubmit={submit}>
      <button className="dialog-close" type="button" onClick={onClose} aria-label="Close memory capture">×</button>
      <p className="eyebrow">MOMENT DETAILS</p>
      <h2 id="capture-title">{initialMemory ? "Edit this moment." : "Add more to this moment."}</h2>
      <p className="memory-dialog-track">{track ? `${track.title} — ${track.artist}` : "No current track"}</p>
      <div className="capture-grid">
        <label className="field-wide"><span>Memory title <i>optional</i></span><input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder="Before the final submission" /></label>
        <label className="field-wide"><span>Note <i>optional</i></span><textarea ref={noteRef} value={note} onChange={(event) => setNote(event.target.value)} maxLength={2_000} placeholder="Working late before the hackathon submission." /></label>
      </div>
      <fieldset className="mood-picker"><legend>Mood suggestions <i>optional</i></legend><div>{moodOptions.map((mood) => <button key={mood} type="button" className={moods.includes(mood) ? "selected" : ""} onClick={() => toggleMood(mood)} aria-pressed={moods.includes(mood)}>{mood}</button>)}</div></fieldset>
      <details className="advanced-memory-fields"><summary>More details</summary><div className="capture-grid">
        <label><span>Date</span><input type="date" value={memoryDate} onChange={(event) => setMemoryDate(event.target.value)} required /></label>
        <label><span>Approximate time <i>optional</i></span><input type="time" value={approximateTime} onChange={(event) => setApproximateTime(event.target.value)} /></label>
        <label><span>Place <i>optional</i></span><input value={place} onChange={(event) => setPlace(event.target.value)} maxLength={120} placeholder="My room" /></label>
        <label><span>People / private labels <i>optional</i></span><input value={people} onChange={(event) => setPeople(event.target.value)} maxLength={220} placeholder="Alex, hackathon team" /></label>
      </div><div className="capture-options">
        <label><input type="checkbox" checked={rememberPosition} onChange={(event) => setRememberPosition(event.target.checked)} /> Remember position {formatDuration(playbackTimestamp)}</label>
        <label className="photo-input">Private photo<input type="file" accept="image/*" onChange={(event) => setPhotoBlob(event.target.files?.[0])} /><span>{photoBlob ? "Photo ready · stored locally" : "Choose image"}</span></label>
      </div>{initialMemory && <p className="analysis-detail">Analysis: {initialMemory.aiStatus === "complete" ? "Kilo enrichment complete" : initialMemory.aiStatus === "failed" ? "Local Memory DNA active; Kilo unavailable" : "Local Memory DNA active"}</p>}</details>
      <div className="dialog-actions sticky-actions"><button type="button" onClick={onClose}>Cancel</button><button className="dialog-done" type="submit" disabled={saving || !track}>{saving ? "Saving…" : "Save changes"}</button></div>
      <p className="privacy-note">Saved to this browser first. Photos and audio never leave your device. Kilo can optionally enrich the text fields after saving; local Memory DNA is always ready first.</p>
    </form>
  </div>;
}
