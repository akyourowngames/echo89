# Echo89

Echo89 is a private, local-first music player for saving the feeling around a song—not only the file. It combines a modern desktop-player personality with memory capture, replayable moments, an emotional constellation, and deterministic Memory Routes.

> Classic players played files. Echo89 remembers what they meant.

Live app: [echo89.vercel.app](https://echo89.vercel.app)

## What ships

- Fully custom, responsive Echo89 player using `HTMLAudioElement` and the Web Audio API
- Real seek, queue, next/previous, shuffle, repeat, volume, spectrum, and seven-band equalizer controls
- Multi-file local audio import with embedded metadata/artwork extraction and duplicate detection
- Automatic title cleanup for download-style filenames such as `Artist Song (mp3.pm).mp3`
- Optional MusicBrainz matching and same-origin Cover Art Archive proxy—no artwork API key required
- Local memory capture with title, note, date, approximate time, place, people, moods, photo, and playback timestamp
- Replay that opens the saved moment and seeks to its stored timestamp
- Searchable, filterable, editable memory timeline
- Stable SVG Memory Constellation with pan, zoom, keyboard access, list fallback, and route endpoint selection
- Deterministic Memory Routes generated from real library and memory data, with scores and stage explanations
- `Ctrl/Cmd + K` command bar for navigation, search, replay, and route generation
- Locally cached sonic profiles measured only after explicit playback
- Validated JSON export/import for memories, routes, and safe settings
- Three switchable themes and mobile navigation

## Architecture

```text
Next.js App Router
├── Browser only
│   ├── HTMLAudioElement + Web Audio
│   ├── local file and embedded metadata parsing
│   ├── Dexie / IndexedDB
│   ├── tracks, queue, memories, routes, settings
│   └── deterministic Memory DNA and route engine
└── Server routes
    ├── /api/music/metadata          sanitized MusicBrainz search
    ├── /api/music/artwork/[id]      cached Cover Art Archive proxy
    ├── /api/memories/enrich         optional Kilo free-model enrichment
    └── /api/memories/models         live Kilo free-model discovery
```

The IndexedDB database intentionally retains its original internal name during the Echo89 rebrand so existing local libraries migrate instead of being erased. Schema version 2 adds memories, sonic profiles, and routes.

## Memory DNA

Every saved memory receives a usable structure:

- moods and scene tags
- energy, valence, intensity, nostalgia, and focus values from `0` to `1`
- atmosphere, gradient, and motion hints

The memory is committed to IndexedDB first. Echo89 immediately creates deterministic local Memory DNA from the note and selected moods, so the full experience works offline. The optional server route uses Kilo's free-model gateway and validates the returned JSON before accepting it. Malformed or unavailable output never blocks saving and never replaces valid local data.

## Memory Routes

A route interpolates between an origin and destination emotional profile. Each stage scores real library tracks by:

- emotional distance from the target stage
- measured or deterministically estimated sonic profile
- artist repetition penalty
- recent-playback penalty
- unavailable-audio penalty
- stable seeded tie-breaking

The same inputs and seed produce the same route. Every stage exposes its score and a plain-language selection reason.

## Privacy

- Imported audio, embedded artwork, personal photos, memories, and sonic samples stay in the browser.
- Audio bytes, file paths, photos, and the full library are never sent to Echo89 server routes.
- Artwork lookup sends only cleaned track text to MusicBrainz.
- Optional AI enrichment sends only the current memory text, selected moods, place, and associated track text.
- JSON backups exclude audio Blobs and photos by design.
- There are no accounts, analytics, or cloud-sync requirements.

## Artwork and API keys

Artwork lookup does **not** require an API key. Echo89 first reads embedded cover art. Coverless tracks are matched through the public MusicBrainz API, then the image is fetched through Echo89’s cached Cover Art Archive proxy. A deliberate server-side rate limit, timeout, descriptive user agent, and confidence thresholds avoid reckless matches.

The optional memory-enrichment route uses Kilo. It defaults to an anonymously accessible `:free` model, so no key is required for the default setup. Add a Kilo key only if you want authenticated Kilo usage or a different allowed model:

```powershell
Copy-Item .env.example .env.local
# Edit .env.local and add your key.
npm run dev
```

Never put the key in a `NEXT_PUBLIC_` variable. On Vercel, add `KILO_API_KEY` under Project Settings → Environment Variables and redeploy. `KILO_MEMORY_MODEL` is optional and must be a currently available Kilo model ID. The live `/api/memories/models` route lists the currently available free IDs.

## Run locally

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Quality gates

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run start
```

The Vitest suite covers Memory DNA fallback and validation, emotional/sonic distance, interpolation endpoints, deterministic route generation, availability penalties, command parsing, timeline filtering, legacy-memory normalization, and backup validation.

## Demo flow

1. Play a legal synthesized demo signal or import an audio file you own.
2. Choose **Capture this moment**, write a note, select moods, and save.
3. Open **Timeline** and replay the memory at its saved timestamp.
4. Open **Memories** to explore the stable constellation.
5. Select origin and destination nodes, then open **Routes**.
6. Generate and start a reproducible emotional journey.
7. Press `Ctrl/Cmd + K` and try `Replay my latest memory` or `Build a journey from nervous to confident`.
8. Export a memory backup from the Data controls.

When the memory database is empty, Echo89 seeds clearly labeled demo memories attached only to the repository’s synthesized demo tracks.

## Demo audio and legal note

The files in `public/audio/` are short synthesized WAV tones created for verification. Do not commit commercial recordings or personal imports. Echo89 is an independent hackathon project and is not affiliated with, endorsed by, or connected to Winamp or its owners. No Webamp or legacy Winamp skin is shipped or displayed.

## Known limitations

- Persistent local audio depends on browser quota and storage policy.
- MusicBrainz artwork quality depends on filename/embedded metadata quality and an internet connection.
- Browser autoplay policy may require a user gesture.
- Sonic analysis starts only after the user explicitly plays a track.
- Route quality improves as the local library and saved-memory history grow.

## License

MIT. See [LICENSE](LICENSE).
