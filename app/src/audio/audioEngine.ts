import { AudioFxSettings, FighterConfig, GameConfig, Gender, VoiceTrigger } from '../types';

export const DEFAULT_AUDIO_FX: AudioFxSettings = {
  bassBoostDb: 10,
  pitchRate: 1.0,
  echoAmount: 0.14,
  reverbAmount: 0.12,
  distortion: 0.08,
  volume: 1.0,
};

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const k = Math.max(0, amount) * 85;
  const n = 256;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = k === 0 ? x : ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

interface MassBeatPattern {
  bpm: number;
  subFreqStart: number;
  subFreqEnd: number;
  kick: number[];
  dappu: number[];
  teenmar: number[];
  notes: number[];
  wave: OscillatorType;
  dropAtStep: number;
  bassBoostDb: number;
}

/**
 * 8 unique, royalty-free 2-second high-bass South Indian mass entry patterns
 * (dappu/teenmar drums, booming 808 sub-bass kick, nadaswaram/electric synth rise & thunder crackle).
 */
const MASS_BEAT_PATTERNS: Record<string, MassBeatPattern> = {
  rajesh: {
    // Aura Walk + Power Surge: heroic dappu march + rising electric power chord
    bpm: 150,
    subFreqStart: 138,
    subFreqEnd: 38,
    kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 1, 1, 0, 1],
    dappu: [0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 1, 0, 1, 1],
    teenmar: [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 1],
    notes: [146.83, 0, 146.83, 0, 174.61, 0, 196.0, 0, 220.0, 0, 261.63, 0, 293.66, 293.66, 0, 329.63],
    wave: 'sawtooth',
    dropAtStep: 12,
    bassBoostDb: 13,
  },
  vani: {
    // Electric Whip Spin: rapid hyper-teenmar percussion + bright whip-crack arpeggio
    bpm: 164,
    subFreqStart: 148,
    subFreqEnd: 44,
    kick: [1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1, 0],
    dappu: [0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 1, 0, 1, 1, 1],
    teenmar: [1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1],
    notes: [220.0, 261.63, 329.63, 0, 392.0, 329.63, 440.0, 0, 392.0, 440.0, 493.88, 0, 523.25, 0, 659.25, 0],
    wave: 'square',
    dropAtStep: 14,
    bassBoostDb: 10,
  },
  dude: {
    // Mass Step Dance: bouncy Tollywood hook-step dappu groove + heavy offbeat sub stomp
    bpm: 152,
    subFreqStart: 130,
    subFreqEnd: 34,
    kick: [1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0, 1, 0, 1, 1],
    dappu: [0, 0, 1, 1, 0, 1, 1, 0, 0, 1, 1, 1, 0, 1, 1, 1],
    teenmar: [1, 0, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1],
    notes: [164.81, 0, 196.0, 220.0, 0, 246.94, 220.0, 196.0, 164.81, 0, 220.0, 246.94, 293.66, 0, 329.63, 0],
    wave: 'sawtooth',
    dropAtStep: 12,
    bassBoostDb: 14,
  },
  shahsa: {
    // Thunder Drop Pose: dramatic dhol build -> seismic sub-bass thunder drop
    bpm: 142,
    subFreqStart: 122,
    subFreqEnd: 30,
    kick: [1, 0, 0, 0, 1, 0, 1, 0, 1, 1, 1, 1, 1, 0, 0, 1],
    dappu: [0, 1, 0, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1],
    teenmar: [0, 0, 1, 0, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 0],
    notes: [110.0, 0, 123.47, 0, 130.81, 146.83, 164.81, 174.61, 196.0, 220.0, 246.94, 261.63, 110.0, 0, 164.81, 0],
    wave: 'sawtooth',
    dropAtStep: 12,
    bassBoostDb: 15,
  },
  babaie: {
    // Heavy Boss Stance: massive slow war-drums + towering low brass fifths
    bpm: 124,
    subFreqStart: 108,
    subFreqEnd: 28,
    kick: [1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1],
    dappu: [0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0],
    teenmar: [1, 0, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1],
    notes: [98.0, 0, 0, 146.83, 98.0, 0, 116.54, 0, 130.81, 0, 146.83, 0, 98.0, 0, 196.0, 0],
    wave: 'sawtooth',
    dropAtStep: 12,
    bassBoostDb: 16,
  },
  ammu: {
    // Dynamic Mass Beat Dance: high-energy festival teenmar + sparkling hook melody
    bpm: 168,
    subFreqStart: 145,
    subFreqEnd: 42,
    kick: [1, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1],
    dappu: [0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1],
    teenmar: [1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1],
    notes: [196.0, 0, 220.0, 246.94, 293.66, 0, 329.63, 293.66, 246.94, 293.66, 329.63, 392.0, 440.0, 0, 392.0, 493.88],
    wave: 'triangle',
    dropAtStep: 12,
    bassBoostDb: 11,
  },
  chakri: {
    // High-Speed Shadow Box: machine-gun combo dappu flurries + punching synth stabs
    bpm: 160,
    subFreqStart: 136,
    subFreqEnd: 38,
    kick: [1, 0, 1, 1, 0, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1],
    dappu: [1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1],
    teenmar: [1, 0, 1, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 1, 1],
    notes: [174.61, 174.61, 0, 207.65, 233.08, 0, 261.63, 233.08, 174.61, 207.65, 233.08, 261.63, 311.13, 0, 349.23, 0],
    wave: 'square',
    dropAtStep: 12,
    bassBoostDb: 12,
  },
  babu: {
    // Heroic Aura Walk: regal anthem brass fanfare + grand dappu procession
    bpm: 144,
    subFreqStart: 132,
    subFreqEnd: 34,
    kick: [1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 1, 0, 1],
    dappu: [0, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1],
    teenmar: [1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1, 1],
    notes: [146.83, 0, 220.0, 0, 196.0, 0, 174.61, 196.0, 220.0, 0, 261.63, 293.66, 329.63, 0, 293.66, 0],
    wave: 'sawtooth',
    dropAtStep: 12,
    bassBoostDb: 14,
  },
};

const PATTERN_LIST = Object.values(MASS_BEAT_PATTERNS);

function resolveBeatPattern(fighter?: FighterConfig): MassBeatPattern {
  if (!fighter) return MASS_BEAT_PATTERNS.rajesh;
  const direct = MASS_BEAT_PATTERNS[fighter.id.toLowerCase()];
  if (direct) return direct;
  const byName = MASS_BEAT_PATTERNS[fighter.name.trim().toLowerCase()];
  if (byName) return byName;
  // Deterministic pattern for any newly created custom fighter in /dev-admin
  let hash = 0;
  for (let i = 0; i < fighter.id.length; i++) {
    hash = (hash * 31 + fighter.id.charCodeAt(i)) >>> 0;
  }
  return PATTERN_LIST[hash % PATTERN_LIST.length];
}

/**
 * High-Clarity Arcade Audio Engine (100% Decoupled from Graphics Quality):
 * - Custom 2-second royalty-free South Indian Mass Entry Beat Synthesizer per fighter
 * - Optional uploaded .mp3/.wav intro song override per fighter
 * - Every voice clip & uploaded audio routes through a 120Hz Low-Shelf Bass Boost +
 *   Light Dynamics Compressor pipeline so audio stays full-clarity even on LOW graphics.
 */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private reverbBuffer: AudioBuffer | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = 0.85;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private audioCache = new Map<string, AudioBuffer>();
  private introSource: AudioBufferSourceNode | null = null;
  private introBusGain: GainNode | null = null;
  private introScheduledNodes: AudioScheduledSourceNode[] = [];
  private introFadeTimer: number | null = null;
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private activeSfxSource: AudioBufferSourceNode | null = null;

  public ensureUnlocked() {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.2;
      this.bgmGain.connect(this.masterGain);

      // Procedural stadium/hall impulse response for Reverb FX slider
      const len = Math.floor(this.ctx.sampleRate * 1.45);
      const ir = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
        }
      }
      this.reverbBuffer = ir;

      // Cached reusable white-noise buffer (zero per-hit AudioBuffer allocation on budget phones!)
      const nLen = Math.floor(this.ctx.sampleRate * 0.6);
      const nb = this.ctx.createBuffer(1, nLen, this.ctx.sampleRate);
      const nd = nb.getChannelData(0);
      for (let i = 0; i < nLen; i++) nd[i] = Math.random() * 2 - 1;
      this.noiseBuffer = nb;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => undefined);
    }
  }

  public isMuted() {
    return this.muted;
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
    if (m && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public async preloadClip(url?: string | null) {
    if (!url || this.audioCache.has(url)) return;
    this.ensureUnlocked();
    if (!this.ctx) return;
    try {
      const resp = await fetch(url);
      if (!resp.ok) return;
      const buf = await resp.arrayBuffer();
      const decoded = await this.ctx.decodeAudioData(buf);
      this.audioCache.set(url, decoded);
    } catch {
      // Ignore missing optional clips
    }
  }

  public stopActiveVoice() {
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.stop();
      } catch {
        // already stopped
      }
      this.activeVoiceSource = null;
    }
  }

  public stopSpecialSfx() {
    if (this.activeSfxSource) {
      try {
        this.activeSfxSource.stop();
      } catch {
        // already stopped
      }
      this.activeSfxSource = null;
    }
  }

  /**
   * Routes voice & intro clips through 120 Hz low-shelf bass boost + presence +
   * optional grit/echo/reverb + light DynamicsCompressor for clear mobile playback.
   */
  private connectFxChain(
    src: AudioNode,
    fx: AudioFxSettings,
    destGain: GainNode | AudioNode,
    isBufferSrc = false
  ) {
    if (!this.ctx) return;
    if (isBufferSrc && 'playbackRate' in src) {
      (src as AudioBufferSourceNode).playbackRate.value = Math.max(
        0.6,
        Math.min(1.5, fx.pitchRate)
      );
    }

    const lowShelf = this.ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 120;
    lowShelf.gain.value = Math.max(-8, Math.min(22, fx.bassBoostDb));

    const presence = this.ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 2200;
    presence.Q.value = 1.2;
    presence.gain.value = 2.6;

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = makeDistortionCurve(fx.distortion);
    shaper.oversample = '2x';

    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 14;
    comp.ratio.value = 4.0;
    comp.attack.value = 0.004;
    comp.release.value = 0.14;

    const outGain = this.ctx.createGain();
    outGain.gain.value = Math.max(0.05, Math.min(1.8, fx.volume));

    src.connect(lowShelf);
    lowShelf.connect(presence);
    presence.connect(shaper);
    shaper.connect(comp);
    comp.connect(outGain);
    outGain.connect(destGain);

    if (fx.echoAmount > 0.02) {
      const delay = this.ctx.createDelay(1.0);
      delay.delayTime.value = 0.22;
      const feedback = this.ctx.createGain();
      feedback.gain.value = Math.min(0.65, fx.echoAmount * 0.72);
      const wet = this.ctx.createGain();
      wet.gain.value = fx.echoAmount * 0.65;
      comp.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      wet.connect(destGain);
    }

    if (fx.reverbAmount > 0.02 && this.reverbBuffer) {
      const conv = this.ctx.createConvolver();
      conv.buffer = this.reverbBuffer;
      const wet = this.ctx.createGain();
      wet.gain.value = fx.reverbAmount * 0.75;
      comp.connect(conv);
      conv.connect(wet);
      wet.connect(destGain);
    }
  }

  public async playVoiceUrl(
    url: string,
    fxOverride?: Partial<AudioFxSettings>,
    channel: 'voice' | 'sfx' = 'voice',
    maxSec?: number
  ): Promise<boolean> {
    if (this.muted) return false;
    this.ensureUnlocked();
    if (!this.ctx || !this.masterGain) return false;
    const fx: AudioFxSettings = { ...DEFAULT_AUDIO_FX, ...(fxOverride || {}) };

    try {
      if (!this.audioCache.has(url)) {
        await this.preloadClip(url);
      }
      const buffer = this.audioCache.get(url);
      if (!buffer) return false;

      if (channel === 'voice') this.stopActiveVoice();
      else this.stopSpecialSfx();

      const src = this.ctx.createBufferSource();
      src.buffer = buffer;

      const rate = Math.max(0.6, Math.min(1.5, fx.pitchRate));
      if (maxSec && maxSec > 0) {
        const now = this.ctx.currentTime;
        const dur = Math.max(0.5, Math.min(15, maxSec));
        const fade = this.ctx.createGain();
        fade.gain.setValueAtTime(1.0, now);
        fade.gain.setValueAtTime(1.0, now + Math.max(0.25, dur - 0.3));
        fade.gain.linearRampToValueAtTime(0.001, now + dur);
        this.connectFxChain(src, fx, fade, true);
        fade.connect(this.masterGain);
        if (channel === 'voice') {
          this.activeVoiceSource = src;
          src.onended = () => {
            if (this.activeVoiceSource === src) this.activeVoiceSource = null;
          };
        } else {
          this.activeSfxSource = src;
          src.onended = () => {
            if (this.activeSfxSource === src) this.activeSfxSource = null;
          };
        }
        src.start(now);
        const clipLen = buffer.duration / rate;
        if (clipLen > dur + 0.05) {
          src.stop(now + dur + 0.06);
        }
      } else {
        this.connectFxChain(src, fx, this.masterGain, true);
        if (channel === 'voice') {
          this.activeVoiceSource = src;
          src.onended = () => {
            if (this.activeVoiceSource === src) this.activeVoiceSource = null;
          };
        } else {
          this.activeSfxSource = src;
          src.onended = () => {
            if (this.activeSfxSource === src) this.activeSfxSource = null;
          };
        }
        src.start();
      }
      return true;
    } catch {
      return false;
    }
  }

  /** Returns decoded playback duration in seconds for a cached/remote audio clip (or null on failure). */
  public async getClipDurationSec(url?: string | null): Promise<number | null> {
    if (!url) return null;
    try {
      if (!this.audioCache.has(url)) {
        // Use AudioContext decode even if muted or suspended so duration sync always works!
        await this.preloadClip(url);
      }
      const buffer = this.audioCache.get(url);
      if (buffer && Number.isFinite(buffer.duration) && buffer.duration > 0) {
        return buffer.duration;
      }
    } catch {
      // Fallback below
    }
    return null;
  }

  /**
   * Resolves Winner Victory Dance stay duration (clamped 2s–15s):
   * - If Auto-Sync is OFF (per-fighter override or global): returns manual override slider value.
   * - If Auto-Sync is ON (default): priority = uploaded Victory Voice MP3 (`voices.ko.audioUrl`)
   *   -> uploaded Intro Song MP3 (`introSongUrl`) -> built-in 2.0s synth beat.
   */
  public async resolveWinnerDurationSec(
    fighter?: FighterConfig,
    config?: GameConfig | null
  ): Promise<number> {
    const autoSync = fighter?.winnerAutoSyncAudio ?? config?.winnerAutoSyncAudio ?? true;
    const manualSec = Math.max(
      2,
      Math.min(15, Number(fighter?.winnerDurationSec ?? config?.winnerDurationSec ?? 4) || 4)
    );
    if (!autoSync) return manualSec;

    const rate = Math.max(0.6, Math.min(1.5, fighter?.audioFx?.pitchRate ?? 1.0));
    const koUrl = fighter?.voices?.ko?.audioUrl;
    if (koUrl) {
      const dur = await this.getClipDurationSec(koUrl);
      if (dur !== null) return Math.max(2, Math.min(15, Number((dur / rate).toFixed(2))));
    }
    const introUrl = fighter?.introSongUrl;
    if (introUrl) {
      const dur = await this.getClipDurationSec(introUrl);
      if (dur !== null) return Math.max(2, Math.min(15, Number((dur / rate).toFixed(2))));
    }
    return 2.0;
  }

  /**
   * Plays the winner's priority celebration audio synced to `durationSec` (decoupled from graphics tier!).
   * Priority: Victory Voice MP3 -> Intro Song MP3 -> built-in 2s Victory Mass Beat + TTS line.
   */
  public async playWinnerCelebrationAudio(
    fighter: FighterConfig | undefined,
    durationSec: number
  ): Promise<void> {
    if (this.muted) return;
    this.stopIntroSong();
    this.stopActiveVoice();
    const clamped = Math.max(2, Math.min(15, durationSec));

    if (fighter?.voices?.ko?.audioUrl) {
      this.duckBgm(clamped);
      const ok = await this.playVoiceUrl(
        fighter.voices.ko.audioUrl,
        fighter.audioFx,
        'voice',
        clamped
      );
      if (ok) return;
    }
    if (fighter?.introSongUrl) {
      const ok = await this.playIntroSong(fighter.introSongUrl, clamped, fighter.audioFx);
      if (ok) return;
    }
    this.playMassEntryBeat(fighter, Math.min(4.0, Math.max(2.0, clamped)), 'victory');
    if (fighter?.voices?.ko?.text) {
      this.speakFallback(fighter.voices.ko.text, fighter.gender, fighter.voicePitch);
    }
  }

  public speakFallback(text: string, gender: Gender, pitchOverride?: number) {
    if (this.muted || !text.trim() || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find(
          (v) =>
            v.lang.toLowerCase().includes('en-in') &&
            (gender === 'female'
              ? /female|heera|neerja|priya|aditi|samantha/i.test(v.name)
              : /male|ravi|prabhat|rishi|daniel/i.test(v.name))
        ) ||
        voices.find((v) => v.lang.toLowerCase().includes('en-in')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('en'));

      if (preferred) utter.voice = preferred;
      utter.lang = 'en-IN';
      utter.pitch = pitchOverride ?? (gender === 'male' ? 0.72 : 1.02);
      utter.rate = 1.08;
      utter.volume = Math.min(1, this.volume);
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore synthesis errors
    }
  }

  public async playFighterVoice(fighter: FighterConfig | undefined, trigger: VoiceTrigger) {
    if (!fighter || this.muted) return;
    const line = fighter.voices?.[trigger];
    if (line?.audioUrl) {
      const played = await this.playVoiceUrl(line.audioUrl, fighter.audioFx);
      if (played) return;
    }
    if (line?.text) {
      this.speakFallback(line.text, fighter.gender, fighter.voicePitch);
    }
  }

  private duckBgm(durSec: number) {
    if (!this.bgmGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.bgmGain.gain.cancelScheduledValues(now);
    this.bgmGain.gain.setTargetAtTime(0.015, now, 0.03);
    this.bgmGain.gain.setTargetAtTime(0.2, now + Math.max(0.4, durSec - 0.15), 0.12);
  }

  private restoreBgm() {
    if (!this.bgmGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.bgmGain.gain.cancelScheduledValues(now);
    this.bgmGain.gain.setTargetAtTime(0.2, now, 0.08);
  }

  public stopIntroSong() {
    this.restoreBgm();
    if (this.introFadeTimer !== null) {
      window.clearTimeout(this.introFadeTimer);
      this.introFadeTimer = null;
    }
    if (this.introSource) {
      try {
        this.introSource.stop();
      } catch {
        // already stopped
      }
      this.introSource = null;
    }
    if (this.introBusGain && this.ctx) {
      try {
        const now = this.ctx.currentTime;
        this.introBusGain.gain.cancelScheduledValues(now);
        this.introBusGain.gain.setTargetAtTime(0.0001, now, 0.015);
      } catch {
        // ignore
      }
      this.introBusGain = null;
    }
    for (const node of this.introScheduledNodes) {
      try {
        node.stop();
      } catch {
        // already ended
      }
    }
    this.introScheduledNodes = [];
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  /**
   * Synthesizes a unique, royalty-free 2-second high-bass South Indian Mass Entry / Victory beat
   * (punchy dappu/teenmar drums, booming sub-bass kick, electric synth rise & thunder crackle)
   * tailored per fighter via Web Audio API. Zero copyrighted audio; 100% crisp on LOW quality!
   */
  public playMassEntryBeat(
    fighter?: FighterConfig,
    durationSec = 2.0,
    mode: 'intro' | 'victory' = 'intro'
  ): boolean {
    this.stopIntroSong();
    if (this.muted) return false;
    this.ensureUnlocked();
    if (!this.ctx || !this.masterGain) return false;

    const ctx = this.ctx;
    const pat = resolveBeatPattern(fighter);
    const dur = Math.max(1.5, Math.min(4.0, durationSec));
    const now = ctx.currentTime + 0.01;
    const pitchMult = mode === 'victory' ? 1.122 : 1.0; // celebratory +2 semitone lift on victory
    this.duckBgm(dur);

    // Master bus for this mass beat: 120Hz Low-Shelf Bass Boost + Light Compressor + clean fade-out
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(mode === 'victory' ? 0.72 : 0.9, now);
    bus.gain.setValueAtTime(mode === 'victory' ? 0.72 : 0.9, now + Math.max(0.4, dur - 0.24));
    bus.gain.linearRampToValueAtTime(0.0001, now + dur);

    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 120;
    lowShelf.gain.value = Math.max(8, Math.min(18, fighter?.audioFx?.bassBoostDb ?? pat.bassBoostDb));

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 4.2;

    bus.connect(lowShelf);
    lowShelf.connect(comp);
    comp.connect(this.masterGain);
    this.introBusGain = bus;

    const scheduled: AudioScheduledSourceNode[] = [];
    const totalSteps = 16;
    const stepDur = dur / totalSteps;

    for (let i = 0; i < totalSteps; i++) {
      const t = now + i * stepDur;

      // 1) Heavy Sub-Bass 808 / Dhol Kick
      if (pat.kick[i]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        const punch = i === pat.dropAtStep ? 1.32 : 1.0;
        osc.frequency.setValueAtTime(pat.subFreqStart * punch, t);
        osc.frequency.exponentialRampToValueAtTime(pat.subFreqEnd, t + Math.min(0.18, stepDur * 1.45));
        g.gain.setValueAtTime(i === pat.dropAtStep ? 0.85 : 0.62, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + Math.min(0.22, stepDur * 1.65));
        osc.connect(g);
        g.connect(bus);
        osc.start(t);
        osc.stop(t + 0.24);
        scheduled.push(osc);
      }

      // 2) Punchy South Indian Dappu Skin Hit (sharp high-tension slap + resonant pitch bend)
      if (pat.dappu[i]) {
        const dOsc = ctx.createOscillator();
        const dGain = ctx.createGain();
        dOsc.type = 'triangle';
        const base = (i % 4 === 2 ? 440 : 340) * (mode === 'victory' ? 1.08 : 1.0);
        dOsc.frequency.setValueAtTime(base, t);
        dOsc.frequency.exponentialRampToValueAtTime(145, t + 0.068);
        dGain.gain.setValueAtTime(0.36, t);
        dGain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
        dOsc.connect(dGain);
        dGain.connect(bus);
        dOsc.start(t);
        dOsc.stop(t + 0.085);
        scheduled.push(dOsc);

        if (this.noiseBuffer) {
          const slap = ctx.createBufferSource();
          slap.buffer = this.noiseBuffer;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 2350;
          bp.Q.value = 2.0;
          const sg = ctx.createGain();
          sg.gain.setValueAtTime(0.26, t);
          sg.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
          slap.connect(bp);
          bp.connect(sg);
          sg.connect(bus);
          slap.start(t, (i * 0.03) % 0.2, 0.05);
          scheduled.push(slap);
        }
      }

      // 3) Crisp Teenmar Metallic Rim / Tasha Accent
      if (pat.teenmar[i] && this.noiseBuffer) {
        const rim = ctx.createBufferSource();
        rim.buffer = this.noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 4200;
        const rg = ctx.createGain();
        rg.gain.setValueAtTime(i % 2 === 0 ? 0.16 : 0.11, t);
        rg.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
        rim.connect(hp);
        hp.connect(rg);
        rg.connect(bus);
        rim.start(t, (i * 0.025) % 0.2, 0.04);
        scheduled.push(rim);
      }

      // 4) Tailored Electric / Nadaswaram Mass Synth Riff
      const freq = pat.notes[i];
      if (freq > 0) {
        const osc = ctx.createOscillator();
        const filt = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = pat.wave;
        osc.frequency.setValueAtTime(freq * pitchMult, t);
        osc.frequency.linearRampToValueAtTime(freq * pitchMult * 1.018, t + stepDur * 0.85);
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(1600 + i * 110, t);
        filt.Q.value = 3.2;
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.24, t + 0.014);
        g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.25);
        osc.connect(filt);
        filt.connect(g);
        g.connect(bus);
        osc.start(t);
        osc.stop(t + stepDur * 1.32);
        scheduled.push(osc);
      }
    }

    // 5) Electric Synth Riser Sweeping into the Climax Drop
    const dropTime = now + pat.dropAtStep * stepDur;
    const riser = ctx.createOscillator();
    const riserFilt = ctx.createBiquadFilter();
    const riserGain = ctx.createGain();
    riser.type = 'sawtooth';
    riser.frequency.setValueAtTime(110 * pitchMult, now);
    riser.frequency.exponentialRampToValueAtTime(660 * pitchMult, dropTime);
    riserFilt.type = 'bandpass';
    riserFilt.frequency.setValueAtTime(420, now);
    riserFilt.frequency.exponentialRampToValueAtTime(2800, dropTime);
    riserFilt.Q.value = 2.4;
    riserGain.gain.setValueAtTime(0.02, now);
    riserGain.gain.linearRampToValueAtTime(0.18, dropTime - 0.04);
    riserGain.gain.exponentialRampToValueAtTime(0.001, dropTime + 0.14);
    riser.connect(riserFilt);
    riserFilt.connect(riserGain);
    riserGain.connect(bus);
    riser.start(now);
    riser.stop(dropTime + 0.16);
    scheduled.push(riser);

    // 6) Signature High-Voltage Thunder Crackle at the Climax Drop
    if (this.noiseBuffer) {
      const crackle = ctx.createBufferSource();
      crackle.buffer = this.noiseBuffer;
      const cFilt = ctx.createBiquadFilter();
      cFilt.type = 'bandpass';
      cFilt.frequency.setValueAtTime(3400, dropTime);
      cFilt.frequency.exponentialRampToValueAtTime(950, dropTime + 0.34);
      cFilt.Q.value = 1.5;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.32, dropTime);
      cg.gain.exponentialRampToValueAtTime(0.001, dropTime + 0.36);
      crackle.connect(cFilt);
      cFilt.connect(cg);
      cg.connect(bus);
      crackle.start(dropTime, 0.04, 0.38);
      scheduled.push(crackle);
    }

    this.introScheduledNodes = scheduled;
    this.introFadeTimer = window.setTimeout(() => {
      if (this.introBusGain === bus) {
        this.introBusGain = null;
        this.introScheduledNodes = [];
      }
    }, (dur + 0.15) * 1000);
    return true;
  }

  /**
   * Plays either the fighter's uploaded custom intro MP3/WAV (if configured in /dev-admin)
   * OR their unique synthesized 2-second South Indian mass entry beat!
   */
  public async playFighterEntryTrack(
    fighter: FighterConfig | undefined,
    maxSec?: number
  ): Promise<boolean> {
    if (this.muted) return false;
    const dur = Math.max(1.5, Math.min(10, maxSec ?? fighter?.introSongDurationSec ?? 2));
    if (fighter?.introSongUrl) {
      const ok = await this.playIntroSong(fighter.introSongUrl, dur, fighter.audioFx);
      if (ok) return true;
    }
    return this.playMassEntryBeat(fighter, Math.min(dur, 2.2), 'intro');
  }

  /** Plays celebratory 2-second victory mass beat (custom MP3 if set, else bright victory beat synth). */
  public async playFighterVictoryTrack(fighter: FighterConfig | undefined): Promise<boolean> {
    if (this.muted) return false;
    if (fighter?.introSongUrl) {
      const ok = await this.playIntroSong(fighter.introSongUrl, 2.0, fighter.audioFx);
      if (ok) return true;
    }
    return this.playMassEntryBeat(fighter, 2.0, 'victory');
  }

  /**
   * Plays a character's uploaded custom intro song (default 2s, configurable 2-10s) with fade-out.
   * Respects per-fighter audio FX (120Hz bass boost, compressor, echo, reverb, distortion, volume).
   */
  public async playIntroSong(
    url: string,
    maxSec = 2,
    fxOverride?: Partial<AudioFxSettings>
  ): Promise<boolean> {
    this.stopIntroSong();
    if (this.muted || !url) return false;
    this.ensureUnlocked();
    if (!this.ctx || !this.masterGain) return false;
    try {
      if (!this.audioCache.has(url)) await this.preloadClip(url);
      const buffer = this.audioCache.get(url);
      if (!buffer) return false;
      const fx: AudioFxSettings = { ...DEFAULT_AUDIO_FX, ...(fxOverride || {}) };
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;

      const fadeGain = this.ctx.createGain();
      const now = this.ctx.currentTime;
      const dur = Math.max(1.5, Math.min(15, maxSec));
      this.duckBgm(dur);
      fadeGain.gain.setValueAtTime(0.92, now);
      fadeGain.gain.setValueAtTime(0.92, now + Math.max(0.4, dur - 0.35));
      fadeGain.gain.linearRampToValueAtTime(0.001, now + dur);

      this.connectFxChain(src, fx, fadeGain, true);
      fadeGain.connect(this.masterGain);
      src.start(now);
      src.stop(now + dur + 0.05);
      this.introSource = src;
      this.introBusGain = fadeGain;
      this.introFadeTimer = window.setTimeout(() => {
        if (this.introSource === src) {
          this.introSource = null;
          this.introBusGain = null;
        }
      }, (dur + 0.1) * 1000);
      return true;
    } catch {
      return false;
    }
  }

  /** Deep thunderclap sub-bass rumble + crackling snap for Thunder Shot specials & KO */
  public playThunderclap() {
    if (this.muted) return;
    this.ensureUnlocked();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.playNoiseBurst(0.28, 3400, 0.42);
    this.playElectricZap(0.55);
    const sub = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    sub.type = 'sawtooth';
    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(180, now);
    lpf.frequency.exponentialRampToValueAtTime(42, now + 1.15);
    sub.frequency.setValueAtTime(76, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 1.15);
    g.gain.setValueAtTime(0.62, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    sub.connect(lpf);
    lpf.connect(g);
    g.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 1.3);
  }

  public async playSpecialEffectSfx(fighter: FighterConfig | undefined) {
    if (this.muted) return;
    this.playThunderclap();
    if (fighter?.specialSfxUrl) {
      await this.playVoiceUrl(fighter.specialSfxUrl, fighter.audioFx, 'sfx');
    } else {
      this.playSpecialSurge();
    }
  }

  public async playTtsPreview(
    text: string,
    gender: Gender,
    pitch?: number,
    fx?: Partial<AudioFxSettings>
  ): Promise<{ ok?: boolean; audioUrl?: string; provider?: string }> {
    this.ensureUnlocked();
    try {
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, gender }),
      });
      const data = (await resp.json()) as { audioUrl?: string; provider?: string };
      if (data.audioUrl) {
        const ok = await this.playVoiceUrl(data.audioUrl, fx);
        if (ok) return data;
      }
      this.speakFallback(text, gender, pitch);
      return data;
    } catch {
      this.speakFallback(text, gender, pitch);
      return { ok: true, provider: 'client_webspeech_fallback' };
    }
  }

  public playHit(heavy = false) {
    if (this.muted) return;
    this.ensureUnlocked();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = heavy ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(heavy ? 185 : 220, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 36 : 58, now + (heavy ? 0.22 : 0.12));
    g.gain.setValueAtTime(heavy ? 0.52 : 0.34, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.24 : 0.13));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);

    this.playNoiseBurst(heavy ? 0.16 : 0.08, heavy ? 1900 : 2800, heavy ? 0.35 : 0.22);
    if (heavy) this.playElectricZap(0.18);
  }

  public playBlock() {
    if (this.muted) return;
    this.ensureUnlocked();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.1);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playDash() {
    if (this.muted) return;
    this.ensureUnlocked();
    this.playNoiseBurst(0.14, 1400, 0.16);
    this.playElectricZap(0.09);
  }

  public playElectricZap(dur = 0.2) {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + dur);
    mod.type = 'square';
    mod.frequency.value = 55;
    modGain.gain.value = 420;
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    mod.connect(modGain);
    modGain.connect(osc.frequency);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    mod.start(now);
    osc.stop(now + dur + 0.02);
    mod.stop(now + dur + 0.02);
  }

  public playSpecialSurge() {
    if (this.muted) return;
    this.ensureUnlocked();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.45);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.68);
    this.playElectricZap(0.45);
  }

  public playKO() {
    if (this.muted) return;
    this.ensureUnlocked();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const sub = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.95);
    g.gain.setValueAtTime(0.75, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    sub.connect(g);
    g.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 1.1);
    this.playNoiseBurst(0.45, 900, 0.36);
    this.playElectricZap(0.55);
  }

  private playNoiseBurst(duration: number, freq: number, level: number) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(level, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random() * 0.15, duration);
  }

  public startBgm() {
    this.ensureUnlocked();
    if (this.bgmTimer !== null) return;
    const stepMs = (60 / 132 / 4) * 1000;
    const kick = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 0];
    const tasha = [0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1];
    const bass = [73.42, 0, 0, 73.42, 82.41, 0, 73.42, 0, 98.0, 0, 87.31, 0, 82.41, 0, 73.42, 0];

    this.bgmTimer = window.setInterval(() => {
      if (this.muted || !this.ctx || !this.bgmGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const idx = this.bgmStep % 16;

      if (kick[idx]) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(118, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
        g.gain.setValueAtTime(0.42, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        osc.connect(g);
        g.connect(this.bgmGain);
        osc.start(now);
        osc.stop(now + 0.14);
      }

      if (tasha[idx]) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(idx % 4 === 2 ? 520 : 390, now);
        osc.frequency.exponentialRampToValueAtTime(190, now + 0.055);
        g.gain.setValueAtTime(0.18, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.connect(g);
        g.connect(this.bgmGain);
        osc.start(now);
        osc.stop(now + 0.065);
      }

      if (bass[idx] > 0) {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = bass[idx];
        filter.type = 'lowpass';
        filter.frequency.value = 460;
        g.gain.setValueAtTime(0.16, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(filter);
        filter.connect(g);
        g.connect(this.bgmGain);
        osc.start(now);
        osc.stop(now + 0.2);
      }
      this.bgmStep += 1;
    }, stepMs);
  }

  public stopBgm() {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}

export const audioEngine = new AudioEngine();

// Automatically unlock Web Audio API on the very first user gesture (iOS Safari + Android Chrome)
if (typeof window !== 'undefined') {
  const unlockOnce = () => {
    audioEngine.ensureUnlocked();
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('touchstart', unlockOnce);
    window.removeEventListener('keydown', unlockOnce);
  };
  window.addEventListener('pointerdown', unlockOnce, { passive: true });
  window.addEventListener('touchstart', unlockOnce, { passive: true });
  window.addEventListener('keydown', unlockOnce, { passive: true });
}
