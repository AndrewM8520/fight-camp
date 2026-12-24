// The Practice screen: the Muay Thai tools and Russian, one at a time
import { html, show } from '../lib/dom.js';
import { onAction } from '../lib/actions.js';
import { addView, render } from './app.js';
import { timerPanel } from './timer.js';
import { notebookPanel } from './notebook.js';
import { russianPanels, russianDrawn } from './russian.js';

const SIDE_KEY = 'fc_practice'; // whichever you used last on this device
let side = localStorage.getItem(SIDE_KEY) === 'russian' ? 'russian' : 'mt';

function renderPractice() {
  const keep = side === 'russian' && russianDrawn.before();
  show('view-practice', html`<div class="page-head"><h1 class="page-title">Practice</h1>
      <div class="segments segments--big" role="group" aria-label="What to practise">${[['mt', 'Muay Thai'], ['russian', 'Russian']].map(([k, label]) => html`<button data-action="practice" data-side="${k}" aria-pressed="${k === side}">${label}</button>`)}</div></div>
    <div class="columns">${side === 'mt' ? html`<div>${timerPanel()}</div><div>${notebookPanel()}</div>` : russianPanels()}</div>`);
  if (side === 'russian') russianDrawn.after(keep);
}

export function installPractice() {
  addView('practice', renderPractice);
  onAction({ practice: el => { side = el.dataset.side; localStorage.setItem(SIDE_KEY, side); render(); } });
}
