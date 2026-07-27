"use client";

import { MemoryConstellation } from "@/components/MemoryConstellation";
import { MemoryTimeline } from "@/components/MemoryTimeline";
import { RecentMoments } from "@/components/RecentMoments";
import { MomentsView, SongMemory, Track } from "@/types/music";

interface MomentsHubProps {
  tab: MomentsView;
  memories: SongMemory[];
  tracks: Track[];
  commandSearch?: string;
  onTabChange: (tab: MomentsView) => void;
  onReplay: (memory: SongMemory) => void;
  onEdit: (memory: SongMemory) => void;
  onDelete: (memory: SongMemory) => void;
  onOpenTrack: (trackId: string) => void;
  onUseAsJourneyStart: (memoryId: string) => void;
  onUseAsJourneyEnd: (memoryId: string) => void;
}

export function MomentsHub(props: MomentsHubProps) {
  return <section className="hub-page" aria-labelledby="moments-heading">
    <header className="hub-heading"><div><p className="eyebrow">YOUR LISTENING LIFE</p><h2 id="moments-heading">Moments</h2><p>The songs you chose to remember, without turning listening into homework.</p></div><span>{props.memories.length} saved</span></header>
    <nav className="hub-tabs" aria-label="Moment views">
      {([["recent", "Recent"], ["timeline", "Timeline"], ["map", "Map"]] as Array<[MomentsView, string]>).map(([tab, label]) => <button key={tab} className={props.tab === tab ? "active" : ""} onClick={() => props.onTabChange(tab)} aria-current={props.tab === tab ? "page" : undefined}>{label}</button>)}
    </nav>
    {props.tab === "recent" && <RecentMoments memories={props.memories} tracks={props.tracks} onReplay={props.onReplay} onEdit={props.onEdit} onDelete={props.onDelete} />}
    {props.tab === "timeline" && <MemoryTimeline memories={props.memories} tracks={props.tracks} commandSearch={props.commandSearch} onReplay={props.onReplay} onEdit={props.onEdit} onDelete={props.onDelete} onOpenTrack={props.onOpenTrack} embedded />}
    {props.tab === "map" && <MemoryConstellation memories={props.memories} tracks={props.tracks} onReplay={props.onReplay} onOpenTrack={props.onOpenTrack} onUseAsRouteStart={props.onUseAsJourneyStart} onUseAsRouteEnd={props.onUseAsJourneyEnd} embedded />}
  </section>;
}
