"use client";

import { MemoryRoutes } from "@/components/MemoryRoutes";
import { PlaylistView } from "@/components/PlaylistView";
import { SmartMixes } from "@/components/SmartMixes";
import {
  MixesView,
  Playlist,
  SavedRoute,
  SmartMixDefinition,
  SongMemory,
  Track,
} from "@/types/music";

interface MixesHubProps {
  tab: MixesView;
  playlists: Playlist[];
  tracks: Track[];
  activeTrack?: Track;
  queueIds: string[];
  memories: SongMemory[];
  routes: SavedRoute[];
  journeyStartId?: string;
  journeyDestinationId?: string;
  onTabChange: (tab: MixesView) => void;
  onCreatePlaylist: (name: string, description?: string, trackIds?: string[]) => Promise<Playlist>;
  onUpdatePlaylist: (playlist: Playlist) => Promise<void>;
  onDeletePlaylist: (playlist: Playlist) => Promise<void>;
  onDuplicatePlaylist: (playlist: Playlist) => Promise<void>;
  onPlayPlaylist: (playlist: Playlist, startTrackId?: string, shuffle?: boolean) => void;
  onQueuePlaylist: (playlist: Playlist) => void;
  onGenerateSmartMix: (definition: SmartMixDefinition, title: string) => Track[];
  onPlaySmartMix: (tracks: Track[], title: string) => void;
  onSaveSmartMix: (tracks: Track[], title: string, definition: SmartMixDefinition) => Promise<void>;
  onGenerateJourney: (input: { startMemoryId?: string; destinationMemoryId?: string; startMood?: string; destinationMood?: string; count: number }) => Promise<SavedRoute | null>;
  onStartJourney: (route: SavedRoute) => void;
  onDeleteJourney: (route: SavedRoute) => void;
  onSaveJourney: (route: SavedRoute) => Promise<void>;
}

export function MixesHub(props: MixesHubProps) {
  return <section className="hub-page" aria-labelledby="mixes-heading">
    <header className="hub-heading"><div><p className="eyebrow">PERSONAL, LOCAL, REPLAYABLE</p><h2 id="mixes-heading">Mixes</h2><p>Make a playlist normally, describe a Smart Mix, or travel between two moments.</p></div><span>{props.playlists.length} saved</span></header>
    <nav className="hub-tabs" aria-label="Mix views">
      {([["playlists", "Playlists"], ["smart", "Smart Mixes"], ["journeys", "Journey Mixes"]] as Array<[MixesView, string]>).map(([tab, label]) => <button key={tab} className={props.tab === tab ? "active" : ""} onClick={() => props.onTabChange(tab)} aria-current={props.tab === tab ? "page" : undefined}>{label}</button>)}
    </nav>
    {props.tab === "playlists" && <PlaylistView playlists={props.playlists} tracks={props.tracks} activeTrack={props.activeTrack} queueIds={props.queueIds} onCreate={props.onCreatePlaylist} onUpdate={props.onUpdatePlaylist} onDelete={props.onDeletePlaylist} onDuplicate={props.onDuplicatePlaylist} onPlay={props.onPlayPlaylist} onAddToQueue={props.onQueuePlaylist} />}
    {props.tab === "smart" && <SmartMixes tracks={props.tracks} activeTrack={props.activeTrack} savedMixes={props.playlists.filter((playlist) => playlist.type === "smart")} onGenerate={props.onGenerateSmartMix} onPlay={props.onPlaySmartMix} onSave={props.onSaveSmartMix} />}
    {props.tab === "journeys" && <MemoryRoutes memories={props.memories} tracks={props.tracks} routes={props.routes} initialStartId={props.journeyStartId} initialDestinationId={props.journeyDestinationId} onGenerate={props.onGenerateJourney} onStart={props.onStartJourney} onDelete={props.onDeleteJourney} onSaveAsPlaylist={props.onSaveJourney} embedded />}
  </section>;
}
