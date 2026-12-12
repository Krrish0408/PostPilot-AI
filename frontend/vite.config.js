import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

if (process.env.VERCEL) {
  const base = process.env.VITE_API_BASE_URL;
  const url = URL.canParse(base) && new URL(base);
  if (!url || url.protocol !== 'https:' || url.username || url.password ||
      url.search || url.hash || url.pathname.replace(/\/$/, '') !== '/api') {
    throw new Error('Set VITE_API_BASE_URL to the public HTTPS API URL ending in /api.');
  }
}
export default defineConfig({ plugins: [react(), tailwind()] });
