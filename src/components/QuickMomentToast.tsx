"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { SongMemory } from "@/types/music";

interface QuickMomentToastProps {
  memory: SongMemory;
  onUpdateNote: (memory: SongMemory, note: string) => Promise<void>;
  onAddDetails: (memory: SongMemory) => void;
  onClose: () => void;
}

export function QuickMomentToast({ memory, onUpdateNote, onAddDetails, onClose }: QuickMomentToastProps) {
  const [note, setNote] = useState(memory.note);
  const [focused, setFocused] = useState(false);
  const [saving, setSaving] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (focused) return;
    timerRef.current = window.setTimeout(onClose, 8_000);
    return () => window.clearTimeout(timerRef.current);
  }, [focused, onClose]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const save = async (event?: FormEvent) => {
    event?.preventDefault();
    setSaving(true);
    await onUpdateNote(memory, note.trim());
    setSaving(false);
    onClose();
  };

  return <aside className="moment-toast" role="status" aria-live="polite" aria-label="Moment saved">
    <button className="moment-toast-close" onClick={onClose} aria-label="Close moment confirmation">×</button>
    <p className="eyebrow">MOMENT SAVED</p>
    <h3>{memory.title}</h3>
    <p className="moment-toast-track">{memory.trackTitle} · {memory.artist}</p>
    <form onSubmit={save}>
      <label><span className="sr-only">Add a note</span><input value={note} onChange={(event) => setNote(event.target.value)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} maxLength={280} placeholder="Add a note… (optional)" /></label>
      <div className="moment-toast-moods">{memory.moods.slice(0, 3).map((mood) => <span key={mood}>{mood}</span>)}</div>
      <footer><button type="submit" disabled={saving}>{saving ? "Saving…" : "Done"}</button><button type="button" onClick={() => onAddDetails(memory)}>Add details</button></footer>
    </form>
  </aside>;
}
