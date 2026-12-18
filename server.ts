import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { initDatabase, UPLOAD_PATHS } from './server/db.ts';
import { attachAuth, verifyCsrfForCookieMutations } from './server/auth.ts';
import { createApiRouter } from './server/routes.ts';
import { startAutoSyncScheduler } from './server/sync.ts';

async function startServer() {
  initDatabase();
  startAutoSyncScheduler();

  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Serve public site media uploads (logos, category/product/QR images)
  app.use('/uploads/site', express.static(UPLOAD_PATHS.site, { maxAge: '7d' }));

  // Auth & CSRF protection for cookie-authenticated API mutations
  app.use('/api', attachAuth);
  app.use('/api', verifyCsrfForCookieMutations);
  app.use('/api', createApiRouter());

  // Error handler for Multer & unexpected JSON/API errors
  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const message = err instanceof Error ? err.message : 'حدث خطأ داخلي غير متوقع';
    res.status(400).json({ error: message });
  });

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist/index.html'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`IDLEB GAMS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
