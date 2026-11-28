// The sound: every noise, thump and chime is synthesized here with the Web Audio API. There are no
// audio files, nothing is fetched, and the context is only started by a real click or key press.
export class SoundBoard {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.noise = null;
    this.lastMineTick = 0;
  }

  /** Start or resume the audio context. Browsers only allow this from a user gesture. */
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.ratio.value = 4;
      this.master.connect(compressor);
      compressor.connect(this.ctx.destination);
      this.noise = this.buildNoise();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  buildNoise() {
    const length = this.ctx.sampleRate * 1.2;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = last * 0.32 + white * 0.68;
      data[i] = last;
    }
    return buffer;
  }

  get live() {
    return this.ctx !== null && this.master !== null && !this.muted;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** A filtered noise burst: the body of footsteps, digging and debris. */
  burst({ duration = 0.14, frequency = 900, q = 1.1, gain = 0.3, type = 'bandpass', sweep = 0 }) {
    if (!this.live) return;
    const t = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    source.playbackRate.value = 0.8 + Math.random() * 0.4;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, t);
    if (sweep !== 0) filter.frequency.exponentialRampToValueAtTime(Math.max(80, frequency + sweep), t + duration);
    filter.Q.value = q;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(filter);
    filter.connect(env);
    env.connect(this.master);
    source.start(t);
    source.stop(t + duration + 0.02);
  }

  /** A single synthesized note, optionally gliding to another pitch. */
  tone({ frequency = 440, duration = 0.16, type = 'sine', gain = 0.2, glide = 0, delay = 0 }) {
    if (!this.live) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, t);
    if (glide !== 0) osc.frequency.exponentialRampToValueAtTime(Math.max(30, glide), t + duration);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(env);
    env.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  }

  /** A pick hitting a block: bright for soil, dull for stone. */
  mine(pitch = 1) {
    this.burst({ duration: 0.09, frequency: 1100 * pitch, q: 1.6, gain: 0.16 });
    this.tone({ frequency: 190 * pitch, duration: 0.05, type: 'square', gain: 0.03 });
  }

  /** The block gives way. */
  breakBlock(soft = false) {
    this.burst({ duration: soft ? 0.2 : 0.28, frequency: soft ? 700 : 1500, q: 0.8, gain: 0.3, sweep: -900 });
    this.tone({ frequency: soft ? 120 : 210, duration: 0.12, type: 'triangle', gain: 0.09, glide: 60 });
  }

  place() {
    this.burst({ duration: 0.11, frequency: 480, q: 1.4, gain: 0.24 });
    this.tone({ frequency: 150, duration: 0.09, type: 'triangle', gain: 0.12, glide: 90 });
  }

  step() {
    this.burst({ duration: 0.07, frequency: 620 + Math.random() * 240, q: 0.9, gain: 0.055 });
  }

  gem() {
    const base = 880;
    [1, 1.26, 1.5].forEach((ratio, i) => this.tone({ frequency: base * ratio, duration: 0.22, type: 'triangle', gain: 0.14, delay: i * 0.055 }));
    this.tone({ frequency: 1760, duration: 0.3, type: 'sine', gain: 0.06, delay: 0.02 });
  }

  anchorSet() {
    this.tone({ frequency: 220, duration: 0.9, type: 'sine', gain: 0.18, glide: 330 });
    this.tone({ frequency: 330, duration: 1.1, type: 'triangle', gain: 0.09, glide: 495 });
    this.burst({ duration: 0.35, frequency: 300, q: 0.6, gain: 0.16, sweep: 400 });
  }

  /** A block breaking off the rim: a low crumble, quiet unless it is near. */
  crumble(volume = 1) {
    const now = this.ctx ? this.ctx.currentTime : 0;
    if (now - this.lastMineTick < 0.05) return;
    this.lastMineTick = now;
    this.burst({ duration: 0.3, frequency: 320, q: 0.7, gain: 0.12 * volume, sweep: -160 });
  }

  /** The body drops into the void. */
  fall() {
    this.tone({ frequency: 620, duration: 0.85, type: 'sine', gain: 0.2, glide: 70 });
    this.burst({ duration: 1.0, frequency: 900, q: 0.6, gain: 0.13, sweep: -700 });
  }

  damage() {
    this.tone({ frequency: 180, duration: 0.3, type: 'sawtooth', gain: 0.12, glide: 80 });
    this.burst({ duration: 0.25, frequency: 240, q: 0.7, gain: 0.2, sweep: -120 });
  }

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => {
      this.tone({ frequency: f, duration: 0.5, type: 'triangle', gain: 0.16, delay: i * 0.13 });
      this.tone({ frequency: f / 2, duration: 0.6, type: 'sine', gain: 0.07, delay: i * 0.13 });
    });
  }

  lose() {
    const notes = [392, 329.63, 261.63, 196];
    notes.forEach((f, i) => this.tone({ frequency: f, duration: 0.7, type: 'triangle', gain: 0.16, delay: i * 0.19, glide: f * 0.92 }));
    this.burst({ duration: 1.2, frequency: 240, q: 0.5, gain: 0.14, sweep: -170 });
  }

  click() {
    this.tone({ frequency: 660, duration: 0.06, type: 'square', gain: 0.05 });
  }
}
