import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { router } from './routes.js';
import { getDbPath } from './db.js';
import { ensureDemoAccount } from './seedDemo.js';
import { corsMiddleware, csrfOriginGuard, securityHeaders } from './security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(securityHeaders);
app.use(corsMiddleware);
app.use(express.json({ limit: '256kb' }));
app.use(cookieParser());

// Seed demo account on startup so "Try Demo Account" is instant
ensureDemoAccount();

app.use('/api', csrfOriginGuard, router);

// Serve production Vite build when dist/ exists
const distDir = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`FitCoach API server listening on http://localhost:${PORT} (DB: ${getDbPath()})`);
});
