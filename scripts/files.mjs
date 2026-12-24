// The files the app is made of, as paths inside app/
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const APP_DIR = fileURLToPath(new URL('../app/', import.meta.url));

export function appFiles() {
  return readdirSync(APP_DIR, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => `${entry.parentPath}/${entry.name}`.replaceAll('\\', '/').slice(APP_DIR.replaceAll('\\', '/').length).replace(/^\/+/, ''))
    .sort();
}
