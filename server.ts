import app, { memoryStore, ensureDatabaseHydrated } from './api/app.js';
import path from 'path';
import express from 'express';
import { createServer as createViteServer } from 'vite';

const PORT = 3000;

async function startServer() {
  // Hydrate initial store from Supabase when credentials are configured
  ensureDatabaseHydrated()
    .then((hydrated) => {
      if (hydrated) {
        console.log('Supabase state initialized & hydrated.');
      }
    })
    .catch((err) => {
      console.warn('Supabase boot hydration notice:', err?.message);
    });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export default app;
