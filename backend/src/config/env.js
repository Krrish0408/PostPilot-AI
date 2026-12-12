import 'dotenv/config';

export function serverPort(env = process.env) {
  const port = Number(env.PORT ?? (env.NODE_ENV === 'production' ? undefined : 5001));
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Set a valid PORT.');
  return port;
}

export function allowedOrigins(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const fallback = production ? '' : (env.CLIENT_URL || 'http://localhost:5173') + ',http://localhost:4173';
  const origins = (env.CORS_ORIGINS ?? fallback).split(',').map(s => s.trim()).filter(Boolean);
  if (!origins.length || origins.some(origin => {
    if (!URL.canParse(origin)) return true;
    const url = new URL(origin);
    return url.origin !== origin || origin.includes('*') ||
      !(url.protocol === 'https:' || (!production && url.protocol === 'http:'));
  })) throw new Error('Set CORS_ORIGINS to exact allowed frontend origins (HTTPS in production).');
  return origins;
}

export function checkServiceConfig() {
  if (process.env.NODE_ENV === 'production' && (!process.env.DATABASE_URL || !process.env.REDIS_URL)) {
    throw new Error('Production requires DATABASE_URL and REDIS_URL.');
  }
}
