// Lantern Deep — tiny synthesized sound effects, no audio files.
// The AudioContext is created lazily on the first user gesture so browsers
// never block us, and every cue is a short oscillator blip with an envelope.

let context = null;
let muted = false;
let masterGain = null;

export function ensureAudio() {
  if (context) {
    if (context.state === "suspended") context.resume();
    return context;
  }
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  context = new Ctor();
  masterGain = context.createGain();
  masterGain.gain.value = 0.5;
  masterGain.connect(context.destination);
  return context;
}

export function setMuted(value) {
  muted = Boolean(value);
  return muted;
}

export function isMuted() {
  return muted;
}

export function toggleMuted() {
  muted = !muted;
  return muted;
}

function tone({ frequency, endFrequency, duration, type = "sine", volume = 0.25, delay = 0 }) {
  if (muted) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  if (endFrequency) {
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), start + duration);
  }
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(masterGain);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.05);
}

export function playStep() {
  // Soft, slightly varied footfall so holding a key does not drone.
  tone({ frequency: 150 + Math.random() * 40, endFrequency: 90, duration: 0.07, type: "triangle", volume: 0.08 });
}

export function playBump() {
  tone({ frequency: 110, endFrequency: 70, duration: 0.1, type: "square", volume: 0.07 });
}

export function playShard() {
  tone({ frequency: 880, duration: 0.16, volume: 0.22 });
  tone({ frequency: 1318, duration: 0.22, volume: 0.2, delay: 0.08 });
  tone({ frequency: 1760, duration: 0.3, volume: 0.14, delay: 0.16 });
}

export function playUnlock() {
  tone({ frequency: 523, duration: 0.18, type: "triangle", volume: 0.22 });
  tone({ frequency: 659, duration: 0.18, type: "triangle", volume: 0.22, delay: 0.1 });
  tone({ frequency: 784, duration: 0.34, type: "triangle", volume: 0.24, delay: 0.2 });
}

export function playHurt() {
  tone({ frequency: 320, endFrequency: 90, duration: 0.32, type: "sawtooth", volume: 0.2 });
  tone({ frequency: 160, endFrequency: 60, duration: 0.36, type: "square", volume: 0.12, delay: 0.03 });
}

export function playPortal() {
  tone({ frequency: 392, endFrequency: 1568, duration: 0.55, type: "sine", volume: 0.22 });
  tone({ frequency: 587, endFrequency: 2349, duration: 0.55, type: "triangle", volume: 0.12, delay: 0.06 });
}

export function playWin() {
  const notes = [523, 659, 784, 1046, 1318];
  notes.forEach((frequency, index) => {
    tone({ frequency, duration: 0.34, type: "triangle", volume: 0.22, delay: index * 0.11 });
  });
}

export function playLose() {
  const notes = [392, 330, 262, 196];
  notes.forEach((frequency, index) => {
    tone({ frequency, duration: 0.34, type: "triangle", volume: 0.2, delay: index * 0.16 });
  });
}

export function playHint() {
  tone({ frequency: 1046, duration: 0.14, volume: 0.14 });
  tone({ frequency: 1568, duration: 0.2, volume: 0.1, delay: 0.07 });
}
