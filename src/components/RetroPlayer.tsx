"use client";
/* eslint-disable @next/next/no-img-element -- runtime Blob URLs and Cover Art Archive URLs cannot use Next image optimization. */

import { useCallback, useEffect, useRef, useState } from "react";
import { PlayerPreferences, RepeatMode, SonicProfile, Track } from "@/types/music";
import { SmartMixPreset } from "@/lib/mixes";
import { formatDuration } from "@/utils/audio";

interface RetroPlayerProps {
  tracks: Track[];
  activeTrack: Track;
  onTrackChange: (trackId: string) => void;
  onPlaybackStart: (trackId: string) => void;
  onNotice: (notice: string) => void;
  autoplayRequest: number;
  preferences: PlayerPreferences;
  onPreferencesChange: (preferences: PlayerPreferences) => void;
  onRemoveFromQueue: (trackId: string) => void;
  onClearQueue: () => void;
  onAddMemory: (playbackTimestamp: number) => void;
  onMixFromHere?: (preset: SmartMixPreset) => void;
  onListeningProgress?: (trackId: string, currentTime: number, duration: number) => void;
  onPlaybackComplete?: (trackId: string, duration: number) => void;
  onSonicProfile?: (profile: SonicProfile) => void;
  seekRequest?: { trackId: string; time: number; nonce: number };
}

const equalizerBands = [60, 170, 480, 1_300, 3_600, 8_000, 14_000];

export function RetroPlayer({ tracks, activeTrack, onTrackChange, onPlaybackStart, onNotice, autoplayRequest, seekRequest, preferences, onPreferencesChange, onRemoveFromQueue, onClearQueue, onAddMemory, onMixFromHere, onListeningProgress, onPlaybackComplete, onSonicProfile }: RetroPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const filtersRef = useRef<BiquadFilterNode[]>([]);
  const contextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const frameRef = useRef<number | null>(null);
  const spectrumLevelsRef = useRef<number[]>([]);
  const shouldAutoplayRef = useRef(false);
  const playbackAttemptedRef = useRef(false);
  const sonicAccumulatorRef = useRef({ frames: 0, energy: 0, brightness: 0, texture: 0, rhythmicity: 0, previousEnergy: 0 });
  const sonicProfileReportedRef = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(activeTrack.duration ?? 0);
  const [showEqualizer, setShowEqualizer] = useState(false);
  const [eqValues, setEqValues] = useState<number[]>(equalizerBands.map(() => 0));
  const [audioError, setAudioError] = useState(false);
  const [mixMenuOpen, setMixMenuOpen] = useState(false);

  const activeIndex = Math.max(0, tracks.findIndex((track) => track.id === activeTrack.id));
  const displayedDuration = Number.isFinite(duration) && duration > 0 ? duration : activeTrack.duration ?? 0;
  const effectiveVolume = preferences.muted ? 0 : preferences.volume;

  const initialiseAudioGraph = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || sourceRef.current) return;
    try {
      const legacyWindow = window as typeof window & { webkitAudioContext?: typeof AudioContext };
      const AudioContextConstructor = window.AudioContext || legacyWindow.webkitAudioContext;
      if (!AudioContextConstructor) return;
      const context = new AudioContextConstructor();
      const source = context.createMediaElementSource(audio);
      const analyser = context.createAnalyser();
      // A larger FFT and faster smoothing make the display feel like a living
      // spectrum rather than a few low-frequency blocks.
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.7;
      const filters = equalizerBands.map((frequency) => {
        const filter = context.createBiquadFilter();
        filter.type = "peaking";
        filter.frequency.value = frequency;
        filter.Q.value = 1.15;
        return filter;
      });
      source.connect(filters[0]);
      filters.forEach((filter, index) => filter.connect(filters[index + 1] ?? analyser));
      analyser.connect(context.destination);
      sourceRef.current = source;
      analyserRef.current = analyser;
      filtersRef.current = filters;
      contextRef.current = context;
    } catch {
      onNotice("Visualizer unavailable in this browser. Playback still works.");
    }
  }, [onNotice]);

  const drawSpectrum = useCallback(() => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const bounds = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(bounds.width * ratio) || canvas.height !== Math.round(bounds.height * ratio)) {
      canvas.width = Math.round(bounds.width * ratio);
      canvas.height = Math.round(bounds.height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    const width = bounds.width;
    const height = bounds.height;
    context.clearRect(0, 0, width, height);
    const bars = 42;
    const gap = 2.5;
    const barWidth = (width - gap * (bars - 1)) / bars;
    const values = new Uint8Array(analyser?.frequencyBinCount ?? bars);
    const waveform = new Uint8Array(analyser?.fftSize ?? 32);
    analyser?.getByteFrequencyData(values);
    analyser?.getByteTimeDomainData(waveform);
    const energy = analyser
      ? waveform.reduce((total, sample) => total + Math.abs(sample - 128), 0) / (waveform.length * 128)
      : 0;
    if (analyser && isPlaying && !sonicProfileReportedRef.current && values.some((value) => value > 0)) {
      const spectralTotal = values.reduce((total, value) => total + value, 0);
      const brightness = spectralTotal
        ? values.reduce((total, value, index) => total + index * value, 0) / (spectralTotal * Math.max(1, values.length - 1))
        : 0;
      const arithmeticMean = spectralTotal / Math.max(1, values.length) / 255;
      const geometricMean = Math.exp(values.reduce((total, value) => total + Math.log(value / 255 + 0.0001), 0) / Math.max(1, values.length));
      const texture = arithmeticMean > 0 ? Math.min(1, geometricMean / arithmeticMean) : 0;
      const accumulator = sonicAccumulatorRef.current;
      const rhythmicity = Math.min(1, Math.abs(energy - accumulator.previousEnergy) * 7 + energy * 0.45);
      accumulator.frames += 1;
      accumulator.energy += Math.min(1, energy * 3.4);
      accumulator.brightness += brightness;
      accumulator.texture += texture;
      accumulator.rhythmicity += rhythmicity;
      accumulator.previousEnergy = energy;
      if (accumulator.frames >= 120) {
        const frames = accumulator.frames;
        sonicProfileReportedRef.current = true;
        onSonicProfile?.({
          trackId: activeTrack.id,
          energy: accumulator.energy / frames,
          brightness: accumulator.brightness / frames,
          texture: accumulator.texture / frames,
          rhythmicity: accumulator.rhythmicity / frames,
          status: "analyzed",
          analysisVersion: 1,
          updatedAt: new Date().toISOString(),
        });
      }
    }
    const now = performance.now() / 1000;
    if (spectrumLevelsRef.current.length !== bars) spectrumLevelsRef.current = Array.from({ length: bars }, () => 0);

    for (let index = 0; index < bars; index += 1) {
      // Logarithmic banding gives the high end enough visual resolution. A
      // small signal-derived floor keeps it alive when the recording has very
      // little treble, without turning the display into a fake idle animation.
      const from = Math.max(1, Math.floor(Math.pow(values.length - 1, index / bars)));
      const to = Math.max(from + 1, Math.floor(Math.pow(values.length - 1, (index + 1) / bars)));
      let bandTotal = 0;
      for (let bin = from; bin <= Math.min(to, values.length - 1); bin += 1) bandTotal += values[bin];
      const bandAverage = bandTotal / (Math.min(to, values.length - 1) - from + 1);
      const highFrequencyLift = 0.75 + (index / (bars - 1)) * 0.85;
      const shapedSignal = Math.pow(bandAverage / 255, 0.58) * highFrequencyLift;
      const texture = energy * (0.22 + (index / (bars - 1)) * 0.55) * (0.72 + Math.sin(now * (3.2 + index * 0.14) + index) * 0.28);
      const idleLevel = 0.09 + ((index * 31) % 37) / 420;
      const target = isPlaying ? Math.min(0.98, shapedSignal + texture) : idleLevel;
      const previous = spectrumLevelsRef.current[index] || 0;
      const level = target > previous ? previous + (target - previous) * 0.48 : previous + (target - previous) * 0.15;
      spectrumLevelsRef.current[index] = level;
      const barHeight = Math.max(4, level * height);
      const x = index * (barWidth + gap);
      const gradient = context.createLinearGradient(0, height, 0, height - barHeight);
      gradient.addColorStop(0, "rgba(230, 251, 88, .16)");
      gradient.addColorStop(1, "rgba(230, 251, 88, .98)");
      context.fillStyle = gradient;
      context.fillRect(x, height - barHeight, barWidth, barHeight);
      if (isPlaying && level > 0.06) {
        context.fillStyle = "rgba(255, 255, 232, .92)";
        context.fillRect(x, Math.max(0, height - barHeight - 1.5), barWidth, 1.5);
      }
    }
    if (isPlaying && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) frameRef.current = requestAnimationFrame(drawSpectrum);
  }, [activeTrack.id, isPlaying, onSonicProfile]);

  useEffect(() => {
    sonicProfileReportedRef.current = false;
    sonicAccumulatorRef.current = { frames: 0, energy: 0, brightness: 0, texture: 0, rhythmicity: 0, previousEnergy: 0 };
  }, [activeTrack.id]);

  useEffect(() => {
    drawSpectrum();
    return () => { if (frameRef.current) cancelAnimationFrame(frameRef.current); };
  }, [drawSpectrum]);

  useEffect(() => {
    if (!autoplayRequest) return;
    shouldAutoplayRef.current = true;
    playbackAttemptedRef.current = true;
    const audio = audioRef.current;
    if (!audio) return;
    const expectedSource = new URL(activeTrack.url, window.location.href).href;
    if (audio.currentSrc === expectedSource) {
      shouldAutoplayRef.current = false;
      void (async () => {
        try { initialiseAudioGraph(); await contextRef.current?.resume(); await audio.play(); }
        catch { onNotice("Playback needs a tap to begin in this browser."); }
      })();
    }
  }, [activeTrack.url, autoplayRequest, initialiseAudioGraph, onNotice]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setAudioError(false);
    setCurrentTime(0);
    setDuration(activeTrack.duration ?? 0);
    audio.src = activeTrack.url;
    audio.load();
    if (shouldAutoplayRef.current) {
      shouldAutoplayRef.current = false;
      void (async () => {
        try { initialiseAudioGraph(); await contextRef.current?.resume(); await audio.play(); }
        catch { onNotice("Playback needs a tap to begin in this browser."); }
      })();
    }
  }, [activeTrack.duration, activeTrack.id, activeTrack.url, initialiseAudioGraph, onNotice]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !seekRequest || seekRequest.trackId !== activeTrack.id) return;
    const applySeek = () => {
      const expectedSource = new URL(activeTrack.url, window.location.href).href;
      if (audio.currentSrc === expectedSource && Number.isFinite(seekRequest.time)) {
        audio.currentTime = Math.max(0, Math.min(seekRequest.time, Number.isFinite(audio.duration) ? audio.duration : seekRequest.time));
        setCurrentTime(audio.currentTime);
      }
    };
    if (audio.readyState >= 1) applySeek();
    else audio.addEventListener("loadedmetadata", applySeek, { once: true });
    return () => audio.removeEventListener("loadedmetadata", applySeek);
  }, [activeTrack.id, activeTrack.url, seekRequest]);

  useEffect(() => { if (audioRef.current) audioRef.current.volume = effectiveVolume; }, [effectiveVolume]);
  useEffect(() => () => { if (frameRef.current) cancelAnimationFrame(frameRef.current); void contextRef.current?.close(); }, []);

  const chooseTrack = useCallback((track: Track, autoplay = true) => {
    shouldAutoplayRef.current = autoplay;
    if (autoplay) playbackAttemptedRef.current = true;
    onTrackChange(track.id);
  }, [onTrackChange]);

  const advance = useCallback((direction: 1 | -1) => {
    if (!tracks.length) return;
    if (preferences.shuffle && direction === 1 && tracks.length > 1) {
      const candidates = tracks.filter((track) => track.id !== activeTrack.id);
      chooseTrack(candidates[Math.floor(Math.random() * candidates.length)]);
      return;
    }
    chooseTrack(tracks[(activeIndex + direction + tracks.length) % tracks.length]);
  }, [activeIndex, activeTrack.id, chooseTrack, preferences.shuffle, tracks]);

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      try { playbackAttemptedRef.current = true; initialiseAudioGraph(); await contextRef.current?.resume(); await audio.play(); onNotice(`Playing ${activeTrack.title}.`); }
      catch { onNotice("That track could not start. Try another audio file."); }
    } else { audio.pause(); onNotice("Playback paused."); }
  };

  const updatePreferences = (update: Partial<PlayerPreferences>) => onPreferencesChange({ ...preferences, ...update });
  const seek = (event: React.ChangeEvent<HTMLInputElement>) => { const nextTime = Number(event.target.value); if (audioRef.current) audioRef.current.currentTime = nextTime; setCurrentTime(nextTime); };
  const setEqualizer = (index: number, nextValue: number) => { setEqValues((current) => current.map((value, valueIndex) => valueIndex === index ? nextValue : value)); if (filtersRef.current[index]) filtersRef.current[index].gain.value = nextValue; };
  const cycleRepeat = () => { const repeat: RepeatMode = preferences.repeat === "off" ? "all" : preferences.repeat === "all" ? "one" : "off"; updatePreferences({ repeat }); };
  const handleEnded = (event: React.SyntheticEvent<HTMLAudioElement>) => {
    const expectedSource = new URL(activeTrack.url, window.location.href).href;
    if (event.currentTarget.currentSrc !== expectedSource) return;
    onPlaybackComplete?.(activeTrack.id, event.currentTarget.duration || displayedDuration);
    if (preferences.repeat === "one" && audioRef.current) { audioRef.current.currentTime = 0; void audioRef.current.play(); return; }
    if (activeIndex < tracks.length - 1 || preferences.repeat === "all" || preferences.shuffle) { advance(1); return; }
    setIsPlaying(false);
  };
  const handleAudioError = (event: React.SyntheticEvent<HTMLAudioElement>) => {
    const expectedSource = new URL(activeTrack.url, window.location.href).href;
    if (event.currentTarget.currentSrc !== expectedSource || !playbackAttemptedRef.current) return;
    setAudioError(true); setIsPlaying(false); onNotice("Audio source unavailable. Import a local track or try another file.");
  };

  return <div className="echo-player">
    <audio ref={audioRef} onTimeUpdate={(event) => { setCurrentTime(event.currentTarget.currentTime); onListeningProgress?.(activeTrack.id, event.currentTarget.currentTime, event.currentTarget.duration || displayedDuration); }} onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)} onPlay={() => { setIsPlaying(true); onPlaybackStart(activeTrack.id); }} onPause={() => setIsPlaying(false)} onEnded={handleEnded} onError={handleAudioError} />
    <section className="player-art-zone" aria-label="Current album artwork and audio visualization"><div className="artwork-shell"><div className="album-art"><span className="art-label">ECHO89<br />PERSONAL<br />ARCHIVE</span><i /><b />{activeTrack.cover && <img key={activeTrack.cover} src={activeTrack.cover} alt={`Artwork for ${activeTrack.album ?? activeTrack.title}`} onLoad={(event) => { event.currentTarget.style.display = "block"; }} onError={(event) => { event.currentTarget.style.display = "none"; }} />}</div><span className="art-corner art-corner-one" /><span className="art-corner art-corner-two" /></div><div className="spectrum-wrap"><div className="spectrum-label"><span>LIVE SPECTRUM</span><span>{isPlaying ? "SIGNAL ACTIVE" : "STANDING BY"}</span></div><canvas ref={canvasRef} className="spectrum" aria-label="Audio spectrum visualization" /></div></section>
    <section className="player-controls-zone" aria-label="Playback controls"><div className="deck-topline"><span className={`source-badge ${activeTrack.source}`}>{activeTrack.source === "local" ? "LOCAL FILE" : "DEMO TRACK"}</span><span>{activeTrack.cover ? "ARTWORK READY" : activeTrack.metadataStatus === "pending" ? "FINDING ARTWORK" : "ECHO89 COVER"}</span></div><div className="track-metadata"><p>NOW PLAYING</p><h2>{activeTrack.title}</h2><span>{activeTrack.artist} <i>·</i> {activeTrack.album ?? "Personal collection"}</span></div><div className="progress-block"><input className="progress-range" type="range" min="0" max={displayedDuration || 1} value={Math.min(currentTime, displayedDuration || 1)} onChange={seek} aria-label="Seek through track" /><div><span>{formatDuration(currentTime)}</span><span>{formatDuration(displayedDuration)}</span></div></div><div className="transport"><button className={preferences.shuffle ? "transport-option active" : "transport-option"} onClick={() => updatePreferences({ shuffle: !preferences.shuffle })} aria-pressed={preferences.shuffle} aria-label="Toggle shuffle">⌘</button><button className="transport-button previous" onClick={() => advance(-1)} aria-label="Previous track">‹‹</button><button className="play-button" onClick={togglePlayback} aria-label={isPlaying ? "Pause" : "Play"}>{isPlaying ? <span className="pause-icon"><i /><i /></span> : <span className="play-icon">▶</span>}</button><button className="transport-button next" onClick={() => advance(1)} aria-label="Next track">››</button><button className={preferences.repeat !== "off" ? "transport-option active" : "transport-option"} onClick={cycleRepeat} aria-pressed={preferences.repeat !== "off"} aria-label={`Repeat: ${preferences.repeat}`}><span>↻</span>{preferences.repeat === "one" && <sup>1</sup>}</button></div><div className="deck-utility"><label className="volume-control"><span>VOL</span><input type="range" min="0" max="1" step="0.01" value={preferences.volume} onChange={(event) => updatePreferences({ volume: Number(event.target.value), muted: false })} aria-label="Volume" /></label><button className={preferences.muted ? "mute-button muted" : "mute-button"} onClick={() => updatePreferences({ muted: !preferences.muted })} aria-pressed={preferences.muted} aria-label={preferences.muted ? "Unmute" : "Mute"}>{preferences.muted ? "MUTED" : "MUTE"}</button>{onMixFromHere && <div className="mix-from-here"><button className="mix-button" onClick={() => setMixMenuOpen((current) => !current)} aria-expanded={mixMenuOpen}>Mix from here</button>{mixMenuOpen && <div className="mix-quick-menu">{([["continue", "Continue this vibe"], ["calmer", "Make it calmer"], ["energy", "Raise the energy"], ["focus", "Deep focus"], ["rediscover", "Rediscover something"], ["moment", "Build from this moment"]] as Array<[SmartMixPreset, string]>).map(([preset, label]) => <button key={preset} onClick={() => { onMixFromHere(preset); setMixMenuOpen(false); }}>{label}</button>)}</div>}</div>}<button className="memory-button" onClick={() => onAddMemory(currentTime)}>Remember this <span>＋</span></button></div>{audioError && <p className="audio-error">This audio could not play. The rest of your library is safe on this device.</p>}</section>
    <aside className="queue-zone" aria-label="Playback queue"><div className="queue-header"><div><p>UP NEXT</p><h3>Queue</h3></div><div><span>{tracks.length} tracks</span><button className="queue-clear" onClick={onClearQueue} disabled={!tracks.length}>Clear</button></div></div><div className="queue-list">{tracks.map((track, index) => <div className={track.id === activeTrack.id ? "queue-item active" : "queue-item"} key={track.id}><button className="queue-select" onClick={() => chooseTrack(track)}><span>{String(index + 1).padStart(2, "0")}</span><span className="queue-track"><strong>{track.title}</strong><small>{track.artist}</small></span>{track.id === activeTrack.id ? <i className="queue-playing">|||</i> : <i>▶</i>}</button><button className="queue-remove" onClick={() => onRemoveFromQueue(track.id)} aria-label={`Remove ${track.title} from queue`}>×</button></div>)}</div><button className="equalizer-toggle" onClick={() => setShowEqualizer((current) => !current)} aria-expanded={showEqualizer}><span>≋</span> Equalizer <b>{showEqualizer ? "−" : "+"}</b></button></aside>
    <section className={showEqualizer ? "equalizer-panel open" : "equalizer-panel"} aria-label="Equalizer controls"><div className="equalizer-title"><div><p>FREQUENCY SCULPTOR</p><h3>Equalizer</h3></div><button onClick={() => { setEqValues(equalizerBands.map(() => 0)); filtersRef.current.forEach((filter) => { filter.gain.value = 0; }); }}>Reset</button></div><div className="equalizer-bands">{equalizerBands.map((frequency, index) => <label key={frequency}><span>{frequency >= 1000 ? `${frequency / 1000}k` : frequency}</span><input type="range" min="-12" max="12" step="1" value={eqValues[index]} onChange={(event) => setEqualizer(index, Number(event.target.value))} aria-label={`${frequency} hertz equalizer`} /><output>{eqValues[index] > 0 ? "+" : ""}{eqValues[index]}</output></label>)}</div></section>
  </div>;
}
