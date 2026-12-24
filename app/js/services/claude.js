// Calls Claude straight from the browser with your own API key. There's no server to hide
// a key behind, which is fine for a one-person app but not for one you'd share.
import { data, save } from './store.js';

const KEY_STORAGE = 'andrew_anthropic_key_v1';
const MODEL = 'claude-haiku-5-5';

// Kept on this device and in the synced data, so the phone and laptop share one key
export function getKey() {
  const local = localStorage.getItem(KEY_STORAGE);
  if (local) return local;
  if (data.anthropicKey) localStorage.setItem(KEY_STORAGE, data.anthropicKey);
  return data.anthropicKey || null;
}

export function setKey(key) {
  if (!key.startsWith('sk-ant-')) throw new Error('A key starts with sk-ant-');
  localStorage.setItem(KEY_STORAGE, key);
  data.anthropicKey = key;
  save();
}

export function clearKey() {
  localStorage.removeItem(KEY_STORAGE);
  delete data.anthropicKey;
  save();
}

export async function askClaude({ system, messages, maxTokens = 600 }) {
  const key = getKey();
  if (!key) throw new Error('Add your Anthropic API key first, under More');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, messages }),
  });
  if (!res.ok) {
    if (res.status === 401) throw new Error('Your API key was refused. Check it under More.');
    if (res.status === 429 || res.status === 529) throw new Error('Claude is busy. Try again in a minute.');
    const detail = await res.json().catch(() => null);
    throw new Error(detail?.error?.message || `Claude returned an error (${res.status})`);
  }
  const body = await res.json();
  return (body.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim();
}
