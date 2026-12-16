import { SoundSettings, UltimateAudioMode } from '../types/game';

export type SoundChannel = 'ui' | 'sfx' | 'ultimate';

export const DEFAULT_SOUND_SETTINGS: SoundSettings = {
  masterEnabled: true,
  masterVolume: 0.85,
  uiVolume: 0.85,
  sfxVolume: 0.85,
  ultimateVolume: 0.9,
  ultimateAudioMode: 'ALWAYS',
};

function clampVolume(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.min(1, Math.round(val * 100) / 100));
}

function normalizeUltimateAudioMode(val: unknown): UltimateAudioMode {
  return val === 'STAGE_START' ? 'STAGE_START' : 'ALWAYS';
}

export function normalizeSoundSettings(
  raw?: Partial<SoundSettings> | null,
  legacyEnabled = true
): SoundSettings {
  return {
    masterEnabled:
      typeof raw?.masterEnabled === 'boolean' ? raw.masterEnabled : Boolean(legacyEnabled),
    masterVolume: clampVolume(raw?.masterVolume, DEFAULT_SOUND_SETTINGS.masterVolume),
    uiVolume: clampVolume(raw?.uiVolume, DEFAULT_SOUND_SETTINGS.uiVolume),
    sfxVolume: clampVolume(raw?.sfxVolume, DEFAULT_SOUND_SETTINGS.sfxVolume),
    ultimateVolume: clampVolume(raw?.ultimateVolume, DEFAULT_SOUND_SETTINGS.ultimateVolume),
    ultimateAudioMode: normalizeUltimateAudioMode(raw?.ultimateAudioMode),
  };
}

function getZeztzAudioUrl(file: string): string {
  const rawBase = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${base}assets/zeztz/${file}`;
}

export function getExAidFinisherAudioUrl(): string {
  const rawBase = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${base}assets/aistudio/Ex-aid_finisher_sound_effect_4febbb28.mp3`;
}

export function getBuildFinisherAudioUrl(): string {
  const rawBase = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${base}assets/aistudio/build_vortex_finish.mp3`;
}

export function getOooFinisherAudioUrl(): string {
  const rawBase = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${base}assets/aistudio/ooo_tatoba_kick.mp3`;
}

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export interface CutsceneTrackController {
  getCurrentTimeSec: () => number;
  isAudioPlaying: () => boolean;
  setMuted: (muted: boolean) => void;
  fadeOut: (durationMs?: number, resetTime?: boolean) => void;
  stop: () => void;
}

interface HtmlAudioPoolSlot {
  el: HTMLAudioElement;
  unlocked: boolean;
  inUseToken: number | null;
  cleanupListeners: (() => void) | null;
}

interface ManagedWebClip {
  kind: 'webaudio';
  key: string;
  source: AudioBufferSourceNode;
  gainNode: GainNode;
  ctx: AudioContext;
  startCtxTime: number;
  startOffsetSec: number;
  durationSec: number;
  playbackRate: number;
  channel: SoundChannel;
  baseGain: number;
  muted: boolean;
  fading: boolean;
  stopped: boolean;
  fadeTimer?: number;
}

interface ManagedHtmlClip {
  kind: 'html';
  key: string;
  audio: HTMLAudioElement;
  channel: SoundChannel;
  baseGain: number;
  external: boolean;
  muted: boolean;
  fading: boolean;
  stopped: boolean;
  onRelease?: () => void;
}

type ActiveClipEntry = ManagedWebClip | ManagedHtmlClip;

class SoundFxEngine {
  private ctx: AudioContext | null = null;
  private ctxUnlocked = false;
  private corePreloaded = false;
  private settings: SoundSettings = { ...DEFAULT_SOUND_SETTINGS };
  private activeClips = new Map<string, ActiveClipEntry>();
  private fadeTimers = new Map<HTMLAudioElement, number>();
  private throttles = new Map<string, number>();
  private listeners = new Set<(settings: SoundSettings) => void>();
  private audioBuffers = new Map<string, AudioBuffer>();
  private bufferLoads = new Map<string, Promise<AudioBuffer | null>>();
  private htmlPool: HtmlAudioPoolSlot[] = [];
  private nextClipToken = 1;

  constructor() {
    this.installGestureUnlock();
  }

  private ensurePlaybackAudioSession(): void {
    if (typeof navigator === 'undefined') return;
    try {
      const nav = navigator as unknown as { audioSession?: { type: string } };
      if (nav.audioSession && nav.audioSession.type !== 'playback') {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Ignore unsupported audioSession APIs
    }
  }

  private ensureHtmlPool(): HtmlAudioPoolSlot[] {
    if (this.htmlPool.length > 0 || typeof Audio === 'undefined') {
      return this.htmlPool;
    }
    for (let i = 0; i < 3; i++) {
      try {
        const el = new Audio();
        el.preload = 'auto';
        (el as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
        this.htmlPool.push({
          el,
          unlocked: false,
          inUseToken: null,
          cleanupListeners: null,
        });
      } catch {
        break;
      }
    }
    return this.htmlPool;
  }

  private getOrCreateContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();
        } catch {
          return null;
        }
      }
    }
    return this.ctx;
  }

  private playSilentWebBuffer(ctx: AudioContext): void {
    try {
      const silent = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore silent buffer errors
    }
  }

  public unlockAudio(strictGesture = false): void {
    this.ensurePlaybackAudioSession();

    const ctx = this.getOrCreateContext();
    if (ctx) {
      if (ctx.state !== 'running') {
        ctx
          .resume()
          .then(() => {
            if (ctx.state === 'running' && !this.ctxUnlocked) {
              this.playSilentWebBuffer(ctx);
              this.ctxUnlocked = true;
            }
          })
          .catch(() => {});
      } else if (!this.ctxUnlocked) {
        this.playSilentWebBuffer(ctx);
        this.ctxUnlocked = true;
      }
    }

    if (strictGesture) {
      const pool = this.ensureHtmlPool();
      pool.forEach((slot) => {
        if (slot.unlocked || slot.inUseToken !== null) return;
        try {
          slot.el.muted = false;
          slot.el.volume = 0.01;
          slot.el.src = SILENT_WAV_DATA_URI;
          const p = slot.el.play();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (slot.inUseToken === null) {
                try {
                  slot.el.pause();
                  slot.el.currentTime = 0;
                } catch {
                  // Ignore
                }
              }
              slot.unlocked = true;
            }).catch(() => {});
          } else {
            slot.unlocked = true;
          }
        } catch {
          // Will retry on next strict gesture
        }
      });
    }

    if (!this.corePreloaded) {
      this.corePreloaded = true;
      this.preloadCoreFinishers();
    }
  }

  private installGestureUnlock(): void {
    if (typeof window === 'undefined') return;
    const onStrictGesture = () => {
      this.unlockAudio(true);
    };
    const onSoftGesture = () => {
      this.unlockAudio(false);
    };
    const strictEvents: (keyof WindowEventMap)[] = [
      'click',
      'touchend',
      'keydown',
      'pointerup',
      'mousedown',
    ];
    strictEvents.forEach((ev) => {
      window.addEventListener(ev, onStrictGesture, { capture: true, passive: true });
    });
    window.addEventListener('touchstart', onSoftGesture, { capture: true, passive: true });
  }

  public preloadCoreFinishers(): void {
    const urls = [
      getBuildFinisherAudioUrl(),
      getExAidFinisherAudioUrl(),
      getOooFinisherAudioUrl(),
      getZeztzAudioUrl('zeztz_banish.mp3'),
      getZeztzAudioUrl('zeztz_over_banish.mp3'),
    ];
    urls.forEach((url) => {
      void this.preloadAudioBuffer(url);
    });
  }

  public preloadAudioBuffer(url: string): Promise<AudioBuffer | null> {
    const cached = this.audioBuffers.get(url);
    if (cached) return Promise.resolve(cached);

    const inflight = this.bufferLoads.get(url);
    if (inflight) return inflight;

    const ctx = this.getOrCreateContext();
    if (!ctx || typeof fetch === 'undefined') {
      return Promise.resolve(null);
    }

    const promise = fetch(url, { cache: 'force-cache' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then(
        (arr) =>
          new Promise<AudioBuffer>((resolve, reject) => {
            try {
              const maybePromise = ctx.decodeAudioData(
                arr,
                (decoded) => resolve(decoded),
                (err) => reject(err)
              );
              if (maybePromise && typeof (maybePromise as Promise<AudioBuffer>).then === 'function') {
                (maybePromise as Promise<AudioBuffer>).then(resolve, reject);
              }
            } catch (err) {
              reject(err);
            }
          })
      )
      .then((decoded) => {
        this.audioBuffers.set(url, decoded);
        this.bufferLoads.delete(url);
        return decoded;
      })
      .catch(() => {
        this.bufferLoads.delete(url);
        return null;
      });

    this.bufferLoads.set(url, promise);
    return promise;
  }

  public get enabled(): boolean {
    return this.settings.masterEnabled && this.settings.masterVolume > 0;
  }

  public set enabled(value: boolean) {
    if (this.settings.masterEnabled === value) return;
    this.applySettings({ ...this.settings, masterEnabled: value });
  }

  public getSettings(): SoundSettings {
    return { ...this.settings };
  }

  public shouldPlayUltimateAudio(alreadyPlayedInStage: boolean): boolean {
    if (this.getEffectiveVolume('ultimate') <= 0.001) return false;
    if (this.settings.ultimateAudioMode === 'STAGE_START' && alreadyPlayedInStage) {
      return false;
    }
    return true;
  }

  public applySettings(next: SoundSettings): void {
    const normalized = normalizeSoundSettings(next, next.masterEnabled);
    this.settings = normalized;

    this.activeClips.forEach((entry) => {
      if (entry.fading || entry.stopped) return;
      const vol = this.getEffectiveVolume(entry.channel) * entry.baseGain;
      const clamped = Math.max(0, Math.min(1, vol));
      if (entry.kind === 'webaudio') {
        try {
          entry.gainNode.gain.setTargetAtTime(
            entry.muted ? 0 : clamped,
            entry.ctx.currentTime,
            0.015
          );
        } catch {
          entry.gainNode.gain.value = entry.muted ? 0 : clamped;
        }
      } else {
        if (this.fadeTimers.has(entry.audio)) return;
        entry.audio.volume = clamped;
        if (!entry.external) {
          entry.audio.muted = entry.muted || clamped <= 0.001;
        }
      }
    });

    this.listeners.forEach((fn) => {
      try {
        fn(normalized);
      } catch {
        // Ignore listener errors
      }
    });
  }

  public subscribeSettings(listener: (settings: SoundSettings) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getEffectiveVolume(channel: SoundChannel): number {
    if (!this.settings.masterEnabled || this.settings.masterVolume <= 0) return 0;
    const channelVal =
      channel === 'ui'
        ? this.settings.uiVolume
        : channel === 'ultimate'
          ? this.settings.ultimateVolume
          : this.settings.sfxVolume;
    return Math.max(0, Math.min(1, this.settings.masterVolume * channelVal));
  }

  private ensureContext(channel: SoundChannel): AudioContext | null {
    if (this.getEffectiveVolume(channel) <= 0.001) return null;
    this.ensurePlaybackAudioSession();
    const ctx = this.getOrCreateContext();
    if (!ctx) return null;
    if (ctx.state !== 'running') {
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running' && !this.ctxUnlocked) {
            this.playSilentWebBuffer(ctx);
            this.ctxUnlocked = true;
          }
        })
        .catch(() => {});
    }
    return ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'square',
    baseVolume = 0.05,
    delay = 0,
    channel: SoundChannel = 'sfx'
  ) {
    const effective = this.getEffectiveVolume(channel);
    if (effective <= 0.001) return;
    const ctx = this.ensureContext(channel);
    if (!ctx) return;

    const scaledVol = Math.max(0.0005, Math.min(0.28, baseVolume * effective * 1.45));
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(scaledVol, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  private canFireThrottled(key: string, throttleMs: number): boolean {
    if (throttleMs <= 0) return true;
    const now = Date.now();
    const last = this.throttles.get(key) || 0;
    if (now - last < throttleMs) return false;
    this.throttles.set(key, now);
    return true;
  }

  // ---- UI / MENU / GACHA ----
  tap() {
    this.unlockAudio(true);
    this.tone(540, 0.05, 'square', 0.032, 0, 'ui');
  }

  summon(isHighRarity: boolean) {
    this.unlockAudio(true);
    if (isHighRarity) {
      this.tone(523, 0.1, 'triangle', 0.06, 0, 'ui');
      this.tone(659, 0.1, 'triangle', 0.06, 0.09, 'ui');
      this.tone(784, 0.12, 'triangle', 0.06, 0.18, 'ui');
      this.tone(1046, 0.3, 'square', 0.065, 0.28, 'ui');
    } else {
      this.tone(440, 0.1, 'triangle', 0.05, 0, 'ui');
      this.tone(587, 0.16, 'triangle', 0.05, 0.08, 'ui');
    }
  }

  sparkle() {
    this.tone(784, 0.08, 'triangle', 0.05, 0, 'ui');
    this.tone(1046, 0.12, 'square', 0.05, 0.06, 'ui');
  }

  error() {
    this.tone(180, 0.15, 'sawtooth', 0.06, 0, 'ui');
    this.tone(140, 0.2, 'sawtooth', 0.06, 0.1, 'ui');
  }

  upgrade() {
    this.tone(523, 0.08, 'triangle', 0.05, 0, 'ui');
    this.tone(659, 0.08, 'triangle', 0.05, 0.06, 'ui');
    this.tone(784, 0.12, 'square', 0.06, 0.12, 'ui');
  }

  transitionCue() {
    this.unlockAudio(true);
    this.tone(392, 0.07, 'triangle', 0.036, 0, 'ui');
    this.tone(523, 0.07, 'triangle', 0.038, 0.07, 'ui');
    this.tone(659, 0.09, 'triangle', 0.04, 0.14, 'ui');
    this.tone(784, 0.14, 'square', 0.035, 0.21, 'ui');
  }

  // ---- BATTLE COMBAT SFX ----
  attack() {
    this.tone(240, 0.06, 'sawtooth', 0.05, 0, 'sfx');
    this.tone(160, 0.08, 'square', 0.04, 0.04, 'sfx');
  }

  attackThrottled(throttleMs = 240) {
    if (!this.canFireThrottled('sfx-attack', throttleMs)) return;
    this.attack();
  }

  skill() {
    this.tone(360, 0.08, 'triangle', 0.06, 0, 'sfx');
    this.tone(520, 0.1, 'square', 0.05, 0.06, 'sfx');
    this.tone(720, 0.14, 'triangle', 0.05, 0.12, 'sfx');
  }

  hit() {
    this.tone(120, 0.09, 'sawtooth', 0.06, 0, 'sfx');
  }

  buff(channel: SoundChannel = 'ui') {
    this.tone(440, 0.09, 'sine', 0.05, 0, channel);
    this.tone(587, 0.14, 'triangle', 0.05, 0.07, channel);
  }

  victory() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, idx) => this.tone(n, 0.16, 'square', 0.055, idx * 0.11, 'sfx'));
  }

  defeat() {
    const notes = [330, 293, 247, 196];
    notes.forEach((n, idx) => this.tone(n, 0.18, 'sawtooth', 0.055, idx * 0.13, 'sfx'));
  }

  // ---- ULTIMATE & CUTSCENE AUDIO ----
  ultimate() {
    this.tone(220, 0.1, 'sawtooth', 0.065, 0, 'ultimate');
    this.tone(440, 0.12, 'square', 0.065, 0.08, 'ultimate');
    this.tone(660, 0.14, 'square', 0.065, 0.16, 'ultimate');
    this.tone(880, 0.26, 'triangle', 0.075, 0.24, 'ultimate');
  }

  ultimateThrottled(throttleMs = 420) {
    if (!this.canFireThrottled('ult-synth', throttleMs)) return;
    this.ultimate();
  }

  cutsceneCue(kind: 'sparkle' | 'hit' | 'victory') {
    if (kind === 'sparkle') {
      this.tone(784, 0.08, 'triangle', 0.055, 0, 'ultimate');
      this.tone(1046, 0.12, 'square', 0.055, 0.06, 'ultimate');
    } else if (kind === 'hit') {
      this.tone(120, 0.1, 'sawtooth', 0.07, 0, 'ultimate');
    } else {
      const notes = [523, 659, 784, 1046];
      notes.forEach((n, idx) => this.tone(n, 0.16, 'square', 0.055, idx * 0.11, 'ultimate'));
    }
  }

  playOooScanStep(medalIndex: 1 | 2 | 3) {
    const freqs = medalIndex === 1 ? [523, 659] : medalIndex === 2 ? [659, 784] : [784, 1046];
    this.tone(freqs[0], 0.08, 'triangle', 0.065, 0, 'ultimate');
    this.tone(freqs[1], 0.12, 'square', 0.055, 0.055, 'ultimate');
  }

  playOooScanningCharge() {
    const notes = [523, 659, 784, 1046, 1318];
    notes.forEach((n, idx) => {
      this.tone(n, idx === notes.length - 1 ? 0.28 : 0.11, idx % 2 === 0 ? 'square' : 'triangle', 0.065, idx * 0.075, 'ultimate');
    });
  }

  playOooTatobaKickImpact() {
    this.tone(135, 0.14, 'sawtooth', 0.085, 0, 'ultimate');
    this.tone(880, 0.09, 'square', 0.06, 0.02, 'ultimate');
    this.tone(587, 0.14, 'triangle', 0.065, 0.08, 'ultimate');
  }

  explosion() {
    const effective = this.getEffectiveVolume('ultimate');
    if (effective <= 0.001) return;
    const ctx = this.ensureContext('ultimate');
    if (!ctx) return;

    this.tone(110, 0.24, 'sawtooth', 0.11, 0, 'ultimate');
    this.tone(58, 0.42, 'triangle', 0.12, 0.04, 'ultimate');

    const duration = 0.55;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / sampleCount, 1.35);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + duration);

    const gain = ctx.createGain();
    const peak = Math.max(0.01, Math.min(0.32, 0.24 * effective));
    gain.gain.setValueAtTime(peak, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
    noise.stop(ctx.currentTime + duration);
  }

  private acquireHtmlAudio(
    url: string,
    playbackRate: number
  ): {
    audio: HTMLAudioElement;
    release: () => void;
  } | null {
    if (typeof Audio === 'undefined') return null;

    const pool = this.ensureHtmlPool();
    const slot =
      pool.find((s) => s.inUseToken === null && s.unlocked) ||
      pool.find((s) => s.inUseToken === null) ||
      null;

    const token = ++this.nextClipToken;
    let audio: HTMLAudioElement;
    if (slot) {
      slot.inUseToken = token;
      slot.cleanupListeners?.();
      slot.cleanupListeners = null;
      audio = slot.el;
      this.cancelFadeTimer(audio);
      try {
        audio.pause();
      } catch {
        // Ignore
      }
      audio.src = url;
    } else {
      audio = new Audio(url);
      (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
    }

    audio.preload = 'auto';
    try {
      audio.currentTime = 0;
    } catch {
      // Ignore before metadata
    }

    const applyRate = () => {
      try {
        if (Math.abs(audio.playbackRate - playbackRate) > 0.01) {
          audio.playbackRate = playbackRate;
        }
      } catch {
        // Ignore unsupported rate errors
      }
    };
    applyRate();

    audio.addEventListener('loadedmetadata', applyRate);
    audio.addEventListener('playing', applyRate);

    let released = false;
    const detachListeners = () => {
      audio.removeEventListener('loadedmetadata', applyRate);
      audio.removeEventListener('playing', applyRate);
    };
    if (slot) {
      slot.cleanupListeners = detachListeners;
    }

    const release = () => {
      if (released) return;
      released = true;
      detachListeners();
      if (slot && slot.inUseToken === token) {
        slot.cleanupListeners = null;
        slot.inUseToken = null;
      }
    };

    return { audio, release };
  }

  private startWebBufferClip(
    key: string,
    buffer: AudioBuffer,
    options: {
      channel: SoundChannel;
      baseGain: number;
      playbackRate: number;
      muted: boolean;
      offsetSec?: number;
    }
  ): ManagedWebClip | null {
    const ctx = this.getOrCreateContext();
    if (!ctx || ctx.state !== 'running') return null;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = options.playbackRate;

    const gainNode = ctx.createGain();
    const targetGain = options.muted
      ? 0
      : Math.max(0, Math.min(1, this.getEffectiveVolume(options.channel) * options.baseGain));
    gainNode.gain.setValueAtTime(targetGain, ctx.currentTime);

    source.connect(gainNode);
    gainNode.connect(ctx.destination);

    const offsetSec = Math.max(0, Math.min(buffer.duration - 0.05, options.offsetSec || 0));
    const entry: ManagedWebClip = {
      kind: 'webaudio',
      key,
      source,
      gainNode,
      ctx,
      startCtxTime: ctx.currentTime,
      startOffsetSec: offsetSec,
      durationSec: buffer.duration,
      playbackRate: options.playbackRate,
      channel: options.channel,
      baseGain: options.baseGain,
      muted: options.muted,
      fading: false,
      stopped: false,
    };

    source.onended = () => {
      entry.stopped = true;
      const cur = this.activeClips.get(key);
      if (cur === entry) {
        this.activeClips.delete(key);
      }
      try {
        source.disconnect();
        gainNode.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };

    this.activeClips.set(key, entry);
    try {
      source.start(0, offsetSec);
      entry.startCtxTime = ctx.currentTime;
    } catch {
      entry.stopped = true;
      this.activeClips.delete(key);
      return null;
    }
    return entry;
  }

  private stopWebClipImmediate(entry: ManagedWebClip): void {
    if (entry.fadeTimer !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(entry.fadeTimer);
      entry.fadeTimer = undefined;
    }
    entry.stopped = true;
    try {
      entry.source.stop();
    } catch {
      // Ignore already stopped
    }
    try {
      entry.source.disconnect();
      entry.gainNode.disconnect();
    } catch {
      // Ignore disconnect
    }
  }

  private fadeOutWebClip(entry: ManagedWebClip, durationMs = 520): void {
    if (entry.stopped) return;
    if (entry.fadeTimer !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(entry.fadeTimer);
      entry.fadeTimer = undefined;
    }
    entry.fading = true;
    if (durationMs <= 16) {
      this.stopWebClipImmediate(entry);
      return;
    }

    const ctx = entry.ctx;
    const now = ctx.currentTime;
    const end = now + durationMs / 1000;
    try {
      const curVal = Math.max(0.0001, entry.gainNode.gain.value);
      entry.gainNode.gain.cancelScheduledValues(now);
      entry.gainNode.gain.setValueAtTime(curVal, now);
      entry.gainNode.gain.exponentialRampToValueAtTime(0.0001, end);
    } catch {
      entry.gainNode.gain.value = 0;
    }

    if (typeof window !== 'undefined') {
      entry.fadeTimer = window.setTimeout(() => {
        this.stopWebClipImmediate(entry);
      }, durationMs + 30);
    } else {
      this.stopWebClipImmediate(entry);
    }
  }

  /**
   * Unified cutscene track player:
   * 1) Prefers pre-unlocked HTMLAudioElement (plays through media playback channel on iPadOS/iOS Safari even in Silent Mode).
   * 2) Falls back to decoded WebAudio AudioBuffer + GainNode when AudioContext is running, then synth cue if blocked.
   */
  playCutsceneTrack(
    key: string,
    url: string,
    options?: {
      channel?: SoundChannel;
      baseGain?: number;
      playbackRate?: number;
      muted?: boolean;
      onFallbackSynth?: () => void;
    }
  ): CutsceneTrackController {
    const channel = options?.channel ?? 'ultimate';
    const baseGain = options?.baseGain ?? 0.95;
    const playbackRate = options?.playbackRate ?? 1;
    let muted = Boolean(options?.muted);
    let disposed = false;
    let webEntry: ManagedWebClip | null = null;
    let htmlAudio: HTMLAudioElement | null = null;
    let htmlRelease: (() => void) | null = null;
    let htmlPlaying = false;
    const startedWallMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    this.stopManagedClip(key);
    this.unlockAudio(false);
    void this.preloadAudioBuffer(url);

    const eff = this.getEffectiveVolume(channel);
    const acquired = this.acquireHtmlAudio(url, playbackRate);

    if (acquired) {
      const { audio, release } = acquired;
      htmlAudio = audio;
      htmlRelease = release;
      audio.volume = Math.max(0, Math.min(1, eff * baseGain));
      audio.muted = muted || eff <= 0.001;

      const htmlEntry: ManagedHtmlClip = {
        kind: 'html',
        key,
        audio,
        channel,
        baseGain,
        external: false,
        muted,
        fading: false,
        stopped: false,
        onRelease: release,
      };
      this.activeClips.set(key, htmlEntry);

      const onEndedOrError = () => {
        if (this.activeClips.get(key) === htmlEntry) {
          this.activeClips.delete(key);
        }
        release();
      };
      audio.addEventListener('ended', onEndedOrError, { once: true });

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (disposed) {
              try {
                audio.pause();
                audio.currentTime = 0;
              } catch {
                // Ignore
              }
              release();
              return;
            }
            htmlPlaying = true;
            try {
              if (Math.abs(audio.playbackRate - playbackRate) > 0.01) {
                audio.playbackRate = playbackRate;
              }
            } catch {
              // Ignore
            }
          })
          .catch(() => {
            htmlPlaying = false;
            if (this.activeClips.get(key) === htmlEntry) {
              this.activeClips.delete(key);
            }
            try {
              audio.pause();
            } catch {
              // Ignore
            }
            if (htmlAudio === audio) {
              htmlAudio = null;
            }
            release();
            htmlRelease = null;

            if (disposed) return;

            // HTMLAudio was blocked (e.g. Auto-Battle before gesture): recover via running WebAudio buffer
            const tryStartWebFallback = async () => {
              const decoded = await this.preloadAudioBuffer(url);
              if (disposed || webEntry || htmlPlaying) return;
              const ctx = this.getOrCreateContext();
              if (ctx && ctx.state !== 'running') {
                await ctx.resume().catch(() => {});
              }
              if (disposed || webEntry || htmlPlaying) return;

              const elapsedSec =
                ((typeof performance !== 'undefined' ? performance.now() : Date.now()) -
                  startedWallMs) /
                1000 *
                playbackRate;

              if (decoded && ctx && ctx.state === 'running' && elapsedSec < decoded.duration - 0.5) {
                webEntry = this.startWebBufferClip(key, decoded, {
                  channel,
                  baseGain,
                  playbackRate,
                  muted,
                  offsetSec: elapsedSec,
                });
              }
              if (!webEntry && !muted && this.getEffectiveVolume(channel) > 0.001) {
                options?.onFallbackSynth?.();
              }
            };
            void tryStartWebFallback();
          });
      } else {
        htmlPlaying = true;
      }
    } else {
      const cachedBuffer = this.audioBuffers.get(url);
      if (cachedBuffer) {
        webEntry = this.startWebBufferClip(key, cachedBuffer, {
          channel,
          baseGain,
          playbackRate,
          muted,
        });
      }
      if (!webEntry && !muted && eff > 0.001) {
        options?.onFallbackSynth?.();
      }
    }

    return {
      getCurrentTimeSec: () => {
        if (webEntry && !webEntry.stopped) {
          const elapsed =
            webEntry.startOffsetSec +
            Math.max(0, webEntry.ctx.currentTime - webEntry.startCtxTime) * webEntry.playbackRate;
          return Math.min(webEntry.durationSec, elapsed);
        }
        if (htmlAudio && !htmlAudio.paused && !htmlAudio.ended && htmlAudio.currentTime > 0.02) {
          return htmlAudio.currentTime;
        }
        return 0;
      },
      isAudioPlaying: () => {
        if (webEntry && !webEntry.stopped) {
          return webEntry.ctx.state === 'running';
        }
        return Boolean(htmlAudio && htmlPlaying && !htmlAudio.paused && !htmlAudio.ended);
      },
      setMuted: (nextMuted: boolean) => {
        muted = nextMuted;
        const nextEff = this.getEffectiveVolume(channel);
        const vol = Math.max(0, Math.min(1, nextEff * baseGain));
        if (webEntry && !webEntry.stopped) {
          webEntry.muted = nextMuted;
          if (!nextMuted && webEntry.ctx.state !== 'running') {
            webEntry.ctx.resume().catch(() => {});
          }
          try {
            webEntry.gainNode.gain.setTargetAtTime(
              nextMuted ? 0 : vol,
              webEntry.ctx.currentTime,
              0.015
            );
          } catch {
            webEntry.gainNode.gain.value = nextMuted ? 0 : vol;
          }
        } else if (htmlAudio) {
          const cur = this.activeClips.get(key);
          if (cur && cur.kind === 'html') cur.muted = nextMuted;
          htmlAudio.volume = vol;
          htmlAudio.muted = nextMuted || vol <= 0.001;
          if (!nextMuted && htmlAudio.paused && !disposed) {
            htmlAudio
              .play()
              .then(() => {
                htmlPlaying = true;
              })
              .catch(() => {});
          }
        }
      },
      fadeOut: (durationMs = 320, resetTime = true) => {
        if (disposed) return;
        disposed = true;
        if (webEntry) {
          const cur = this.activeClips.get(key);
          if (cur === webEntry) this.activeClips.delete(key);
          this.fadeOutWebClip(webEntry, durationMs);
          webEntry = null;
        }
        if (htmlAudio) {
          const audio = htmlAudio;
          const rel = htmlRelease;
          htmlAudio = null;
          htmlRelease = null;
          const cur = this.activeClips.get(key);
          if (cur && cur.kind === 'html' && cur.audio === audio) {
            this.activeClips.delete(key);
          }
          this.fadeOutAudio(audio, durationMs, {
            resetTime,
            onDone: rel || undefined,
          });
        }
      },
      stop: () => {
        if (disposed) return;
        disposed = true;
        if (webEntry) {
          const cur = this.activeClips.get(key);
          if (cur === webEntry) this.activeClips.delete(key);
          this.stopWebClipImmediate(webEntry);
          webEntry = null;
        }
        if (htmlAudio) {
          const audio = htmlAudio;
          const rel = htmlRelease;
          htmlAudio = null;
          htmlRelease = null;
          const cur = this.activeClips.get(key);
          if (cur && cur.kind === 'html' && cur.audio === audio) {
            this.activeClips.delete(key);
          }
          this.cancelFadeTimer(audio);
          try {
            audio.pause();
            audio.currentTime = 0;
          } catch {
            // Ignore
          }
          rel?.();
        }
      },
    };
  }

  registerExternalAudio(
    key: string,
    audio: HTMLAudioElement,
    channel: SoundChannel = 'ultimate',
    baseGain = 1
  ): () => void {
    const clamped = Math.max(0, Math.min(1, this.getEffectiveVolume(channel) * baseGain));
    audio.volume = clamped;
    const entry: ManagedHtmlClip = {
      kind: 'html',
      key,
      audio,
      channel,
      baseGain,
      external: true,
      muted: false,
      fading: false,
      stopped: false,
    };
    this.activeClips.set(key, entry);
    return () => {
      const current = this.activeClips.get(key);
      if (current && current.kind === 'html' && current.audio === audio) {
        this.activeClips.delete(key);
      }
    };
  }

  playManagedClip(
    key: string,
    url: string,
    options?: {
      channel?: SoundChannel;
      baseGain?: number;
      playbackRate?: number;
      throttleMs?: number;
      fallbackToUltimateSynth?: boolean;
    }
  ): HTMLAudioElement | null {
    const channel = options?.channel ?? 'ultimate';
    const baseGain = options?.baseGain ?? 0.95;
    const playbackRate = options?.playbackRate ?? 1;
    const effective = this.getEffectiveVolume(channel);
    if (effective <= 0.001) return null;

    if (options?.throttleMs && !this.canFireThrottled(`clip-${key}`, options.throttleMs)) {
      return null;
    }

    this.stopManagedClip(key);
    this.unlockAudio(false);
    void this.preloadAudioBuffer(url);

    const acquired = this.acquireHtmlAudio(url, playbackRate);
    if (!acquired) {
      const cached = this.audioBuffers.get(url);
      if (cached) {
        const started = this.startWebBufferClip(key, cached, {
          channel,
          baseGain,
          playbackRate,
          muted: false,
        });
        if (started) return null;
      }
      if (options?.fallbackToUltimateSynth) this.ultimateThrottled(350);
      return null;
    }

    const { audio, release } = acquired;
    audio.volume = Math.max(0, Math.min(1, effective * baseGain));
    audio.muted = false;

    const cleanup = () => {
      const entry = this.activeClips.get(key);
      if (entry && entry.kind === 'html' && entry.audio === audio) {
        this.activeClips.delete(key);
      }
      release();
    };

    audio.addEventListener('ended', cleanup, { once: true });
    audio.addEventListener('error', cleanup, { once: true });

    const htmlEntry: ManagedHtmlClip = {
      kind: 'html',
      key,
      audio,
      channel,
      baseGain,
      external: false,
      muted: false,
      fading: false,
      stopped: false,
      onRelease: release,
    };
    this.activeClips.set(key, htmlEntry);

    const p = audio.play();
    if (p && typeof p.catch === 'function') {
      p.then(() => {
        try {
          if (Math.abs(audio.playbackRate - playbackRate) > 0.01) {
            audio.playbackRate = playbackRate;
          }
        } catch {
          // Ignore
        }
      }).catch(() => {
        cleanup();
        const cached = this.audioBuffers.get(url);
        if (cached) {
          const started = this.startWebBufferClip(key, cached, {
            channel,
            baseGain,
            playbackRate,
            muted: false,
          });
          if (started) return;
        }
        if (options?.fallbackToUltimateSynth && this.getEffectiveVolume('ultimate') > 0.001) {
          this.ultimateThrottled(350);
        }
      });
    }

    return audio;
  }

  stopManagedClip(key?: string) {
    if (key) {
      const entry = this.activeClips.get(key);
      if (!entry) return;
      if (entry.kind === 'webaudio') {
        this.activeClips.delete(key);
        this.stopWebClipImmediate(entry);
      } else if (!entry.external) {
        this.cancelFadeTimer(entry.audio);
        try {
          entry.audio.pause();
          entry.audio.currentTime = 0;
        } catch {
          // Ignore pause errors
        }
        this.activeClips.delete(key);
        entry.onRelease?.();
      }
      return;
    }
    Array.from(this.activeClips.entries()).forEach(([k, entry]) => {
      if (entry.kind === 'webaudio') {
        this.activeClips.delete(k);
        this.stopWebClipImmediate(entry);
        return;
      }
      if (entry.external) return;
      this.cancelFadeTimer(entry.audio);
      try {
        entry.audio.pause();
        entry.audio.currentTime = 0;
      } catch {
        // Ignore pause errors
      }
      this.activeClips.delete(k);
      entry.onRelease?.();
    });
  }

  private cancelFadeTimer(audio: HTMLAudioElement) {
    const existing = this.fadeTimers.get(audio);
    if (existing !== undefined && typeof window !== 'undefined') {
      window.clearInterval(existing);
      this.fadeTimers.delete(audio);
    }
  }

  fadeOutAudio(
    audio: HTMLAudioElement | null | undefined,
    durationMs = 550,
    options?: { resetTime?: boolean; onDone?: () => void }
  ) {
    if (!audio) {
      options?.onDone?.();
      return;
    }
    this.cancelFadeTimer(audio);
    const resetTime = options?.resetTime ?? true;
    const finish = () => {
      this.cancelFadeTimer(audio);
      try {
        audio.volume = 0;
        audio.pause();
        if (resetTime) audio.currentTime = 0;
      } catch {
        // Ignore pause errors
      }
      options?.onDone?.();
    };

    if (
      typeof window === 'undefined' ||
      audio.paused ||
      audio.ended ||
      durationMs <= 0 ||
      audio.volume <= 0.002
    ) {
      finish();
      return;
    }

    const startVol = audio.volume;
    const startTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const timer = window.setInterval(() => {
      const nowTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const progress = Math.min(1, (nowTs - startTs) / durationMs);
      const eased = Math.pow(1 - progress, 1.75);
      try {
        audio.volume = Math.max(0, Math.min(1, startVol * eased));
      } catch {
        // Ignore volume errors
      }
      if (progress >= 1 || audio.paused || audio.ended) {
        finish();
      }
    }, 20);
    this.fadeTimers.set(audio, timer);
  }

  fadeOutManagedClip(key?: string, durationMs = 520) {
    if (key) {
      const entry = this.activeClips.get(key);
      if (!entry) return;
      if (entry.kind === 'webaudio') {
        this.activeClips.delete(key);
        this.fadeOutWebClip(entry, durationMs);
      } else if (!entry.external) {
        this.activeClips.delete(key);
        this.fadeOutAudio(entry.audio, durationMs, {
          resetTime: true,
          onDone: entry.onRelease,
        });
      }
      return;
    }
    Array.from(this.activeClips.entries()).forEach(([k, entry]) => {
      if (entry.kind === 'webaudio') {
        this.activeClips.delete(k);
        this.fadeOutWebClip(entry, durationMs);
        return;
      }
      if (entry.external) return;
      this.activeClips.delete(k);
      this.fadeOutAudio(entry.audio, durationMs, {
        resetTime: true,
        onDone: entry.onRelease,
      });
    });
  }

  playZeztzFinisherClip(
    isOverVanish: boolean,
    speedMultiplier = 1,
    key = 'zeztz-finisher',
    throttleMs = 2600
  ): HTMLAudioElement | null {
    const file = isOverVanish ? 'zeztz_over_banish.mp3' : 'zeztz_banish.mp3';
    const rate = speedMultiplier >= 3 ? 1.55 : speedMultiplier >= 2 ? 1.32 : 1;
    return this.playManagedClip(key, getZeztzAudioUrl(file), {
      channel: 'ultimate',
      baseGain: 0.95,
      playbackRate: rate,
      throttleMs,
      fallbackToUltimateSynth: true,
    });
  }

  playExAidFinisherClip(
    speedMultiplier = 1,
    key = 'exaid-finisher',
    throttleMs = 12000
  ): HTMLAudioElement | null {
    const rate = speedMultiplier >= 3 ? 1.65 : speedMultiplier >= 2 ? 1.45 : 1;
    return this.playManagedClip(key, getExAidFinisherAudioUrl(), {
      channel: 'ultimate',
      baseGain: 0.95,
      playbackRate: rate,
      throttleMs,
      fallbackToUltimateSynth: true,
    });
  }

  playBuildFinisherClip(
    speedMultiplier = 1,
    key = 'build-finisher',
    throttleMs = 12000
  ): HTMLAudioElement | null {
    const rate = speedMultiplier >= 3 ? 1.65 : speedMultiplier >= 2 ? 1.48 : 1;
    return this.playManagedClip(key, getBuildFinisherAudioUrl(), {
      channel: 'ultimate',
      baseGain: 0.95,
      playbackRate: rate,
      throttleMs,
      fallbackToUltimateSynth: true,
    });
  }

  playOooFinisherClip(
    speedMultiplier = 1,
    key = 'ooo-finisher',
    throttleMs = 10000
  ): HTMLAudioElement | null {
    const rate = speedMultiplier >= 3 ? 1.65 : speedMultiplier >= 2 ? 1.48 : 1;
    return this.playManagedClip(key, getOooFinisherAudioUrl(), {
      channel: 'ultimate',
      baseGain: 0.95,
      playbackRate: rate,
      throttleMs,
      fallbackToUltimateSynth: true,
    });
  }
}

export const soundFx = new SoundFxEngine();
