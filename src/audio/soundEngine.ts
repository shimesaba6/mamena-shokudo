/**
 * Web Audio API サウンドエンジン（実音声ファイル bgm.mp3 / get.mp3 ＋ 補助プロシージャルSE）
 * - bgm.mp3 : 営業中に音量 0.32 でループ再生
 * - get.mp3 : お茶出し・注文受付・厨房伝達・配膳・盛り付け完了・食器収納時に音量 0.30 で多重再生
 * - BGM・get.mp3・その他プロシージャルSEの聴感音量を均一にバランス調整
 */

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
  | 'emoteBow';

const BGM_VOLUME = 0.32;
const GET_SE_VOLUME = 0.3;
const CAT_SE_VOLUME = 0.34;
const PROC_SE_SCALE = 0.52;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  private bgmUrl: string;
  private getSeUrl: string;
  private catSeUrl: string;

  private bgmRawPromise: Promise<ArrayBuffer | null> | null = null;
  private getRawPromise: Promise<ArrayBuffer | null> | null = null;
  private catRawPromise: Promise<ArrayBuffer | null> | null = null;
  private bgmBuffer: AudioBuffer | null = null;
  private getBuffer: AudioBuffer | null = null;
  private catBuffer: AudioBuffer | null = null;
  private decodingBgm = false;
  private decodingGet = false;
  private decodingCat = false;
  private catLoadFailed = false;

  private bgmSource: AudioBufferSourceNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmHtmlFallback: HTMLAudioElement | null = null;
  private bgmWanted = false;

  // Soft Web Audio rain ambient noise loop (active only on rainy Osakishimojima days during play!)
  private rainWanted = false;
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;

  private audioOverrides = new Map<SoundEffectKey, string>();

  constructor() {
    const base = import.meta.env.BASE_URL || './';
    this.bgmUrl = `${base}assets/audio/bgm.mp3?v=2`;
    this.getSeUrl = `${base}assets/audio/get.mp3`;
    this.catSeUrl = `${base}assets/audio/cat.mp3`;
    // Start fetching audio bytes early (doesn't require user gesture)
    this.preloadRawAssets();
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
      this.stopBgmNodes();
      this.stopRainNodes();
    } else {
      if (this.bgmWanted) {
        this.startBgm();
      }
      if (this.rainWanted) {
        this.startRainNodes();
      }
    }
  }

  public toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  /**
   * タイトル画面・営業開始ボタン等のタップ時に同期呼び出しし、
   * iOS Safari / Android Chrome のオーディオ自動再生制限を確実に解除する。
   */
  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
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
              this.stopHtmlFallback();
              this.startWebAudioBgm();
            }
          }
        })
        .catch(() => {})
        .finally(() => {
          this.decodingBgm = false;
        });
    }
  }

  public startBgm(): void {
    this.bgmWanted = true;
    if (!this.enabled) return;
    this.unlock();

    if (this.bgmBuffer && this.ctx) {
      if (!this.bgmSource) {
        this.stopHtmlFallback();
        this.startWebAudioBgm();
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

  private startWebAudioBgm(): void {
    if (!this.ctx || !this.bgmBuffer || !this.enabled) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.bgmBuffer;
      src.loop = true;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(BGM_VOLUME, this.ctx.currentTime);

      src.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(0);

      this.bgmSource = src;
      this.bgmGain = gain;
    } catch {
      // Fallback handled above
    }
  }

  public stopBgm(): void {
    this.bgmWanted = false;
    this.stopBgmNodes();
    this.setRainAmbient(false);
  }

  /** 雨の日限定の控えめで心地よい雨の環境音（BGMを邪魔しない極小音量） */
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
    this.stopBgmNodes();
  }

  public resumeBgm(): void {
    if (this.bgmWanted && this.enabled) {
      this.startBgm();
    }
  }

  private stopBgmNodes(): void {
    if (this.bgmSource) {
      try {
        this.bgmSource.stop();
        this.bgmSource.disconnect();
      } catch {
        // Ignore already stopped
      }
      this.bgmSource = null;
    }
    if (this.bgmGain) {
      try {
        this.bgmGain.disconnect();
      } catch {
        // Ignore
      }
      this.bgmGain = null;
    }
    this.stopHtmlFallback();
  }

  private stopHtmlFallback(): void {
    if (this.bgmHtmlFallback) {
      this.bgmHtmlFallback.pause();
      this.bgmHtmlFallback.currentTime = 0;
      this.bgmHtmlFallback = null;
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
