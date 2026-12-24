// Adding, changing and deleting log entries. Every one of those is a swap: some entries out,
// some in. The undo is the same swap the other way round.
import { data } from '../services/store.js';
import { sortLogs, deepEqual } from '../core/merge.js';
import { movePortions } from '../core/nutrition.js';
import { commit } from './app.js';

const WITH_BLOCKS = ['lifts', 'mt', 'cardio'];

export const doneBlocks = iso => data.blockDone?.[iso] || [];

export function setBlock(name, iso, done) {
  if (doneBlocks(iso).includes(name) === done) return;
  const others = doneBlocks(iso).filter(n => n !== name);
  data.blockDone = { ...data.blockDone, [iso]: done ? [...others, name] : others };
}

export const loggedFor = (name, iso) => WITH_BLOCKS.flatMap(list => (data[list] || []).filter(e => e.block === name && e.date === iso));

// By value, not identity: a sync swaps every entry for a copy, even between a tap and its undo
export function without(entries, gone) {
  let left = entries || [];
  for (const entry of gone) {
    const at = left.findIndex(x => deepEqual(x, entry));
    if (at >= 0) left = left.toSpliced(at, 1);
  }
  return left;
}

// Weigh-ins are kept oldest first, everything else newest first. Sorting is by date only, so
// the end they're added to decides the order within a day.
function swap(list, out, into) {
  const kept = without(data[list], out);
  data[list] = list === 'weights' ? [...kept, ...into] : [...into, ...kept];
  sortLogs(data);
  if (list !== 'food') return;
  for (const entry of out) data.meals = movePortions(data.meals, entry, 1);
  for (const entry of into) data.meals = movePortions(data.meals, entry, -1);
}

// A planned block is ticked while something is logged for it. also and undoAlso are for
// anything else that belongs to the same tap.
export function swapEntries(list, out, into, { message = '', also, undoAlso } = {}) {
  const blocks = new Map([...out, ...into].filter(e => e.block).map(e => [`${e.date}|${e.block}`, { name: e.block, iso: e.date, was: doneBlocks(e.date).includes(e.block) }]));
  commit(() => {
    swap(list, out, into);
    for (const { name, iso } of blocks.values()) setBlock(name, iso, loggedFor(name, iso).length > 0);
    also?.();
  }, {
    message,
    undo: () => {
      swap(list, into, out);
      for (const { name, iso, was } of blocks.values()) setBlock(name, iso, was);
      undoAlso?.();
    },
  });
}
