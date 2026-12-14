import { demoRouter } from './routes/demo.js';
import { publishingRouter } from "./routes/publishing.js";

import { contentRouter } from "./routes/content.js";

import express from 'express';
import cors from 'cors';
import { allowedOrigins } from './config/env.js';
import { authRouter, requireSession } from './routes/auth.js';
import { healthRouter } from './routes/health.js';
import { notFound, handleError } from './middleware/errors.js';

export const app = express();
const origins = allowedOrigins();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  if (process.env.NODE_ENV === 'production') res.set('Strict-Transport-Security', 'max-age=31536000');
  const origin = req.get('Origin');
  if (origin && !origins.includes(origin)) return res.status(403).json({ error: 'Origin not allowed.' });
  next();
});
app.use(cors({ origin: origins, methods: ['GET', 'POST', 'PATCH'], allowedHeaders: ['Content-Type', 'Authorization'] }));
app.use(express.json({ limit: '128kb', inflate: false }));
app.use('/api', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api', requireSession);
app.use('/api', (req, res, next) => res.locals.demo ? demoRouter(req, res, next) : next());
app.use('/api', contentRouter);
app.use("/api", publishingRouter);

app.use(notFound);
app.use(handleError);
