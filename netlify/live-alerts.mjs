// alerts-core.mjs connected to Netlify's storage and the real push services
import { getStore } from '@netlify/blobs';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { alertServer } from './alerts-core.mjs';

const KEEP_TRYING_FOR = 3 * 60 * 60; // seconds, for a phone that's off or out of signal
const push = {
  makeKeys: generateVAPIDKeys,
  send: ({ publicKey, privateKey }, device, message) => sendNotification(device, JSON.stringify(message), {
    // Apple and Google want an address for whoever runs the server. Netlify sets URL to the site's.
    vapidDetails: { subject: process.env.URL, publicKey, privateKey },
    TTL: KEEP_TRYING_FOR, urgency: 'high', timeout: 8000,
  }),
};

// The store has to be opened inside a request, so this runs once for each
export const liveAlerts = () => alertServer({ store: getStore({ name: 'alerts', consistency: 'strong' }), push });
