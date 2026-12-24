// Enough of Firebase to sync two browsers against: one account, a document store that
// enforces the same "only if nobody wrote since" conditions, and the locked rules
export function fakeFirestore() {
  const docs = new Map();
  const cloud = { docs, online: true, requests: [], beforeWrite: null, main: () => JSON.parse(docs.get('users/andrew')?.fields.data.stringValue ?? 'null') };
  let clock = 0;
  const reply = (route, status, json) => route.fulfill({ status, json, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });

  cloud.attach = async context => {
    await context.route(/identitytoolkit|securetoken/, route => {
      if (!cloud.online) return route.abort();
      if (route.request().method() === 'OPTIONS') return reply(route, 200, {});
      if (route.request().url().includes('securetoken')) return reply(route, 200, { id_token: 'good', refresh_token: 'refresh', expires_in: '3600' });
      const { password } = route.request().postDataJSON();
      return password === 'right'
        ? reply(route, 200, { email: 'me@example.com', localId: 'uid1', idToken: 'good', refreshToken: 'refresh', expiresIn: '3600' })
        : reply(route, 400, { error: { message: 'INVALID_LOGIN_CREDENTIALS' } });
    });
    await context.route('https://firestore.googleapis.com/**', async route => {
      const request = route.request(), url = new URL(request.url()), method = request.method();
      if (!cloud.online) return route.abort();
      if (method === 'OPTIONS') return reply(route, 200, {});
      const path = decodeURIComponent(url.pathname).split('/documents/')[1];
      cloud.requests.push(`${method} ${path}`);
      if ((await request.allHeaders()).authorization !== 'Bearer good') return reply(route, 403, { error: { status: 'PERMISSION_DENIED' } });
      if (method === 'GET') return docs.has(path) ? reply(route, 200, docs.get(path)) : reply(route, 404, {});
      if (method === 'DELETE') { docs.delete(path); return reply(route, 200, {}); }
      if (path === 'users/andrew') { const hook = cloud.beforeWrite; cloud.beforeWrite = null; hook?.(); }
      const current = docs.get(path), at = url.searchParams.get('currentDocument.updateTime');
      if (url.searchParams.get('currentDocument.exists') === 'false' && current) return reply(route, 409, { error: { status: 'ALREADY_EXISTS' } });
      if (at && current?.updateTime !== at) return reply(route, 400, { error: { status: 'FAILED_PRECONDITION' } });
      docs.set(path, { ...request.postDataJSON(), updateTime: new Date(Date.UTC(2026, 0, 1, 0, 0, clock++)).toISOString() });
      return reply(route, 200, docs.get(path));
    });
  };
  // What another device would have written
  cloud.write = change => {
    const main = cloud.main();
    change(main);
    docs.set('users/andrew', { fields: { data: { stringValue: JSON.stringify(main) }, updatedAt: { timestampValue: new Date().toISOString() } }, updateTime: new Date(Date.UTC(2026, 0, 1, 0, 0, clock++)).toISOString() });
  };
  return cloud;
}
