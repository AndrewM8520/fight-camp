// /api/alerts: the app sends its list of alerts here. See netlify/alerts-core.mjs.
import { liveAlerts } from '../live-alerts.mjs';

export default req => liveAlerts().handle(req);

export const config = {
  path: '/api/alerts',
  method: ['GET', 'POST', 'DELETE'],
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 30 },
};
