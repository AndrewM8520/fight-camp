import test from 'node:test';
import assert from 'node:assert/strict';
import { html } from '../../app/js/lib/dom.js';

test('anything typed into the app is text, never markup', () => {
  const name = '<img src=x onerror="alert(1)">';
  assert.equal(String(html`<b title="${name}">${name}</b>`), '<b title="&lt;img src=x onerror=&quot;alert(1)&quot;&gt;">&lt;img src=x onerror=&quot;alert(1)&quot;&gt;</b>');
  assert.equal(String(html`${[1, 2].map(n => html`<i>${n}</i>`)}${null}${false}${0}`), '<i>1</i><i>2</i>0');
});
