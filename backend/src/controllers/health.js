import { checkReadiness } from "../services/readiness.js";

export function getHealth(req, res) {
  res.json({ status: 'ok', message: 'PostPilot backend is running' });
}

let probe;
let refreshAt = 0;
export async function getReady(req, res) {
  const production = process.env.NODE_ENV === 'production';
  if (!production || !probe || Date.now() >= refreshAt) {
    refreshAt = Date.now() + 5000;
    probe = checkReadiness();
  }
  const checks = await probe;
  const ready = checks.database && checks.redis;
  res.set('Cache-Control', 'no-store').status(ready ? 200 : 503)
    .json({ status: ready ? 'ready' : 'unavailable', ...(production ? {} : { checks }) });
}
