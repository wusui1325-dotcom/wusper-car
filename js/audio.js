// audio.js — Procedural Web Audio Engine: RPM motor, tire screech, nitro, horn, SFX & 3-station synthwave radio

export const RADIO_STATIONS = [
  { id: 0, name: 'OFF', zh: '關閉', bpm: 0 },
  { id: 1, name: 'Nightdrive FM', zh: '夜航合成波', bpm: 118, bass: [55, 55, 65.4, 49], lead: [220, 261.6, 329.6, 293.7, 220, 196, 261.6, 246.9] },
  { id: 2, name: 'Tokyo Drift', zh: '東京甩尾節拍', bpm: 132, bass: [61.7, 61.7, 73.4, 55], lead: [246.9, 293.7, 370, 329.6, 293.7, 246.9, 220, 293.7] },
  { id: 3, name: 'Sunset Chill', zh: '海岸微風', bpm: 96, bass: [49, 55, 65.4, 58.3], lead: [196, 246.9, 293.7, 329.6, 293.7, 246.9, 220, 196] }
];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.sfxGain = null;
    this.bgmGain = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.screechGain = null;
    this.nitroGain = null;
    this.sfxVolume = 0.7;
    this.bgmVolume = 0.45;
    this.station = 1;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.running = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.sfxVolume;
    this.sfxGain.connect(this.ctx.destination);

    this.bgmGain = this.ctx.createGain();
    this.bgmGain.gain.value = this.bgmVolume;
    this.bgmGain.connect(this.ctx.destination);

    // Engine synth (dual detuned sawtooth + lowpass)
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 260;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0001;

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 55;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 110;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxGain);

    this.engineOsc1.start();
    this.engineOsc2.start();

    // Shared white noise buffer for tire screech & nitro jet
    const bufSize = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;

    // Tire screech bandpass noise
    const screechSrc = this.ctx.createBufferSource();
    screechSrc.buffer = noiseBuf;
    screechSrc.loop = true;
    const screechFilter = this.ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 1450;
    screechFilter.Q.value = 6;
    this.screechGain = this.ctx.createGain();
    this.screechGain.gain.value = 0.0001;
    screechSrc.connect(screechFilter);
    screechFilter.connect(this.screechGain);
    this.screechGain.connect(this.sfxGain);
    screechSrc.start();

    // Nitro thruster noise
    const nitroSrc = this.ctx.createBufferSource();
    nitroSrc.buffer = noiseBuf;
    nitroSrc.loop = true;
    const nitroFilter = this.ctx.createBiquadFilter();
    nitroFilter.type = 'bandpass';
    nitroFilter.frequency.value = 520;
    nitroFilter.Q.value = 1.2;
    this.nitroGain = this.ctx.createGain();
    this.nitroGain.gain.value = 0.0001;
    nitroSrc.connect(nitroFilter);
    nitroFilter.connect(this.nitroGain);
    this.nitroGain.connect(this.sfxGain);
    nitroSrc.start();

    this.startRadioLoop();
  }

  setVolumes(sfx, bgm) {
    this.sfxVolume = sfx;
    this.bgmVolume = bgm;
    if (this.sfxGain && this.ctx) this.sfxGain.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.05);
    if (this.bgmGain && this.ctx) this.bgmGain.gain.setTargetAtTime(bgm, this.ctx.currentTime, 0.05);
  }

  setStation(idx) {
    this.station = idx % RADIO_STATIONS.length;
    this.bgmStep = 0;
    this.startRadioLoop();
    return RADIO_STATIONS[this.station];
  }

  cycleStation() {
    return this.setStation((this.station + 1) % RADIO_STATIONS.length);
  }

  startRadioLoop() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    const st = RADIO_STATIONS[this.station];
    if (!st || st.bpm === 0) return;
    const stepMs = (60 / st.bpm / 2) * 1000; // eighth notes
    this.bgmTimer = setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.bgmVolume <= 0.01) return;
      this.playRadioStep(st, this.bgmStep++);
    }, stepMs);
  }

  playRadioStep(st, step) {
    const now = this.ctx.currentTime;
    const bar = Math.floor(step / 8) % st.bass.length;
    const bassFreq = st.bass[bar];

    // Driving synth bass on every 8th note
    const bOsc = this.ctx.createOscillator();
    const bFilter = this.ctx.createBiquadFilter();
    const bGain = this.ctx.createGain();
    bOsc.type = 'sawtooth';
    bOsc.frequency.setValueAtTime(bassFreq * (step % 2 === 0 ? 1 : 2), now);
    bFilter.type = 'lowpass';
    bFilter.frequency.setValueAtTime(520, now);
    bFilter.frequency.exponentialRampToValueAtTime(140, now + 0.16);
    bGain.gain.setValueAtTime(0.14, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    bOsc.connect(bFilter);
    bFilter.connect(bGain);
    bGain.connect(this.bgmGain);
    bOsc.start(now);
    bOsc.stop(now + 0.19);

    // Kick drum on beats 0, 2, 4, 6
    if (step % 2 === 0) {
      const kOsc = this.ctx.createOscillator();
      const kGain = this.ctx.createGain();
      kOsc.type = 'sine';
      kOsc.frequency.setValueAtTime(125, now);
      kOsc.frequency.exponentialRampToValueAtTime(36, now + 0.12);
      kGain.gain.setValueAtTime(0.24, now);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      kOsc.connect(kGain);
      kGain.connect(this.bgmGain);
      kOsc.start(now);
      kOsc.stop(now + 0.15);
    }

    // Arp / Lead melody
    if (step % 2 === 0 || step % 4 === 3) {
      const note = st.lead[step % st.lead.length];
      const lOsc = this.ctx.createOscillator();
      const lGain = this.ctx.createGain();
      lOsc.type = 'triangle';
      lOsc.frequency.setValueAtTime(note, now);
      lGain.gain.setValueAtTime(0.075, now);
      lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      lOsc.connect(lGain);
      lGain.connect(this.bgmGain);
      lOsc.start(now);
      lOsc.stop(now + 0.23);
    }
  }

  updateDriving(speedRatio, rpmRatio, isDrifting, isNitro, active) {
    if (!this.ctx || !this.engineGain) return;
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.1);
      this.screechGain.gain.setTargetAtTime(0.0001, now, 0.08);
      this.nitroGain.gain.setTargetAtTime(0.0001, now, 0.08);
      return;
    }
    const baseFreq = 48 + rpmRatio * 135 + (isNitro ? 35 : 0);
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.99, now, 0.04);
    this.engineFilter.frequency.setTargetAtTime(220 + rpmRatio * 900 + speedRatio * 400, now, 0.05);
    this.engineGain.gain.setTargetAtTime(0.065 + speedRatio * 0.055, now, 0.06);

    this.screechGain.gain.setTargetAtTime(isDrifting && speedRatio > 0.22 ? 0.095 : 0.0001, now, 0.06);
    this.nitroGain.gain.setTargetAtTime(isNitro ? 0.14 : 0.0001, now, 0.05);
  }

  playTone(freq, dur, type = 'sine', vol = 0.16, slideTo = null) {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  playCoin() {
    this.playTone(880, 0.09, 'sine', 0.15, 1320);
    setTimeout(() => this.playTone(1320, 0.13, 'triangle', 0.12, 1760), 55);
  }

  playNearMiss(combo = 1) {
    const base = 520 + Math.min(combo, 10) * 55;
    this.playTone(base, 0.12, 'triangle', 0.18, base * 1.35);
  }

  playCheckpoint() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.16, 'triangle', 0.16), i * 65);
    });
  }

  playCrash() {
    this.playTone(130, 0.35, 'sawtooth', 0.28, 32);
    this.playTone(85, 0.42, 'square', 0.22, 24);
  }

  playHorn() {
    if (!this.ctx || !this.sfxGain) return;
    this.playTone(392, 0.28, 'sawtooth', 0.12);
    this.playTone(493.88, 0.28, 'sawtooth', 0.12);
  }

  playClick() {
    this.playTone(620, 0.05, 'sine', 0.08, 780);
  }
}
