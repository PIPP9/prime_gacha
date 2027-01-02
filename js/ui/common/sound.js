// 효과음. 파일 없이 브라우저가 직접 소리를 만듭니다.
const SCALE = [0, 2, 4, 7, 9]; // 장5음계
const hz = (n) => 440 * 2 ** ((n - 69) / 12);

export class Sound {
  constructor(on = true, volume = 0.6) { this.on = on; this.volume = volume; }

  /** 첫 손길이 닿은 뒤에야 소리를 낼 수 있습니다. */
  wake() {
    if (!this.on) return false;
    if (!this.ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      const ac = (this.ac = new AC());
      this.out = ac.createGain();
      this.out.gain.value = this.volume;
      const comp = ac.createDynamicsCompressor();
      this.out.connect(comp).connect(ac.destination);
      const len = ac.sampleRate * 2.2;
      const ir = ac.createBuffer(2, len, ac.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2; }
      const rev = ac.createConvolver();
      rev.buffer = ir;
      this.wet = ac.createGain();
      this.wet.gain.value = 0.32;
      this.wet.connect(rev).connect(this.out);
      const nb = (this.noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate));
      const nd = nb.getChannelData(0);
      for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    }
    if (this.ac.state === 'suspended') this.ac.resume();
    return true;
  }

  set(on, volume = this.volume) { this.on = on; this.volume = volume; if (this.out) this.out.gain.value = on ? volume : 0; }

  tone(note, { t = 0, dur = 0.4, gain = 0.12, type = 'sine', to, attack = 0.004, detune = 0, pan = 0 } = {}) {
    if (!this.wake()) return;
    const { ac } = this;
    const at = ac.currentTime + t;
    const o = ac.createOscillator();
    o.type = type;
    o.detune.value = detune;
    o.frequency.setValueAtTime(hz(note), at);
    if (to !== undefined) o.frequency.exponentialRampToValueAtTime(hz(to), at + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    const p = ac.createStereoPanner();
    p.pan.value = pan;
    o.connect(g).connect(p);
    p.connect(this.out);
    p.connect(this.wet);
    o.start(at);
    o.stop(at + dur + 0.05);
  }

  hiss({ t = 0, dur = 0.4, gain = 0.1, from = 800, to = 6000, q = 1.2, attack = 0.02 } = {}) {
    if (!this.wake()) return;
    const { ac } = this;
    const at = ac.currentTime + t;
    const s = ac.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = ac.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(to, at + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    s.connect(f).connect(g);
    g.connect(this.out);
    g.connect(this.wet);
    s.start(at);
    s.stop(at + dur + 0.05);
  }

  glass(note, o = {}) { this.tone(note, { dur: 0.9, gain: 0.09, ...o }); this.tone(note + 19, { dur: 0.35, gain: 0.025, ...o }); this.tone(note + 31, { dur: 0.16, gain: 0.014, ...o }); }

  tap() { this.tone(88, { dur: 0.07, gain: 0.045, type: 'triangle' }); }
  move() { this.hiss({ dur: 0.28, gain: 0.035, from: 1800, to: 7000 }); this.tone(76, { dur: 0.12, gain: 0.03 }); }
  deny() { this.tone(57, { dur: 0.16, gain: 0.07, type: 'triangle' }); this.tone(56, { t: 0.09, dur: 0.2, gain: 0.07, type: 'triangle' }); }
  start() { this.hiss({ dur: 0.7, gain: 0.08, from: 300, to: 4200 }); this.tone(50, { dur: 0.9, gain: 0.16, to: 62 }); }
  sieve(k) { const n = 62 + 12 * Math.floor(k / 5) + SCALE[k % 5]; this.glass(n, { pan: k % 2 ? 0.35 : -0.35, gain: 0.08 }); this.hiss({ dur: 0.35, gain: 0.05, from: 5200, to: 900 }); }
  rise(ms) { const s = ms / 1000; this.tone(50, { dur: s, gain: 0.10, to: 81, type: 'sawtooth', attack: s * 0.7 }); this.hiss({ dur: s, gain: 0.10, from: 400, to: 9000, attack: s * 0.85 }); }
  step(g) { [0, 7, 12].forEach((d, i) => this.glass(62 + SCALE[g % 5] + 12 * Math.floor(g / 5) + d, { t: i * 0.025, gain: 0.07 + g * 0.008 })); this.tone(38, { dur: 0.3, gain: 0.18, to: 33 }); }
  burst(g) { this.hiss({ dur: 1.1 + g * 0.15, gain: 0.22, from: 7000, to: 300, attack: 0.003 }); this.tone(45, { dur: 0.9, gain: 0.3, to: 24 }); for (let i = 0; i < 7 + g * 2; i++) this.glass(86 + SCALE[i % 5] + 12 * (i % 2), { t: 0.02 + i * 0.045, gain: 0.03, pan: Math.sin(i * 2.1) * 0.8 }); }
  reveal(g) { const C = [[62, 69], [62, 69, 74], [62, 69, 74, 78], [62, 69, 74, 78, 81], [62, 66, 69, 73, 78, 81, 85], [50, 62, 66, 69, 73, 76, 78, 81, 85, 90], [38, 50, 57, 62, 66, 69, 73, 76, 80, 81, 85, 88, 90, 97]][g]; C.forEach((n, i) => this.glass(n, { t: i * 0.055, dur: 1.6 + g * 0.35, gain: 0.07 })); }
  /** 무한: 오르는 음이 처음 음으로 돌아와 끝없이 이어지는 듯한 소리 */
  endless() { [62, 69, 74, 81, 86, 93].forEach((n, i) => { this.glass(n, { t: i * 0.11, dur: 1.5, gain: 0.05, pan: Math.sin((i / 6) * 6.283) }); this.tone(n - 24, { t: i * 0.11, dur: 1.2, gain: 0.05, to: n - 12 }); }); }
  flip(k, g) { this.glass(69 + SCALE[k % 5] + 12 * Math.floor(k / 5), { gain: 0.045 + g * 0.01, dur: 0.5 }); }
  coin() { [74, 81, 86].forEach((n, i) => this.glass(n, { t: i * 0.06, gain: 0.06 })); }
}
