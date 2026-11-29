// audio.js — every sound in GRAVITY LAB is synthesised live with WebAudio:
// thuds for impacts, creaks for overloaded joints, a boom for bombs and a
// little arpeggio for a win. No audio files, no network.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastThud = 0;
  }

  unlock() {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  tone(freq, dur, type, vol, slideTo) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    gain.gain.setValueAtTime(vol || 0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noise(dur, vol, filterFreq) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq || 900;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol || 0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(t);
  }

  click() { this.tone(660, 0.06, 'square', 0.05); }

  thud(speed) {
    const now = performance.now();
    if (now - this.lastThud < 70) return; // don't machine-gun the speaker
    this.lastThud = now;
    const v = Math.min(0.3, speed / 2400);
    this.tone(90 + Math.random() * 40, 0.14, 'sine', v, 45);
    this.noise(0.08, v * 0.7, 500);
  }

  creak() {
    // a stressed joint groans
    this.tone(180 + Math.random() * 60, 0.22, 'sawtooth', 0.045, 120);
  }

  snap() {
    this.noise(0.16, 0.28, 2400);
    this.tone(320, 0.1, 'square', 0.08, 90);
  }

  boom() {
    this.noise(0.7, 0.5, 300);
    this.tone(70, 0.6, 'sine', 0.4, 28);
    this.tone(140, 0.25, 'square', 0.12, 40);
  }

  pop() {
    this.tone(520, 0.09, 'sine', 0.14, 900);
  }

  win() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => {
      setTimeout(() => this.tone(f, 0.32, 'triangle', 0.16), i * 120);
    });
  }

  lose() {
    this.tone(330, 0.3, 'triangle', 0.12, 220);
    setTimeout(() => this.tone(220, 0.45, 'triangle', 0.12, 147), 180);
  }
}
