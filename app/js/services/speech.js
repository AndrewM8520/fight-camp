// Reads Russian aloud with the device's own voices. The chosen voice is saved per device,
// because the phone and the laptop have different ones.
const VOICE_KEY = 'fc_ru_voice';
const synth = window.speechSynthesis;

export function russianVoices() {
  if (!synth) return [];
  return synth.getVoices()
    .filter(v => v.lang?.toLowerCase().startsWith('ru'))
    .sort((a, b) => score(b) - score(a));
}

// Enhanced and neural voices sound far better than the basic ones
function score(v) {
  const name = v.name.toLowerCase();
  let points = 0;
  if (/premium/.test(name)) points += 50;
  if (/enhanced|улучшенн/.test(name)) points += 40;
  if (/natural|neural|online/.test(name)) points += 35;
  if (/google/.test(name)) points += 25;
  if (/compact|eloquence/.test(name)) points -= 20;
  if (/milena|милена/.test(name)) points += 5;
  return points;
}

export function savedVoice() {
  const uri = localStorage.getItem(VOICE_KEY);
  return russianVoices().some(v => v.voiceURI === uri) ? uri : '';
}

export function chooseVoice(uri) {
  if (uri) localStorage.setItem(VOICE_KEY, uri); else localStorage.removeItem(VOICE_KEY);
}

export function speak(text) {
  if (!synth || !text) return;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'ru-RU';
  utterance.rate = 0.85;
  const voices = russianVoices();
  const voice = voices.find(v => v.voiceURI === savedVoice()) || voices[0];
  if (voice) utterance.voice = voice;
  synth.speak(utterance);
}

// Voices load late, especially in Chrome and Safari
export function onVoices(fn) { synth?.addEventListener?.('voiceschanged', fn); }
