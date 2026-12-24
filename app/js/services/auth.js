// Firebase email and password sign-in over its REST API, so there's no SDK to load.
// You sign in once per device. The refresh token stays on that device and is swapped for a
// one-hour token when needed; the Firestore rules then only let your account in.
import { data, saveLocal } from './store.js';

let refreshing = null;
const signedOutListeners = [];
export function onSignInNeeded(fn) { signedOutListeners.push(fn); }
const signInNeeded = () => signedOutListeners.forEach(fn => fn());

export const isSignedIn = () => !!data._auth?.refreshToken;

async function refreshToken(auth) {
  const res = await fetch(`https://securetoken.googleapis.com/v1/token?key=${data.firebaseConfig.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(auth.refreshToken),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || 'HTTP ' + res.status);
  data._auth = { ...auth, idToken: body.id_token, refreshToken: body.refresh_token, exp: Date.now() + Number(body.expires_in) * 1000 };
  saveLocal();
  return data._auth.idToken;
}

async function idToken() {
  const auth = data._auth;
  if (!auth?.refreshToken) return null;
  if (auth.idToken && auth.exp - 60000 > Date.now()) return auth.idToken;
  refreshing ||= refreshToken(auth).catch(e => {
    console.warn('Token refresh failed', e);
    // Revoked, or the password changed: sign in again. Anything else is likely offline.
    if (/TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_DISABLED|USER_NOT_FOUND/.test(e.message)) {
      data._auth = null;
      saveLocal();
      signInNeeded();
    }
    return null;
  }).finally(() => { refreshing = null; });
  return refreshing;
}

export async function authFetch(url, options = {}) {
  const token = await idToken();
  const headers = { ...options.headers };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(url, { ...options, headers });
  if ((res.status === 401 || res.status === 403) && !token) {
    signInNeeded();
    throw new Error('Sign in needed');
  }
  return res;
}

export async function signIn(email, password) {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${data.firebaseConfig.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const body = await res.json();
  if (!res.ok) {
    const code = body.error?.message || 'HTTP ' + res.status;
    if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/.test(code)) throw new Error('Wrong email or password');
    if (/OPERATION_NOT_ALLOWED|PASSWORD_LOGIN_DISABLED/.test(code)) throw new Error("Email and password sign-in isn't switched on in Firebase yet");
    if (/TOO_MANY_ATTEMPTS/.test(code)) throw new Error('Too many attempts. Try again in a few minutes.');
    throw new Error(code);
  }
  data._auth = { email: body.email, uid: body.localId, idToken: body.idToken, refreshToken: body.refreshToken, exp: Date.now() + Number(body.expiresIn) * 1000 };
  saveLocal();
}

export function signOut() {
  data._auth = null;
  saveLocal();
}
