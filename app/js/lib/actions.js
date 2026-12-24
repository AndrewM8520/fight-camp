// Elements say what they do with data attributes and one listener finds the handler:
//   <button data-action="log-weight">   <select data-change="voice">   <form data-submit="meal">
//   <input data-input="find-technique"> for something that reacts while you type
// Inline onclick="" would need a looser content security policy.
const handlers = { action: new Map(), change: new Map(), input: new Map(), submit: new Map() };

function on(kind, map) { for (const [name, fn] of Object.entries(map)) handlers[kind].set(name, fn); }
export const onAction = map => on('action', map);
export const onChange = map => on('change', map);
export const onInput = map => on('input', map);
export const onSubmit = map => on('submit', map);

function dispatch(kind, e) {
  const el = e.target.closest?.(`[data-${kind}]`);
  const handler = el && handlers[kind].get(el.dataset[kind]);
  if (!handler) return false;
  handler(el, e);
  return true;
}

export function listen(root = document) {
  root.addEventListener('click', e => dispatch('action', e));
  root.addEventListener('change', e => dispatch('change', e));
  root.addEventListener('input', e => dispatch('input', e));
  root.addEventListener('submit', e => { e.preventDefault(); dispatch('submit', e); });
  // SVG flowers with role="button" need the keys a real button gets for free
  root.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[role="button"][data-action]') && dispatch('action', e)) e.preventDefault();
  });
}
