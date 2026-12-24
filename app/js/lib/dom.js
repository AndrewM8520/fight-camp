export const $ = id => document.getElementById(id);

class SafeHTML { constructor(text) { this.text = text; } toString() { return this.text; } }

export function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// html`<b>${name}</b>` escapes every value unless it's itself html`...`, so nothing typed
// into a log can become markup. Arrays are joined; null, undefined and false disappear.
export function html(strings, ...values) {
  const render = v => {
    if (v instanceof SafeHTML) return v.text;
    if (Array.isArray(v)) return v.map(render).join('');
    return v === null || v === undefined || v === false ? '' : escapeHTML(v);
  };
  return new SafeHTML(strings.reduce((out, s, i) => out + render(values[i - 1]) + s));
}

export function show(target, content) {
  const el = typeof target === 'string' ? $(target) : target;
  if (el) el.innerHTML = content instanceof SafeHTML ? content.text : escapeHTML(content);
  return el;
}

// Sets an attribute only if there's a value: html`<option ${attr('selected', isMine)}>`
export const attr = (name, on) => (on ? new SafeHTML(name) : '');

export function append(target, content) {
  const el = typeof target === 'string' ? $(target) : target;
  el.insertAdjacentHTML('beforeend', content.text);
  return el.lastElementChild;
}

export function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
