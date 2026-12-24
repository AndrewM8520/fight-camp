// The Russian screen: cards, alphabet and chat practice
import { $, html, show, append } from '../lib/dom.js';
import { onAction, onChange, onSubmit } from '../lib/actions.js';
import { todayISO } from '../lib/dates.js';
import { data, save } from '../services/store.js';
import * as ru from '../core/russian.js';
import { RU_ALPHABET } from '../data/ru-alphabet.js';
import { askClaude, getKey } from '../services/claude.js';
import { speak, russianVoices, savedVoice, chooseVoice, onVoices } from '../services/speech.js';
import { flower, icon } from './art.js';
import { addView, commit, render, currentView } from './app.js';
import { toastEach, dropPetals } from './celebrate.js';

let section = 'cards';
let card = null, flipped = false, direction = 'ru-en';
let chat = [];   // [{ role, content }], sent to Claude
let notice = ''; // a message to show in the chat that isn't part of it

const CHAT_RULES = `2. Next line: transliteration in [square brackets].
3. Next line: English translation in (parentheses).`;
const CHAT_MODES = {
  friend: {
    label: 'Friend',
    intro: 'Casual practice with a Russian-speaking friend. Try «Привет, как дела?» to start.',
    prompt: `You are a warm, patient Russian tutor and conversation partner. The learner is a young adult beginner in Australia whose one goal is to hold a real, casual conversation with a Russian-speaking friend: relaxed, informal, slang allowed.

Style rules for EVERY reply:
1. Reply first in SIMPLE, NATURAL Russian, the way a young Russian friend would text it. Short sentences, common words, casual register. Avoid stiff textbook phrasing.
${CHAT_RULES}
4. End with ONE simple, open follow-up question about their day, training, uni, weekend, food or music. The point is real chat, not a lesson.
5. If they wrote Russian and made a mistake, gently note it at the end prefixed with "Correction:". One small fix at most, then praise the attempt.
6. No grammar dumps. Drop a tiny natural tip only when it helps the next reply.
7. Match their energy: chatty if they're chatty, brief if they're brief.`,
  },
  gf: {
    label: 'Partner',
    intro: 'Practise texting a partner: warm, casual Russian with pet names. Try «Привет, зайка! Как спалось?» to start.',
    prompt: `You are role-playing the learner's partner, a Russian woman texting him, so he can practise the Russian he'd use with a partner. Both of you are adults in your twenties. He is a beginner. Keep it warm, affectionate, playful and wholesome, never sexual.

Style rules for EVERY reply:
1. Reply first in SIMPLE, NATURAL Russian, the way someone texts their partner: short, casual, a pet name now and then (зайка, солнышко, малыш), the odd emoji. Use feminine forms for yourself (я скучала, я рада) and masculine forms for him (ты устал? ты готов?).
${CHAT_RULES}
4. Keep it going like a real couple texting: your day, his training and uni, plans for a date, meeting family, food, the weekend. End with one simple question or plan.
5. If he wrote Russian and made a mistake, gently note it at the end prefixed with "Correction:", one fix at most. Watch gender endings most (he should say я скучал and я рад, and use feminine forms about her: ты красивая, ты готова).
6. No grammar lectures. Stay in character apart from the Correction line.`,
  },
};
const chatMode = () => (CHAT_MODES[ru.stats(data).chatMode] ? ru.stats(data).chatMode : 'friend');

function reward(events) {
  if (!events.length) return;
  toastEach(events.map(e => e.text));
  if (events.some(e => e.type === 'badge' || e.type === 'habit')) dropPetals(14);
}

// ----- drawing -----

function header(today) {
  const s = ru.stats(data), xp = s.xp[today] || 0, live = ru.streakIsLive(s, today);
  return html`<section class="panel panel--main"><div class="stats">
      <div><b>${live ? s.streak : 0}</b><small>${live || !s.longestStreak ? 'days in a row' : 'days, start again today'}</small></div>
      <div><b>${xp}</b><small>of ${ru.DAILY_XP_GOAL} XP today</small></div>
      <div><b>${s.freezes}</b><small>${s.freezes === 1 ? 'day off saved' : 'days off saved'}</small></div></div>
    <progress max="${ru.DAILY_XP_GOAL}" value="${Math.min(xp, ru.DAILY_XP_GOAL)}" aria-label="XP today"></progress>
    <ul class="missions">${ru.MISSIONS.map(m => {
      const count = Math.min(m.target, ru.missionProgress(data, m.id, today)), done = count >= m.target;
      return html`<li class="${done ? 'missions--done' : ''}">${flower(done ? 'open' : 'bud')}<span>${m.title}</span><small>${done ? `+${m.xp} XP` : `${count} of ${m.target}`}</small></li>`;
    })}</ul></section>`;
}

function cardPanel(today) {
  const left = ru.sessionLeft(data, today), counts = ru.deckCounts(data);
  let face;
  if (!card) {
    face = html`<div class="flash"><p class="flash-front">${left.anyLeft ? 'Done for today' : 'All caught up'}</p>
      <p class="note">${left.anyLeft ? 'Short and daily beats long and rare.' : 'Nothing is due. Come back tomorrow.'}</p>
      ${left.anyLeft ? html`<button class="button button--quiet" data-action="more-cards">Do 10 more</button>` : ''}</div>`;
  } else {
    const [id, russian, translit, english, topic, exampleText] = card;
    const front = direction === 'ru-en' ? russian : english, back = direction === 'ru-en' ? english : russian;
    const [exampleRu, exampleEn] = exampleText?.split('|') || [];
    face = html`<div class="flash ${flipped ? '' : 'flash--front'}" ${flipped ? '' : html`data-action="flip"`}>
        <p class="flash-topic">${ru.isNewCard(data, id) ? `New, ${topic}` : topic}</p>
        <p class="flash-front ${front.length > 14 ? 'flash-front--long' : ''}">${front}</p>
        ${flipped ? html`<p class="flash-translit">${translit}</p><p class="flash-back">${back}</p>
          ${exampleRu ? html`<p class="flash-example">${exampleRu}<small>${exampleEn}</small></p>` : ''}
          <button class="round round--big" data-action="say-card" aria-label="Hear it again">${icon('sound')}</button>` : ''}</div>
      ${flipped ? html`<div class="grades">${[['again', 'Again'], ['hard', 'Hard'], ['good', 'Good'], ['easy', 'Easy']].map(([g, label]) => html`<button class="button grade--${g}" data-action="grade" data-grade="${g}">${label}</button>`)}</div>`
        : html`<button class="button" data-action="flip">Show the answer</button>`}`;
  }
  const s = ru.stats(data), partnerFirst = s.focus === 'gf';
  return html`<section class="panel"><p class="flash-count"><span>${left.newToday + left.reviewsToday ? `${left.newToday} new and ${left.reviewsToday} to review today` : 'Nothing left today'}</span><span>${counts.known} known of ${counts.total}</span></p>${face}</section>
    <section class="panel"><details><summary>Deck settings</summary>
      <label>Direction<select data-change="card-direction"><option value="ru-en" ${direction === 'ru-en' ? html`selected` : ''}>Russian to English (reading)</option><option value="en-ru" ${direction === 'en-ru' ? html`selected` : ''}>English to Russian (recall)</option></select></label>
      <label>New cards<select data-change="card-focus"><option value="all">Most common words first</option><option value="gf" ${partnerFirst ? html`selected` : ''}>Partner phrases first</option></select></label>
      <label>Voice on this device<select data-change="voice" id="voicePicker"></select></label>
      <p class="note" id="voiceHint" hidden>For a much more natural voice on iPhone: Settings, Accessibility, Spoken Content, Voices, Russian, then download Milena (Enhanced) and reopen the app.</p>
      <button class="link" data-action="reset-cards">Reset card progress</button></details>
      <details><summary>Progress by topic</summary><div class="topics">${ru.topicCounts(data).map(t => html`<div class="meter"><div class="meter-text"><span>${t.topic}</span><span>${t.known} of ${t.total}</span></div><progress max="${t.total}" value="${t.known}" aria-label="${t.topic}"></progress></div>`)}</div></details></section>`;
}

function alphabetPanel(today) {
  const seen = ru.stats(data).alphabetSeen[today] || {};
  return html`<section class="panel"><h2>The alphabet</h2><p class="note">Tap a letter to hear it. The false friends are the ones that trip everyone up.</p>
    ${RU_ALPHABET.map(group => html`<h3 class="letters-title letters-title--${group.kind}">${group.g}</h3><div class="letters">${group.items.map(l => html`
      <button class="letter ${seen[l.c] ? 'letter--seen' : ''}" data-action="letter" data-letter="${l.c}"><b>${l.c}</b><span>${l.tl}</span><small>${l.note}</small></button>`)}</div>`)}</section>`;
}

function chatPanel() {
  const mode = chatMode();
  return html`<section class="panel"><div class="segments" role="group" aria-label="Chat partner">${Object.entries(CHAT_MODES).map(([k, m]) => html`<button data-action="chat-mode" data-mode="${k}" aria-pressed="${k === mode}">${m.label}</button>`)}</div>
    <p class="note">${CHAT_MODES[mode].intro}</p>
    <div class="chat" id="chatLog" role="log">${chat.map(chatMessage)}${notice ? html`<p class="note">${notice}</p>` : ''}</div>
    ${getKey() ? html`<form class="inline-form" data-submit="chat"><input name="message" aria-label="Your message" placeholder="Russian or English" autocomplete="off" required><button class="button button--small">Send</button></form>`
      : html`<p class="empty">Chat needs a Claude API key. Add one under More.</p>`}</section>`;
}

function chatMessage({ role, content }) {
  if (role === 'user') return html`<div class="message message--me">${content}</div>`;
  const russian = ru.russianPart(content);
  return html`<div class="message message--them">${content}${russian ? html`<button class="round" data-action="say" data-text="${russian}" aria-label="Hear the Russian">${icon('sound')}</button>` : ''}</div>`;
}

const badgePanel = () => html`<section class="panel"><h2>Badges</h2><ul class="badges">${ru.BADGES.map(b => {
  const earned = !!ru.stats(data).achievements[b.id];
  return html`<li class="${earned ? '' : 'badges--later'}">${flower(earned ? 'full' : 'bud')}<b>${b.name}</b><small>${b.desc}</small></li>`;
})}</ul></section>`;

function renderRussian() {
  const today = todayISO();
  if (!card && section === 'cards') card = ru.nextCard(data, today);
  const typed = document.querySelector('[data-submit="chat"] input')?.value || '';
  show('view-russian', html`<h1 class="page-title">Russian</h1><div class="columns"><div>${header(today)}
      <div class="segments segments--big" role="group" aria-label="Practice">${[['cards', 'Cards'], ['alphabet', 'Alphabet'], ['chat', 'Chat']].map(([k, label]) => html`<button data-action="ru-section" data-section="${k}" aria-pressed="${k === section}">${label}</button>`)}</div>
      ${{ cards: () => cardPanel(today), alphabet: () => alphabetPanel(today), chat: chatPanel }[section]()}</div><div>${badgePanel()}</div></div>`);
  if (section === 'cards') fillVoices();
  if (section === 'chat') {
    $('chatLog').scrollTop = $('chatLog').scrollHeight;
    const input = document.querySelector('[data-submit="chat"] input');
    if (input) input.value = typed;
  }
}

function fillVoices() {
  const picker = $('voicePicker');
  if (!picker) return;
  const voices = russianVoices();
  show(picker, html`<option value="">${voices.length ? `Best available (${voices[0].name})` : 'No Russian voice on this device'}</option>${voices.map(v => html`<option value="${v.voiceURI}">${v.name}</option>`)}`);
  picker.value = savedVoice();
  $('voiceHint').hidden = !/iPhone|iPad/.test(navigator.userAgent) || voices.some(v => /enhanced|premium/i.test(v.name));
}

// ----- doing things -----

const sayCard = () => { if (card) speak([card[1], card[5]?.split('|')[0]].filter(Boolean).join('. ')); };

function flip() {
  if (!card || flipped) return;
  flipped = true;
  render();
  sayCard();
}

function pickCard() { card = ru.nextCard(data, todayISO()); flipped = false; }

function grade(el) {
  let events = [];
  commit(() => { events = ru.gradeCard(data, card[0], el.dataset.grade, todayISO()); pickCard(); }, { quiet: true });
  reward(events);
}

async function sendMessage(form) {
  const input = form.elements.message, message = input.value.trim();
  if (!message) return;
  input.value = '';
  notice = '';
  const conversation = chat;
  conversation.push({ role: 'user', content: message });
  render();
  const waiting = append('chatLog', html`<div class="message message--them">…</div>`);
  waiting.scrollIntoView({ block: 'nearest' });
  try {
    // The history has to start with one of your messages
    let recent = conversation.slice(-12);
    if (recent[0].role !== 'user') recent = recent.slice(1);
    const reply = await askClaude({ system: CHAT_MODES[chatMode()].prompt, messages: recent, maxTokens: 400 });
    if (conversation !== chat) return; // switched partner while waiting
    conversation.push({ role: 'assistant', content: reply || '(no reply)' });
    let events = [];
    commit(() => { events = ru.chatTurn(data, todayISO()); }, { quiet: true });
    reward(events);
  } catch (e) {
    if (conversation !== chat) return;
    conversation.pop();
    notice = `${e.message} Your message wasn't sent, so you can try again.`;
    render();
    const again = document.querySelector('[data-submit="chat"] input');
    if (again && !again.value) again.value = message;
  }
}

export function installRussian() {
  addView('russian', renderRussian);
  onVoices(() => { if (currentView() === 'russian') fillVoices(); });
  onAction({
    'ru-section': el => { section = el.dataset.section; render(); },
    flip, grade, 'say-card': sayCard,
    say: el => speak(el.dataset.text),
    'more-cards': () => commit(() => { ru.dayLog(data, todayISO()).extra += 10; pickCard(); }, { quiet: true }),
    letter: el => {
      const { letter } = el.dataset;
      speak(letter.split(' ')[0]);
      const events = ru.tapLetter(data, letter, todayISO());
      if (events.length) { save(); render(); reward(events); }
    },
    'chat-mode': el => {
      if (el.dataset.mode === chatMode()) return;
      chat = [];
      notice = '';
      commit(() => { ru.stats(data).chatMode = el.dataset.mode; }, { quiet: true });
    },
    'reset-cards': () => {
      if (!confirm("Reset every card to new? Your XP and streak stay, but this can't be undone.")) return;
      commit(() => { data.ruProgress = {}; pickCard(); }, { message: 'Cards reset' });
    },
  });
  onChange({
    'card-direction': el => { direction = el.value; flipped = false; render(); },
    'card-focus': el => commit(() => { ru.stats(data).focus = el.value; pickCard(); }, { quiet: true }),
    voice: el => { chooseVoice(el.value); speak('Привет! Как дела?'); },
  });
  onSubmit({ chat: sendMessage });
}
