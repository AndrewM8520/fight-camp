// The timer's sounds, made on the spot so there are no files to load. iPhones keep web audio
// quiet while the phone is on silent unless the page asks to play like a music app, and
// asking pauses whatever music is on. So that's a setting, off to begin with.
let audio = null;
export const canOverrideSilent = 'audioSession' in navigator;

export function wakeSound(loud) {
  if (canOverrideSilent) navigator.audioSession.type = loud ? 'playback' : 'ambient';
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  audio ||= new AudioContext();
  audio.resume();
}

export function sleepSound() { audio?.suspend(); }

function note(frequency, start, length, volume, type = 'sine') {
  const tone = audio.createOscillator(), gain = audio.createGain(), at = audio.currentTime + start;
  tone.type = type;
  tone.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  tone.connect(gain).connect(audio.destination);
  tone.start(at);
  tone.stop(at + length);
}

// A ring bell is a few clashing notes that die away
const bell = start => { for (const [f, v] of [[830, 0.5], [1245, 0.3], [2090, 0.2], [2790, 0.12]]) note(f, start, 1.3, v); };
const SOUNDS = {
  count: () => note(620, 0, 0.12, 0.35),
  start: () => bell(0),
  warning: () => [0, 0.18, 0.36].forEach(t => note(1500, t, 0.07, 0.4, 'square')),
  end: () => [0, 0.35].forEach(bell),
  finish: () => [0, 0.35, 0.7].forEach(bell),
};
const BUZZ = { start: 400, warning: [80, 80, 80], end: [400, 150, 400], finish: [400, 150, 400, 150, 800] };

export function playCue(name) {
  if (BUZZ[name]) navigator.vibrate?.(BUZZ[name]);
  if (audio?.state === 'running') SOUNDS[name]();
}
