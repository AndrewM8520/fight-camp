// Runs every ten minutes on the published site and sends whatever is due.
// More often would use up more of Netlify's free monthly allowance.
import { liveAlerts } from '../live-alerts.mjs';

export default async () => {
  const sent = await liveAlerts().sendDue();
  if (sent) console.log(`Sent ${sent}`);
};

export const config = { schedule: '*/10 * * * *' };
