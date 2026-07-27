"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { CommandIntent, parseCommand } from "@/lib/memory";

interface CommandBarProps {
  onExecute: (intent: CommandIntent) => void;
}

export function CommandBar({ onExecute }: CommandBarProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [intent, setIntent] = useState<CommandIntent>();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setOpen(true); }
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  useEffect(() => { if (open) window.setTimeout(() => inputRef.current?.focus(), 0); }, [open]);
  const interpretQuery = () => setIntent(parseCommand(query));
  const updateQuery = (value: string) => {
    setQuery(value);
    setIntent(value.trim() ? parseCommand(value) : undefined);
  };
  const interpret = (event: FormEvent) => { event.preventDefault(); interpretQuery(); };
  const run = () => {
    if (!intent || intent.type === "unknown") return;
    onExecute(intent);
    setOpen(false); setQuery(""); setIntent(undefined);
  };
  return <><button className="command-trigger" onClick={() => setOpen(true)}><span>⌘</span> Echo Command <kbd>Ctrl K</kbd></button>{open && <div className="command-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}><section className="command-bar" role="dialog" aria-modal="true" aria-label="Echo Command Bar"><form onSubmit={interpret}><span>⌕</span><input ref={inputRef} value={query} onChange={(event) => updateQuery(event.target.value)} placeholder="Create a 20-minute focus mix…" aria-label="Command" /><button className="command-submit" type="button" aria-label="Interpret command" onClick={interpretQuery}>Interpret ↵</button><kbd>ESC</kbd></form><div className="command-examples"><button onClick={() => updateQuery("Create a playlist called Hackathon")}>Create Hackathon playlist</button><button onClick={() => updateQuery("Continue this vibe")}>Continue this vibe</button><button onClick={() => updateQuery("Replay my latest moment")}>Replay latest moment</button><button onClick={() => updateQuery("Build a journey from nervous to confident")}>Nervous → confident</button></div>{intent && <div className={`command-intent ${intent.type}`}><span>PLANNED ACTION</span><strong>{intent.label}</strong>{intent.type !== "unknown" && <button onClick={run}>Run action ↗</button>}</div>}<p>Commands perform real local actions. Echo89 never deletes anything without asking.</p></section></div>}</>;
}
