// A stand-in for Netlify Blobs that keeps everything in a Map
export function fakeBlobs() {
  const blobs = new Map();
  return {
    blobs,
    store: {
      get: async key => (blobs.has(key) ? JSON.parse(blobs.get(key)) : null),
      setJSON: async (key, value, { onlyIfNew } = {}) => { if (!onlyIfNew || !blobs.has(key)) blobs.set(key, JSON.stringify(value)); },
      delete: async key => { blobs.delete(key); },
      list: async ({ prefix }) => ({ blobs: [...blobs.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })) }),
    },
  };
}
