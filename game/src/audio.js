// FARLIGHT — A Prospector's Run
// audio.js — every sound synthesised with WebAudio, no files. The engine
// hum is a low oscillator whose gain follows thrust; the rest are short
// one-shot envelopes. Everything is guarded: in a headless screenshot run
// (or a browser that blocks audio) the context never exists and every call
// is a no-op. M toggles mute.

export function createAudio() {
  return {
    ctx: null,
    master: null,
    humOsc: null,
    humGain: null,
    muted: false,
    unlocked: false,
  };
}

export function unlockAudio(audio) {
  if (audio.unlocked) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audio.ctx = new Ctx();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = audio.muted ? 0 : 0.5;
    audio.master.connect(audio.ctx.destination);
    audio.humOsc = audio.ctx.createOscillator();
    audio.humOsc.type = 'sawtooth';
    audio.humOsc.frequency.value = 52;
    audio.humGain = audio.ctx.createGain();
    audio.humGain.gain.value = 0;
    const humFilter = audio.ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 220;
    audio.humOsc.connect(humFilter);
    humFilter.connect(audio.humGain);
    audio.humGain.connect(audio.master);
    audio.humOsc.start();
    audio.unlocked = true;
  } catch {
    audio.ctx = null;
  }
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.master && audio.ctx) {
    audio.master.gain.setTargetAtTime(muted ? 0 : 0.5, audio.ctx.currentTime, 0.05);
  }
}

// The engine hum follows thrust: louder and a touch higher under burn.
export function updateHum(audio, thrustMag) {
  if (!audio.ctx || !audio.humGain) return;
  const t = audio.ctx.currentTime;
  audio.humGain.gain.setTargetAtTime(thrustMag * 0.16, t, 0.08);
  audio.humOsc.frequency.setTargetAtTime(52 + thrustMag * 26, t, 0.1);
}

function tone(audio, freq, dur, type, vol, slideTo) {
  if (!audio.ctx || !audio.master) return;
  try {
    const t = audio.ctx.currentTime;
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(audio.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  } catch {
    // A failed blip is never worth breaking the game over.
  }
}

function noiseBurst(audio, dur, vol, lowFreq) {
  if (!audio.ctx || !audio.master) return;
  try {
    const t = audio.ctx.currentTime;
    const len = Math.floor(audio.ctx.sampleRate * dur);
    const buffer = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = audio.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowFreq || 400;
    const gain = audio.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(audio.master);
    src.start(t);
  } catch {
    // See above.
  }
}

// One name per game event; main.js drains world.sfx into this each frame.
export function playSound(audio, name) {
  if (!audio.ctx) return;
  switch (name) {
    case 'ping': tone(audio, 880, 0.5, 'sine', 0.25, 1760); break;
    case 'scanDone': tone(audio, 660, 0.18, 'sine', 0.25); setTimeout(() => tone(audio, 990, 0.25, 'sine', 0.22), 120); break;
    case 'blip': tone(audio, 1200, 0.09, 'square', 0.1, 900); break;
    case 'chime':
      tone(audio, 523, 0.35, 'sine', 0.22);
      setTimeout(() => tone(audio, 659, 0.35, 'sine', 0.22), 110);
      setTimeout(() => tone(audio, 784, 0.5, 'sine', 0.22), 220);
      break;
    case 'thud': noiseBurst(audio, 0.25, 0.5, 300); tone(audio, 90, 0.25, 'sine', 0.4, 45); break;
    case 'clunk': tone(audio, 180, 0.15, 'triangle', 0.35, 90); noiseBurst(audio, 0.1, 0.2, 800); break;
    case 'warn': tone(audio, 440, 0.2, 'square', 0.12); setTimeout(() => tone(audio, 440, 0.2, 'square', 0.12), 240); break;
    case 'win':
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(audio, f, 0.4, 'sine', 0.22), i * 140));
      break;
    case 'lose': tone(audio, 330, 0.7, 'sawtooth', 0.14, 110); break;
    default: break;
  }
}
