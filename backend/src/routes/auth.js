import { createWorkspace } from './demo.js';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';

const lifetime = 60 * 60 * 1000;
const sessions = new Map();
const digest = value => createHash('sha256').update(value).digest();
export function hasDemoCredentials() {
  const { DEMO_USERNAME: user, DEMO_PASSWORD: password } = process.env;
  return Boolean(user?.trim() && user.length <= 128 && password?.length >= 16 && password.length <= 512);
}

export function requireSession(req, res, next) {
  const match = /^Bearer ([\w-]{43})$/.exec(req.get('Authorization') || '');
  const key = match && digest(match[1]).toString('hex');
  const session = sessions.get(key);
  const expiresAt = session?.expiresAt;
  if (!expiresAt || expiresAt <= Date.now()) {
    sessions.delete(key);
    return res.status(401).json({ error: 'Sign in to continue.' });
  }
  res.locals.demo = session.demo;
  res.locals.sessionKey = key;
  res.locals.expiresAt = expiresAt;
  next();
}

export const authRouter = Router();
// One shared demo account: a global budget is independent of proxy headers.
const limitLogin = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, keyGenerator: () => 'demo',
  skipSuccessfulRequests: true, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Try again later.' } });
authRouter.post('/login', limitLogin, (req, res) => {
  if (!hasDemoCredentials()) return res.status(503).json({ error: 'Demo login is not configured.' });
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || username.length > 128 || typeof password !== 'string' || password.length > 512) {
    return res.status(400).json({ error: 'Invalid login request.' });
  }
  const userOK = timingSafeEqual(digest(username), digest(process.env.DEMO_USERNAME));
  const passwordOK = timingSafeEqual(digest(password), digest(process.env.DEMO_PASSWORD));
  if (!userOK || !passwordOK) return res.status(401).json({ error: 'Invalid credentials.' });
  issueSession(res);
});

const limitDemo = rateLimit({ windowMs: 15 * 60_000, limit: 20, keyGenerator: () => 'public',
  message: { error: 'Demo capacity reached. Try again later.' } });
authRouter.post('/demo', limitDemo, (_req, res) => issueSession(res, createWorkspace()));

function issueSession(res, demo) {
  const now = Date.now();
  for (const [key, { expiresAt }] of sessions) if (expiresAt <= now) sessions.delete(key);
  if (sessions.size >= (demo ? 96 : 128)) return res.status(429).json({ error: 'Demo session capacity reached.' });
  const token = randomBytes(32).toString('base64url');
  const expiresAt = now + (demo ? 30 * 60_000 : lifetime);
  sessions.set(digest(token).toString('hex'), { expiresAt, demo });
  res.json({ token, expiresAt });
}
authRouter.get('/session', requireSession, (_req, res) => res.json({ expiresAt: res.locals.expiresAt }));
authRouter.post('/logout', requireSession, (_req, res) => {
  sessions.delete(res.locals.sessionKey);
  res.json({ signedOut: true });
});
