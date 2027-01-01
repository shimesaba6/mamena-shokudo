/**
 * Web Audio API サウンドエンジン（実音声ファイル bgm.mp3 / wave.mp3 / rain.mp3 / get.mp3 / cat.mp3 ＋ 補助プロシージャルSE）
 * - bgm.mp3  : 通常営業中に音量 0.32 でループ再生
 * - wave.mp3 / rain.mp3 : 「食堂でくつろぐモード」専用環境音BGM（約1秒のフェードイン／フェードアウト＆クロスフェード対応）
 * - get.mp3  : お茶出し・注文受付・厨房伝達・配膳・盛り付け完了・食器収納時に音量 0.30 で多重再生
 * - cat.mp3  : にゃーエモート時に再生
 */
import type { HangoutAmbientTrack } from '../data/islandWeather';

/**
 * くつろぐモード専用環境音（wave.mp3 / rain.mp3）の音量補正定数（初期値 1.0）。
 * 録音音源の音圧が通常BGMと異なると感じた場合、この値を調整してください（例：0.8 や 1.2）。
 */
export const AMBIENT_VOLUME_SCALE = 1.0;

const BGM_VOLUME = 0.32;
const GET_SE_VOLUME = 0.3;
const CAT_SE_VOLUME = 0.34;
const PROC_SE_SCALE = 0.52;
const AMBIENT_FADE_SEC = 1.0;

export type SoundEffectKey =
  | 'get'
  | 'footstep'
  | 'doorbell'
  | 'catMeow'
  | 'dishReadyBell'
  | 'teaPour'
  | 'orderPop'
  | 'chefAck'
  | 'trayPlace'
  | 'fridgeOpen'
  | 'dressing'
  | 'soupLadle'
  | 'sizzle'
  | 'serve'
  | 'catWake'
  | 'catSleep'
  | 'catPlay'
  | 'wash'
  | 'cupboardStore'
  | 'registerBell'
  | 'errorSoft'
  | 'resultFanfare'
  | 'osusowakeChime'
  | 'islandChime'
  | 'emoteMeow'
  | 'emotePurr'
  | 'emoteBow'
  | 'puddingMix'
  | 'puddingCaramel'
  | 'puddingOvenDing';

interface AmbientPlaybackHandle {
  track: HangoutAmbientTrack;
  kind: 'webaudio' | 'html';
  source?: AudioBufferSourceNode;
  gain?: GainNode;
  audioEl?: HTMLAudioElement;
  fadeRafId?: number;
  stopTimerId?: number;
  stopped: boolean;
}

export interface AmbientDebugState {
  wanted: boolean;
  track: HangoutAmbientTrack;
  activeTrack: HangoutAmbientTrack | null;
  activeKind: 'webaudio' | 'html' | null;
  enabled: boolean;
  bgmWanted: boolean;
  bgmActive: boolean;
  volumeScale: number;
  targetVolume: number;
  ctxState: AudioContextState | 'none';
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  private bgmUrl: string;
  private getSeUrl: string;
  private catSeUrl: string;
  private ambientUrls: Record<HangoutAmbientTrack, string>;

  private bgmRawPromise: Promise<ArrayBuffer | null> | null = null;
  private getRawPromise: Promise<ArrayBuffer | null> | null = null;
  private catRawPromise: Promise<ArrayBuffer | null> | null = null;
  private ambientRawPromises: Record<HangoutAmbientTrack, Promise<ArrayBuffer | null> | null> = {
    wave: null,
    rain: null,
  };

  private bgmBuffer: AudioBuffer | null = null;
  private getBuffer: AudioBuffer | null = null;
  private catBuffer: AudioBuffer | null = null;
  private ambientBuffers: Record<HangoutAmbientTrack, AudioBuffer | null> = {
    wave: null,
    rain: null,
  };

  private decodingBgm = false;
  private decodingGet = false;
  private decodingCat = false;
  private decodingAmbient: Record<HangoutAmbientTrack, boolean> = {
    wave: false,
    rain: false,
  };
  private catLoadFailed = false;
  private ambientLoadFailed: Record<HangoutAmbientTrack, boolean> = {
    wave: false,
    rain: false,
  };

  private bgmSource: AudioBufferSourceNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmHtmlFallback: HTMLAudioElement | null = null;
  private bgmWanted = false;
  private pendingBgmFadeSec = 0;

  // Hangout-mode dedicated ambient BGM (wave.mp3 / rain.mp3) with 1s fade-in/out & crossfade
  private hangoutAmbientWanted = false;
  private hangoutAmbientTrack: HangoutAmbientTrack = 'wave';
  private pendingAmbientFadeSec = AMBIENT_FADE_SEC;
  private activeAmbient: AmbientPlaybackHandle | null = null;

  // Soft Web Audio rain ambient noise loop (active ONLY during rainy normal shift mode)
  private rainWanted = false;
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;

  private audioOverrides = new Map<SoundEffectKey, string>();

  constructor() {
    const base = import.meta.env.BASE_URL || './';
    this.bgmUrl = `${base}assets/audio/bgm.mp3?v=2`;
    this.getSeUrl = `${base}assets/audio/get.mp3`;
    this.catSeUrl = `${base}assets/audio/cat.mp3`;
    this.ambientUrls = {
      wave: `${base}assets/audio/wave.mp3`,
      rain: `${base}assets/audio/rain.mp3`,
    };
    // Start fetching audio bytes early (doesn't require user gesture; failures are silently ignored)
    this.preloadRawAssets();
  }

  private getTargetAmbientVolume(): number {
    return Math.max(0, Math.min(1, BGM_VOLUME * AMBIENT_VOLUME_SCALE));
  }

  private preloadRawAssets(): void {
    if (!this.bgmRawPromise) {
      this.bgmRawPromise = fetch(this.bgmUrl)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null);
    }
    if (!this.getRawPromise) {
      this.getRawPromise = fetch(this.getSeUrl)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null);
    }
    if (!this.catRawPromise) {
      this.catRawPromise = fetch(this.catSeUrl)
        .then((r) => {
          if (!r.ok) {
            this.catLoadFailed = true;
            return null;
          }
          return r.arrayBuffer();
        })
        .catch(() => {
          this.catLoadFailed = true;
          return null;
        });
    }
    for (const track of ['wave', 'rain'] as HangoutAmbientTrack[]) {
      if (!this.ambientRawPromises[track]) {
        this.ambientRawPromises[track] = fetch(this.ambientUrls[track])
          .then((r) => {
            if (!r.ok) {
              this.ambientLoadFailed[track] = true;
              return null;
            }
            return r.arrayBuffer();
          })
          .catch(() => {
            this.ambientLoadFailed[track] = true;
            return null;
          });
      }
    }
  }

  public registerAudioFile(key: SoundEffectKey, url: string): void {
    this.audioOverrides.set(key, url);
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(flag: boolean): void {
    this.enabled = flag;
    if (!flag) {
      this.stopBgmNodes(0.15);
      this.stopRainNodes();
      if (this.activeAmbient) {
        const handle = this.activeAmbient;
        this.activeAmbient = null;
        this.fadeOutAmbientHandle(handle, 0.15);
      }
    } else {
      if (this.hangoutAmbientWanted) {
        this.startHangoutAmbient(this.hangoutAmbientTrack, 0.7);
      } else {
        if (this.bgmWanted) {
          this.startBgm(0.5);
        }
        if (this.rainWanted) {
          this.startRainNodes();
        }
      }
    }
  }

  public toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  /**
   * タイトル画面・営業開始／くつろぐモード開始ボタン等のタップ時に同期呼び出しし、
   * iOS Safari / Android Chrome のオーディオ自動再生制限を確実に解除する。
   */
  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();
        } catch {
          this.ctx = null;
        }
      }
    }
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      // 1-sample silent buffer unlocks iOS WebAudio hardware immediately inside user gesture
      try {
        const silent = this.ctx.createBuffer(1, 1, 22050);
        const src = this.ctx.createBufferSource();
        src.buffer = silent;
        src.connect(this.ctx.destination);
        src.start(0);
      } catch {
        // Ignore if already unlocked
      }
      this.ensureDecodedBuffers();
    }

    // If audio was requested before gesture unlocked (e.g. multiplayer Guest entering hangout), start now!
    if (this.enabled && this.hangoutAmbientWanted && !this.activeAmbient) {
      this.tryStartAmbientNow(this.hangoutAmbientTrack, this.pendingAmbientFadeSec);
    }
  }

  private ensureDecodedBuffers(): void {
    if (!this.ctx) return;

    if (!this.getBuffer && !this.decodingGet && this.getRawPromise) {
      this.decodingGet = true;
      this.getRawPromise
        .then((raw) => {
          if (!raw || !this.ctx) return null;
          return this.ctx.decodeAudioData(raw.slice(0));
        })
        .then((buf) => {
          if (buf) this.getBuffer = buf;
        })
        .catch(() => {})
        .finally(() => {
          this.decodingGet = false;
        });
    }

    if (!this.catBuffer && !this.decodingCat && !this.catLoadFailed && this.catRawPromise) {
      this.decodingCat = true;
      this.catRawPromise
        .then((raw) => {
          if (!raw || !this.ctx) return null;
          return this.ctx.decodeAudioData(raw.slice(0));
        })
        .then((buf) => {
          if (buf) {
            this.catBuffer = buf;
          } else if (this.catLoadFailed) {
            this.catBuffer = null;
          }
        })
        .catch(() => {
          this.catLoadFailed = true;
        })
        .finally(() => {
          this.decodingCat = false;
        });
    }

    if (!this.bgmBuffer && !this.decodingBgm && this.bgmRawPromise) {
      this.decodingBgm = true;
      this.bgmRawPromise
        .then((raw) => {
          if (!raw || !this.ctx) return null;
          return this.ctx.decodeAudioData(raw.slice(0));
        })
        .then((buf) => {
          if (buf) {
            this.bgmBuffer = buf;
            // Seamlessly upgrade fallback HTMLAudio to gapless WebAudio Buffer loop if playing
            if (this.bgmWanted && this.enabled && !this.bgmSource) {
              this.stopHtmlFallback(0);
              this.startWebAudioBgm(this.pendingBgmFadeSec > 0 ? 0.35 : 0);
            }
          }
        })
        .catch(() => {})
        .finally(() => {
          this.decodingBgm = false;
        });
    }

    for (const track of ['wave', 'rain'] as HangoutAmbientTrack[]) {
      if (
        !this.ambientBuffers[track] &&
        !this.decodingAmbient[track] &&
        !this.ambientLoadFailed[track] &&
        this.ambientRawPromises[track]
      ) {
        this.decodingAmbient[track] = true;
        this.ambientRawPromises[track]!
          .then((raw) => {
            if (!raw || !this.ctx) return null;
            return this.ctx.decodeAudioData(raw.slice(0));
          })
          .then((buf) => {
            if (buf) {
              this.ambientBuffers[track] = buf;
              if (
                this.hangoutAmbientWanted &&
                this.enabled &&
                this.hangoutAmbientTrack === track
              ) {
                if (!this.activeAmbient) {
                  this.startWebAudioAmbient(track, this.pendingAmbientFadeSec);
                } else if (
                  this.activeAmbient.track === track &&
                  this.activeAmbient.kind === 'html'
                ) {
                  // Upgrade HTML fallback to gapless WebAudio loop smoothly
                  const old = this.activeAmbient;
                  this.activeAmbient = null;
                  this.fadeOutAmbientHandle(old, 0.35);
                  this.startWebAudioAmbient(track, 0.35);
                }
              }
            } else {
              this.ambientLoadFailed[track] = true;
            }
          })
          .catch(() => {
            if (!this.ambientLoadFailed[track]) {
              // Fetch succeeded (HTTP 200) but decodeAudioData failed -> fall back safely to HTMLAudio
              if (
                this.hangoutAmbientWanted &&
                this.enabled &&
                this.hangoutAmbientTrack === track &&
                !this.activeAmbient
              ) {
                this.startHtmlAmbientFallback(track, this.pendingAmbientFadeSec);
              }
            }
          })
          .finally(() => {
            this.decodingAmbient[track] = false;
          });
      }
    }
  }

  // ---- Normal Shift BGM (bgm.mp3) ----

  public startBgm(fadeSec = 0): void {
    this.bgmWanted = true;
    this.pendingBgmFadeSec = Math.max(0, fadeSec);
    if (!this.enabled) return;
    this.unlock();

    if (this.bgmBuffer && this.ctx) {
      if (!this.bgmSource) {
        this.stopHtmlFallback(0);
        this.startWebAudioBgm(fadeSec);
      }
      return;
    }

    // Immediate fallback via HTMLAudio while AudioBuffer finishes decoding
    if (!this.bgmHtmlFallback) {
      const el = new Audio(this.bgmUrl);
      el.loop = true;
      el.volume = BGM_VOLUME;
      this.bgmHtmlFallback = el;
      el.play().catch(() => {});
    } else if (this.bgmHtmlFallback.paused) {
      this.bgmHtmlFallback.volume = BGM_VOLUME;
      this.bgmHtmlFallback.play().catch(() => {});
    }
  }

  private startWebAudioBgm(fadeSec = 0): void {
    if (!this.ctx || !this.bgmBuffer || !this.enabled) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.bgmBuffer;
      src.loop = true;

      const gain = this.ctx.createGain();
      const now = this.ctx.currentTime;
      if (fadeSec > 0.02) {
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(BGM_VOLUME, now + fadeSec);
      } else {
        gain.gain.setValueAtTime(BGM_VOLUME, now);
      }

      src.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(0);

      this.bgmSource = src;
      this.bgmGain = gain;
    } catch {
      // Fallback handled above
    }
  }

  public stopBgm(fadeSec = 0): void {
    this.bgmWanted = false;
    this.stopBgmNodes(fadeSec);
    this.setRainAmbient(false);
  }

  // ---- Hangout Mode Dedicated Weather Ambient BGM (wave.mp3 / rain.mp3) ----

  /**
   * 「食堂でくつろぐモード」専用の環境音BGMを約1秒のフェードイン／クロスフェードでループ再生する。
   * - 既に同じトラックが再生中ならそのまま維持し、別トラックへ切り替える場合は約1秒で滑らかにクロスフェード。
   * - 音声ファイル読み込み失敗時や自動再生制限時でも例外を投げず安全にフォールバックする。
   */
  public startHangoutAmbient(
    track: HangoutAmbientTrack,
    fadeSec: number = AMBIENT_FADE_SEC
  ): void {
    const safeFade = Math.max(0.05, fadeSec);
    this.hangoutAmbientWanted = true;
    this.hangoutAmbientTrack = track;
    this.pendingAmbientFadeSec = safeFade;

    // Ensure shift synthesized rain is off so it never layers on top of rain.mp3/wave.mp3
    this.setRainAmbient(false);

    if (!this.enabled) return;
    this.unlock();
    this.tryStartAmbientNow(track, safeFade);
  }

  /** くつろぐモード専用環境音を約1秒のフェードアウトで停止する */
  public stopHangoutAmbient(fadeSec: number = AMBIENT_FADE_SEC): void {
    this.hangoutAmbientWanted = false;
    if (this.activeAmbient) {
      const handle = this.activeAmbient;
      this.activeAmbient = null;
      this.fadeOutAmbientHandle(handle, Math.max(0.05, fadeSec));
    }
  }

  private tryStartAmbientNow(track: HangoutAmbientTrack, fadeSec: number): void {
    if (!this.enabled || !this.hangoutAmbientWanted) return;

    // Already playing the requested track cleanly
    if (this.activeAmbient && !this.activeAmbient.stopped && this.activeAmbient.track === track) {
      this.rampAmbientHandleToTarget(this.activeAmbient, Math.min(fadeSec, 0.5));
      return;
    }

    // Smoothly fade out previous track (crossfade!)
    if (this.activeAmbient && !this.activeAmbient.stopped) {
      const prev = this.activeAmbient;
      this.activeAmbient = null;
      this.fadeOutAmbientHandle(prev, fadeSec);
    }

    if (this.ambientLoadFailed[track]) {
      return;
    }

    // Prefer Web Audio GainNode path (supports reliable 1s fade & volume scaling on iOS Safari too!)
    if (this.ctx) {
      if (this.ambientBuffers[track]) {
        this.startWebAudioAmbient(track, fadeSec);
      } else {
        // Trigger/wait for async decode (already unlocked synchronously inside user tap);
        // ensureDecodedBuffers() will auto-start startWebAudioAmbient as soon as decode finishes.
        this.ensureDecodedBuffers();
      }
      return;
    }

    // Rare fallback when browser lacks AudioContext completely
    this.startHtmlAmbientFallback(track, fadeSec);
  }

  private startWebAudioAmbient(track: HangoutAmbientTrack, fadeSec: number): void {
    if (!this.ctx || !this.enabled || !this.hangoutAmbientWanted) return;
    if (this.hangoutAmbientTrack !== track) return;
    const buffer = this.ambientBuffers[track];
    if (!buffer) return;

    if (this.activeAmbient && !this.activeAmbient.stopped) {
      if (this.activeAmbient.track === track && this.activeAmbient.kind === 'webaudio') {
        return;
      }
      const prev = this.activeAmbient;
      this.activeAmbient = null;
      this.fadeOutAmbientHandle(prev, fadeSec);
    }

    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const gain = this.ctx.createGain();
      const now = this.ctx.currentTime;
      const targetVol = Math.max(0.0001, this.getTargetAmbientVolume());
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(targetVol, now + Math.max(0.05, fadeSec));

      src.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(0);

      this.activeAmbient = {
        track,
        kind: 'webaudio',
        source: src,
        gain,
        stopped: false,
      };
    } catch {
      // Never break gameplay if audio fails to start
    }
  }

  private startHtmlAmbientFallback(track: HangoutAmbientTrack, fadeSec: number): void {
    if (!this.enabled || !this.hangoutAmbientWanted || this.ambientLoadFailed[track]) return;
    try {
      const el = new Audio(this.ambientUrls[track]);
      el.loop = true;
      el.volume = 0;
      const handle: AmbientPlaybackHandle = {
        track,
        kind: 'html',
        audioEl: el,
        stopped: false,
      };
      el.addEventListener('error', () => {
        this.ambientLoadFailed[track] = true;
        handle.stopped = true;
        if (this.activeAmbient === handle) {
          this.activeAmbient = null;
        }
      });
      this.activeAmbient = handle;

      const targetVol = this.getTargetAmbientVolume();
      const durMs = Math.max(50, fadeSec * 1000);
      const startMs = performance.now();
      const stepFadeIn = (ts: number) => {
        if (handle.stopped) return;
        const p = Math.min(1, (ts - startMs) / durMs);
        try {
          el.volume = Math.max(0, Math.min(1, targetVol * p));
        } catch {
          // Ignore on read-only volume platforms
        }
        if (p < 1) {
          handle.fadeRafId = requestAnimationFrame(stepFadeIn);
        }
      };

      el.play()
        .then(() => {
          if (!handle.stopped) {
            handle.fadeRafId = requestAnimationFrame(stepFadeIn);
          }
        })
        .catch(() => {
          // Silently ignore autoplay block or decode failure
        });
    } catch {
      this.ambientLoadFailed[track] = true;
    }
  }

  private rampAmbientHandleToTarget(handle: AmbientPlaybackHandle, fadeSec: number): void {
    if (handle.stopped) return;
    const targetVol = Math.max(0.0001, this.getTargetAmbientVolume());
    if (handle.kind === 'webaudio' && handle.gain && this.ctx) {
      try {
        const now = this.ctx.currentTime;
        const cur = Math.max(0.0001, handle.gain.gain.value);
        handle.gain.gain.cancelScheduledValues(now);
        handle.gain.gain.setValueAtTime(cur, now);
        handle.gain.gain.linearRampToValueAtTime(targetVol, now + Math.max(0.05, fadeSec));
      } catch {
        // Ignore
      }
    } else if (handle.kind === 'html' && handle.audioEl) {
      try {
        handle.audioEl.volume = targetVol;
      } catch {
        // Ignore
      }
    }
  }

  private fadeOutAmbientHandle(handle: AmbientPlaybackHandle, fadeSec: number): void {
    if (handle.stopped) return;
    handle.stopped = true;
    if (handle.fadeRafId !== undefined) {
      cancelAnimationFrame(handle.fadeRafId);
      handle.fadeRafId = undefined;
    }
    if (handle.stopTimerId !== undefined) {
      window.clearTimeout(handle.stopTimerId);
      handle.stopTimerId = undefined;
    }

    const dur = Math.max(0.05, fadeSec);

    if (handle.kind === 'webaudio' && handle.source && handle.gain && this.ctx) {
      const src = handle.source;
      const gain = handle.gain;
      try {
        const now = this.ctx.currentTime;
        const cur = Math.max(0.0001, gain.gain.value);
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(cur, now);
        gain.gain.linearRampToValueAtTime(0.0001, now + dur);
        src.stop(now + dur + 0.04);
      } catch {
        try {
          src.stop();
        } catch {
          // Ignore
        }
      }
      handle.stopTimerId = window.setTimeout(() => {
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // Ignore
        }
      }, Math.ceil((dur + 0.08) * 1000));
      return;
    }

    if (handle.kind === 'html' && handle.audioEl) {
      const el = handle.audioEl;
      const startVol = Number.isFinite(el.volume) ? el.volume : 0;
      const startMs = performance.now();
      const durMs = dur * 1000;
      const stepOut = (ts: number) => {
        const p = Math.min(1, (ts - startMs) / durMs);
        try {
          el.volume = Math.max(0, Math.min(1, startVol * (1 - p)));
        } catch {
          // Ignore
        }
        if (p < 1) {
          handle.fadeRafId = requestAnimationFrame(stepOut);
        } else {
          try {
            el.pause();
            el.currentTime = 0;
          } catch {
            // Ignore
          }
        }
      };
      handle.fadeRafId = requestAnimationFrame(stepOut);
    }
  }

  /** デバッグ・検証用の現在オーディオ状態サマリ */
  public getDebugAudioState(): AmbientDebugState {
    return {
      wanted: this.hangoutAmbientWanted,
      track: this.hangoutAmbientTrack,
      activeTrack:
        this.activeAmbient && !this.activeAmbient.stopped ? this.activeAmbient.track : null,
      activeKind:
        this.activeAmbient && !this.activeAmbient.stopped ? this.activeAmbient.kind : null,
      enabled: this.enabled,
      bgmWanted: this.bgmWanted,
      bgmActive: Boolean(this.bgmSource || (this.bgmHtmlFallback && !this.bgmHtmlFallback.paused)),
      volumeScale: AMBIENT_VOLUME_SCALE,
      targetVolume: this.getTargetAmbientVolume(),
      ctxState: this.ctx ? this.ctx.state : 'none',
    };
  }

  /** 通常営業モードの雨の日限定の控えめな雨の環境音（BGMを邪魔しない極小音量） */
  public setRainAmbient(active: boolean): void {
    this.rainWanted = active;
    if (!active || !this.enabled) {
      this.stopRainNodes();
      return;
    }
    this.startRainNodes();
  }

  private startRainNodes(): void {
    if (!this.enabled || !this.rainWanted || this.rainSource) return;
    this.unlock();
    if (!this.ctx) return;

    try {
      const sr = this.ctx.sampleRate;
      const len = sr * 3;
      const buf = this.ctx.createBuffer(1, len, sr);
      const ch = buf.getChannelData(0);
      // Soft pink-ish rain patter noise
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.95 * b2 + w * 0.048;
        ch[i] = (b0 + b1 + b2 + w * 0.04) * 0.65;
      }

      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1150;
      filter.Q.value = 0.65;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.035, this.ctx.currentTime);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(0);

      this.rainSource = src;
      this.rainGain = gain;
    } catch {
      // Ignore if AudioContext not yet started
    }
  }

  private stopRainNodes(): void {
    if (this.rainSource) {
      try {
        this.rainSource.stop();
        this.rainSource.disconnect();
      } catch {
        // Ignore
      }
      this.rainSource = null;
    }
    if (this.rainGain) {
      try {
        this.rainGain.disconnect();
      } catch {
        // Ignore
      }
      this.rainGain = null;
    }
  }

  public pauseBgm(): void {
    if (!this.bgmWanted) return;
    this.stopBgmNodes(0.2);
  }

  public resumeBgm(): void {
    if (this.bgmWanted && this.enabled) {
      this.startBgm(0.35);
    }
  }

  private stopBgmNodes(fadeSec = 0): void {
    const src = this.bgmSource;
    const gain = this.bgmGain;
    this.bgmSource = null;
    this.bgmGain = null;

    if (src && gain && this.ctx && fadeSec > 0.02) {
      try {
        const now = this.ctx.currentTime;
        const cur = Math.max(0.0001, gain.gain.value);
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(cur, now);
        gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
        src.stop(now + fadeSec + 0.04);
      } catch {
        try {
          src.stop();
        } catch {
          // Ignore
        }
      }
      window.setTimeout(() => {
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // Ignore
        }
      }, Math.ceil((fadeSec + 0.08) * 1000));
    } else {
      if (src) {
        try {
          src.stop();
          src.disconnect();
        } catch {
          // Ignore already stopped
        }
      }
      if (gain) {
        try {
          gain.disconnect();
        } catch {
          // Ignore
        }
      }
    }
    this.stopHtmlFallback(fadeSec);
  }

  private stopHtmlFallback(fadeSec = 0): void {
    const el = this.bgmHtmlFallback;
    if (!el) return;
    this.bgmHtmlFallback = null;

    if (fadeSec > 0.02 && !el.paused) {
      const startVol = Number.isFinite(el.volume) ? el.volume : BGM_VOLUME;
      const startMs = performance.now();
      const durMs = fadeSec * 1000;
      const stepOut = (ts: number) => {
        const p = Math.min(1, (ts - startMs) / durMs);
        try {
          el.volume = Math.max(0, Math.min(1, startVol * (1 - p)));
        } catch {
          // Ignore
        }
        if (p < 1) {
          requestAnimationFrame(stepOut);
        } else {
          try {
            el.pause();
            el.currentTime = 0;
          } catch {
            // Ignore
          }
        }
      };
      requestAnimationFrame(stepOut);
      return;
    }

    try {
      el.pause();
      el.currentTime = 0;
    } catch {
      // Ignore
    }
  }

  /** Polyphonic playback of public/assets/audio/get.mp3 */
  public playGetChime(): void {
    if (!this.enabled) return;
    this.unlock();

    if (this.ctx && this.getBuffer) {
      try {
        const src = this.ctx.createBufferSource();
        src.buffer = this.getBuffer;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(GET_SE_VOLUME, this.ctx.currentTime);
        src.connect(gain);
        gain.connect(this.ctx.destination);
        src.start(0);
        return;
      } catch {
        // Fall through to HTMLAudio clone
      }
    }

    // Clone fresh HTMLAudioElement for polyphonic overlap before buffer finishes decoding
    const el = new Audio(this.getSeUrl);
    el.volume = GET_SE_VOLUME;
    el.play().catch(() => {});
  }

  /** Polyphonic playback of public/assets/audio/cat.mp3 with automatic synth fallback */
  public playCatMeowSe(): void {
    if (!this.enabled) return;
    this.unlock();

    if (this.ctx && this.catBuffer) {
      try {
        const src = this.ctx.createBufferSource();
        src.buffer = this.catBuffer;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(CAT_SE_VOLUME, this.ctx.currentTime);
        src.connect(gain);
        gain.connect(this.ctx.destination);
        src.start(0);
        return;
      } catch {
        // Fall through to HTMLAudio / synth fallback
      }
    }

    if (!this.catLoadFailed) {
      const el = new Audio(this.catSeUrl);
      el.volume = CAT_SE_VOLUME;
      el.currentTime = 0;
      el.play().catch(() => {
        this.playSynthEmoteMeow();
      });
      return;
    }

    this.playSynthEmoteMeow();
  }

  private playSynthEmoteMeow(): void {
    if (!this.ctx) return;
    this.playTone(580, 0.16, 'sine', 0.095, 0.018, 860);
    window.setTimeout(() => this.playTone(840, 0.22, 'sine', 0.085, 0.012, 620), 115);
  }

  public play(key: SoundEffectKey): void {
    if (!this.enabled) return;

    if (key === 'get') {
      this.playGetChime();
      return;
    }

    const overrideUrl = this.audioOverrides.get(key);
    if (overrideUrl) {
      const el = new Audio(overrideUrl);
      el.volume = GET_SE_VOLUME;
      el.play().catch(() => {});
      return;
    }

    this.unlock();
    if (!this.ctx) return;

    switch (key) {
      case 'footstep':
        this.playWoodTap(160 + Math.random() * 45, 0.035, 0.042);
        break;
      case 'doorbell':
        this.playTone(987.77, 0.24, 'sine', 0.07, 0.005);
        window.setTimeout(() => this.playTone(1318.5, 0.34, 'sine', 0.065, 0.005), 110);
        break;
      case 'catMeow':
        this.playTone(620, 0.14, 'sine', 0.06, 0.015, 790);
        window.setTimeout(() => this.playTone(760, 0.16, 'sine', 0.05, 0.01, 560), 95);
        break;
      case 'dishReadyBell':
        this.playTone(1567.98, 0.38, 'sine', 0.08, 0.004);
        this.playTone(3135.96, 0.22, 'sine', 0.035, 0.004);
        break;
      case 'teaPour':
        this.playNoiseBurst(0.24, 900, 1800, 0.055);
        this.playTone(540, 0.18, 'sine', 0.04, 0.04, 680);
        break;
      case 'orderPop':
        this.playTone(523.25, 0.11, 'triangle', 0.075);
        window.setTimeout(() => this.playTone(659.25, 0.15, 'triangle', 0.075), 70);
        break;
      case 'chefAck':
        this.playTone(440, 0.14, 'sine', 0.08, 0.01, 590);
        window.setTimeout(() => this.playTone(660, 0.16, 'triangle', 0.07, 0.01, 740), 95);
        break;
      case 'trayPlace':
        this.playWoodTap(260, 0.07, 0.11);
        this.playTone(330, 0.06, 'triangle', 0.05);
        break;
      case 'fridgeOpen':
        this.playNoiseBurst(0.14, 400, 1100, 0.05);
        this.playTone(290, 0.1, 'sine', 0.05, 0.01, 220);
        break;
      case 'dressing':
        this.playNoiseBurst(0.08, 1600, 3200, 0.045);
        this.playTone(740, 0.06, 'sine', 0.035, 0.005, 860);
        break;
      case 'soupLadle':
        this.playTone(320, 0.16, 'sine', 0.07, 0.01, 470);
        this.playNoiseBurst(0.16, 650, 1400, 0.04);
        break;
      case 'sizzle':
        this.playNoiseBurst(0.28, 2200, 5200, 0.045);
        this.playTone(587.33, 0.14, 'triangle', 0.055);
        break;
      case 'serve':
        this.playGetChime();
        break;
      case 'catWake':
        this.playTone(520, 0.12, 'sine', 0.085, 0.01, 860);
        window.setTimeout(() => this.playTone(740, 0.09, 'sine', 0.06, 0.005, 680), 80);
        break;
      case 'catSleep':
        this.playTone(420, 0.28, 'sine', 0.045, 0.04, 290);
        break;
      case 'catPlay':
        this.playTone(659.25, 0.09, 'sine', 0.06);
        window.setTimeout(() => this.playTone(880, 0.12, 'sine', 0.06), 85);
        break;
      case 'wash':
        this.playNoiseBurst(0.22, 1200, 3400, 0.055);
        this.playTone(620, 0.11, 'sine', 0.035, 0.02, 760);
        break;
      case 'cupboardStore':
        this.playGetChime();
        break;
      case 'registerBell':
        this.playTone(1318.5, 0.42, 'sine', 0.09, 0.004);
        this.playTone(2637.0, 0.3, 'sine', 0.045, 0.004);
        break;
      case 'errorSoft':
        this.playTone(280, 0.12, 'sine', 0.05, 0.01, 240);
        break;
      case 'resultFanfare':
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
          window.setTimeout(() => {
            this.playTone(freq, 0.34, 'triangle', 0.085, 0.015);
            this.playTone(freq * 0.5, 0.34, 'sine', 0.04, 0.015);
          }, i * 110);
        });
        break;
      case 'osusowakeChime':
        // Warm cozy two-note island gift bell + gentle shimmer
        this.playTone(659.25, 0.24, 'sine', 0.085, 0.01);
        window.setTimeout(() => this.playTone(880, 0.34, 'triangle', 0.085, 0.01), 130);
        window.setTimeout(() => this.playTone(1318.5, 0.28, 'sine', 0.055, 0.01), 250);
        break;
      case 'islandChime':
        // Nostalgic Japanese town PA chime ("ピン・ポン・パン・ポーン") — gentle & unobtrusive
        [659.25, 523.25, 587.33, 392.0].forEach((freq, i) => {
          window.setTimeout(() => {
            const dur = i === 3 ? 0.68 : 0.36;
            this.playTone(freq, dur, 'sine', 0.075, 0.015);
            this.playTone(freq * 2, dur * 0.55, 'sine', 0.022, 0.015);
          }, i * 330);
        });
        break;
      case 'emoteMeow':
        this.playCatMeowSe();
        break;
      case 'emotePurr':
        // Warm cozy "ごろごろ💛" gentle harmonic trill
        [0, 1, 2, 3].forEach((i) => {
          window.setTimeout(() => {
            this.playTone(310 + (i % 2) * 35, 0.09, 'triangle', 0.065, 0.01, 340);
          }, i * 75);
        });
        window.setTimeout(() => this.playTone(783.99, 0.22, 'sine', 0.065, 0.015, 987.77), 160);
        break;
      case 'emoteBow':
        // Polite cheerful "ぺこり♪" two-step note
        this.playTone(523.25, 0.12, 'triangle', 0.085, 0.01, 466.16);
        window.setTimeout(() => this.playTone(659.25, 0.18, 'sine', 0.08, 0.01, 783.99), 110);
        break;
      case 'puddingMix':
        // Light rhythmic whisk/strain swirl
        this.playNoiseBurst(0.085, 950, 2200, 0.042);
        this.playTone(460 + Math.random() * 80, 0.075, 'sine', 0.032, 0.008, 560);
        break;
      case 'puddingCaramel':
        // Gentle warm caramel simmering sizzle
        this.playNoiseBurst(0.14, 1500, 3800, 0.035);
        break;
      case 'puddingOvenDing':
        // Crisp nostalgic oven bell ("チン♪")
        this.playTone(1760, 0.45, 'sine', 0.095, 0.003);
        this.playTone(3520, 0.28, 'sine', 0.04, 0.003);
        break;
    }
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    attack = 0.01,
    endFreq?: number
  ): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume * PROC_SE_SCALE, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playWoodTap(freq: number, duration: number, volume: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + duration);
    gain.gain.setValueAtTime(volume * PROC_SE_SCALE, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  private playNoiseBurst(duration: number, lowHz: number, highHz: number, volume: number): void {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const len = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, len, sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      channel[i] = Math.random() * 2 - 1;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = (lowHz + highHz) * 0.5;
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume * PROC_SE_SCALE, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }
}
