"use client";

import { useEffect, useRef } from "react";
import { Track } from "@/types/music";

interface MemoryPreviewDialogProps {
  open: boolean;
  track?: Track;
  onClose: () => void;
}

export function MemoryPreviewDialog({ open, track, onClose }: MemoryPreviewDialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) closeRef.current?.focus();
  }, [open]);

  if (!open) return null;
  return <div className="memory-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="memory-dialog" role="dialog" aria-modal="true" aria-labelledby="memory-dialog-title">
      <button ref={closeRef} className="dialog-close" onClick={onClose} aria-label="Close memory preview">×</button>
      <p className="eyebrow">COMING NEXT</p>
      <h2 id="memory-dialog-title">Turn a song into a place you can return to.</h2>
      <p className="memory-dialog-track">{track ? `${track.title} — ${track.artist}` : "Your current track"}</p>
      <div className="memory-preview-fields"><span>Note</span><span>Mood</span><span>Date</span><span>Place</span></div>
      <p>Memory cards will let you attach a note, a feeling, a date, and a place to the songs that carried you there. This preview is intentionally not saved yet.</p>
      <button className="dialog-done" onClick={onClose}>Got it</button>
    </section>
  </div>;
}
