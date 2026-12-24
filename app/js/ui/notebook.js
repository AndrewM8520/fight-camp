// The technique notebook. Searching it also searches the notes on your class logs.
import { $, html, show, attr } from '../lib/dom.js';
import { onAction, onInput, onSubmit } from '../lib/actions.js';
import { formatShort } from '../lib/dates.js';
import { data } from '../services/store.js';
import { commit, openDialog, closeDialog } from './app.js';
import { icon } from './art.js';

export const TAGS = ['Punches', 'Kicks', 'Teeps', 'Knees', 'Elbows', 'Clinch', 'Defence', 'Combos', 'Footwork'];
const CLASSES_SHOWN = 6;
let query = '', tag = '', editing = null;

const matches = (...texts) => query.toLowerCase().split(/\s+/).every(word => texts.join(' ').toLowerCase().includes(word));

function results() {
  const found = (data.techniques || []).filter(t => (!tag || t.tag === tag) && matches(t.name, t.tag, t.note));
  const classes = tag ? [] : (data.mt || []).filter(s => s.notes && matches(s.notes)).slice(0, CLASSES_SHOWN);
  return html`${found.length ? html`<ul class="rows">${found.map(t => html`<li><button class="row-main" data-action="edit-technique" data-id="${t.id}"><b>${t.name}</b><small>${t.note}</small></button><span class="tag">${t.tag}</span></li>`)}</ul>`
    : html`<p class="empty">${query || tag ? 'Nothing here yet.' : 'Write down what your coach fixes while you still remember it.'}</p>`}
    ${classes.length ? html`<h3>From your class notes</h3><ul class="rows">${classes.map(s => html`<li><span>${s.notes}</span><time datetime="${s.date}">${formatShort(s.date)}</time></li>`)}</ul>` : ''}`;
}

export function notebookPanel() {
  const used = TAGS.filter(t => (data.techniques || []).some(x => x.tag === t));
  return html`<section class="panel"><div class="panel-head"><h2>Technique notes</h2><button class="button button--quiet button--small" data-action="new-technique">${icon('plus')}Add</button></div>
    <input type="search" data-input="find-technique" value="${query}" placeholder="Search your notes" aria-label="Search your notes">
    ${used.length > 1 ? html`<div class="chips" role="group" aria-label="Kind of technique">${used.map(t => html`<button class="chip" data-action="technique-tag" data-tag="${t}" aria-pressed="${t === tag}">${t}</button>`)}</div>` : ''}
    <div class="notebook" id="notebook">${results()}</div></section>`;
}

function openTechnique(technique = null) {
  editing = technique;
  $('techniqueTitle').textContent = technique ? 'Edit technique' : 'New technique';
  show('techniqueBody', html`<form id="techniqueForm" data-submit="technique">
    <label>Technique<input type="text" name="name" maxlength="60" placeholder="Switch kick" required value="${technique?.name || ''}"></label>
    <label>Kind<select name="tag">${TAGS.map(t => html`<option ${attr('selected', t === (technique?.tag || tag))}>${t}</option>`)}</select></label>
    <label>What to remember<textarea name="note" rows="5" placeholder="Small switch, hands stay up. Turn the hip over and land back in stance.">${technique?.note || ''}</textarea></label>
    <button class="button">Save</button>${technique ? html`<button type="button" class="link" data-action="delete-technique">Delete</button>` : ''}</form>`);
  closeDialog('log');
  openDialog('technique').scrollTop = 0;
}

const without = id => data.techniques.filter(t => t.id !== id);

function submitTechnique(form) {
  const old = editing, { name, tag: kind, note } = Object.fromEntries(new FormData(form));
  const saved = { id: 't' + Date.now(), ...old, name: name.trim(), tag: kind, note: note.trim() };
  closeDialog('technique');
  commit(() => { data.techniques = old ? data.techniques.map(t => (t.id === old.id ? saved : t)) : [saved, ...(data.techniques || [])]; }, {
    message: old ? 'Changes saved' : `${saved.name} saved`,
    undo: () => { data.techniques = old ? data.techniques.map(t => (t.id === old.id ? old : t)) : without(saved.id); },
  });
}

export function installNotebook() {
  onAction({
    'new-technique': () => openTechnique(),
    'edit-technique': el => openTechnique(data.techniques.find(t => t.id === el.dataset.id)),
    'technique-tag': el => {
      tag = el.dataset.tag === tag ? '' : el.dataset.tag;
      for (const chip of document.querySelectorAll('[data-action="technique-tag"]')) chip.setAttribute('aria-pressed', chip.dataset.tag === tag);
      show('notebook', results());
    },
    'delete-technique': () => {
      const gone = editing;
      closeDialog('technique');
      commit(() => { data.techniques = without(gone.id); }, { message: `${gone.name} deleted`, undo: () => { data.techniques = [gone, ...data.techniques]; } });
    },
  });
  onInput({ 'find-technique': el => { query = el.value.trim(); show('notebook', results()); } });
  onSubmit({ technique: submitTechnique });
}
