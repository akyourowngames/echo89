# Echo98

Echo98 is a local-first music player for the moment after a song ends but the feeling stays. It modernizes the compact, expressive personality of classic desktop players without carrying forward their bitmap UI.

> Classic players played files. Echo98 connects music with memories.

## MVP features

- Custom Echo98 player built on `HTMLAudioElement`, not a visible legacy player skin
- Spectrum visualization and a seven-band Web Audio equalizer
- Queue controls, seek, volume/mute, shuffle, repeat modes, and keyboard-accessible controls
- Generated, royalty-free WAV demo signals in `public/audio/`
- Multi-file local import with duplicate detection and embedded title, artist, album, year, duration, and artwork extraction
- Artwork fallbacks built into the UI when a file does not include cover art
- Optional metadata enrichment through MusicBrainz and Cover Art Archive—only track text metadata is sent, never audio
- IndexedDB persistence through Dexie for local tracks, their audio/artwork Blobs, queue, player preferences, and theme
- Searchable/sortable library with queue, enrichment, and remove actions
- Mobile-friendly sidebar, player, queue, library, themes, and a memory-card preview dialog

## Architecture

```text
Next.js App Router
├── Client: audio playback, Web Audio visualizer, metadata parsing, IndexedDB, local files
└── Route handler: sanitized MusicBrainz metadata lookup and Cover Art Archive URL resolution
```

Imported music remains in the browser. Echo98 never uploads audio files, local paths, or library contents. Browser storage is finite; the app shows an approximate quota and lets users request storage protection when their browser supports it.

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

```bash
npx tsc --noEmit
npm run lint
npm run build
npm run start
```

## Demo audio

The two short files in `public/audio/` are synthesized WAV tones created only for playback verification. Replace them by editing `src/data/demoTracks.ts` and adding royalty-free or self-owned audio to `public/audio/`. Do not add commercial recordings to the repository.

## Metadata and artwork

Echo98 reads embedded metadata in the browser with `music-metadata`. If a local track has reliable embedded metadata, that remains the source of truth. The optional enrichment action sends only a sanitized title, artist, and album to the app’s `/api/music/metadata` route. That route rate-limits MusicBrainz calls, uses a timeout and conservative score threshold, and returns a Cover Art Archive URL only when a strong release match exists.

No MusicBrainz or Cover Art Archive API key is required.

MusicBrainz asks clients to identify themselves and stay below one request per second; the route follows those requirements. See the [MusicBrainz Web Service documentation](https://musicbrainz.org/doc/Web_Service) and [MusicBrainz API guidance](https://musicbrainz.org/doc/MusicBrainz_API).

## Vercel deployment

1. Push this repository to GitHub.
2. Import the repository in Vercel.
3. Select the detected Next.js framework settings.
4. Deploy—no environment variables or database provisioning are required.

The metadata route is a standard Next.js route handler and the player’s browser APIs run only in client components, so the project is Vercel-compatible without a filesystem-backed runtime.

## Limitations

- Persistent local audio depends on available browser quota and user settings.
- Online metadata enrichment requires an internet connection and a confident MusicBrainz match.
- Memories and Timeline are intentionally preview-only in this MVP; no memory notes are stored yet.

## Roadmap

- Song memories with mood, place, and date tags
- Memory timeline
- Semantic memory search
- AI-generated memory playlists
- Optional cloud sync

## Attribution and disclaimer

Echo98 is an independent hackathon project. It is not affiliated with, endorsed by, or connected to Winamp or its owners. The finished app does not ship or expose Webamp.
