'use strict';

require('dotenv').config();

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { requireApiKey } = require('./middleware/auth');

// ─── Validate critical env vars on startup ────────────────────────────────────
const REQUIRED_VARS = ['OPENAI_API_KEY'];
const missing = REQUIRED_VARS.filter((v) => !process.env[v]);
if (missing.length) {
  console.error(`[startup] Missing required env vars: ${missing.join(', ')}`);
  process.exit(1);
}
if (!process.env.API_KEY) {
  console.warn('[startup] WARNING: API_KEY is not set. /webhook and /ingest will reject all requests (fail-closed).');
}

const PORT = parseInt(process.env.PORT || '3000', 10);
const NODE_ENV = process.env.NODE_ENV || 'development';


// ─── Express App ─────────────────────────────────────────────────────────────
const app = express();

// Security headers + hide stack fingerprinting
app.use(helmet());
app.disable('x-powered-by');

// CORS: blocked by default unless CORS_ORIGIN is configured (comma-separated list).
// Server-to-server calls (n8n) are not affected by CORS.
app.use(cors({
  origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : false,
  methods: ['GET', 'POST'],
}));

// Body size limits: queries are short; large payloads only inflate OpenAI costs
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// Request logger (lightweight, no external dep)
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// ─── Rate limiting ────────────────────────────────────────────────────────────
const webhookLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes. Intenta de nuevo en un minuto.' },
});

const ingestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour — ingestion is expensive (embeddings for all docs)
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes de ingesta. Intenta de nuevo más tarde.' },
});

// ─── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    env: NODE_ENV,
    timestamp: new Date().toISOString(),
  });
});

// ─── Routes (API key required) ───────────────────────────────────────────────
app.use('/webhook', webhookLimiter, requireApiKey, require('./routes/webhook'));
app.use('/ingest', ingestLimiter, requireApiKey, require('./routes/ingest'));

// ─── 404 handler ─────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// ─── Body parser errors (malformed JSON / payload too large) ─────────────────
app.use((err, _req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'El cuerpo de la solicitud no es JSON válido.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'El cuerpo de la solicitud es demasiado grande.' });
  }
  next(err);
});

// ─── Global error handler ────────────────────────────────────────────────────
// 5xx details stay in server logs only; clients get a generic message
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error('[error]', err);
  const status = err.status || 500;
  const message = status < 500 ? err.message : 'Error interno del servidor.';
  res.status(status).json({ error: message });
});



// ─── Start server ─────────────────────────────────────────────────────────────
let server;

async function start() {
  server = app.listen(PORT, () => {
    console.log(`[server] Running on http://localhost:${PORT} (${NODE_ENV})`);
    console.log(`[server] Health check → http://localhost:${PORT}/health`);
  });
  server.on('error', (err) => {
    console.error(`[startup] Could not start server: ${err.message}`);
    process.exit(1);
  });
}

// ─── Graceful shutdown ────────────────────────────────────────────────────────
function shutdown(signal) {
  console.log(`\n[shutdown] Received ${signal}. Shutting down gracefully...`);
  if (!server) {
    process.exit(0);
  }
  // Stop accepting new connections; let in-flight requests finish
  server.close(() => process.exit(0));
  // Safety timeout in case connections never drain
  setTimeout(() => {
    console.error('[shutdown] Forced exit after timeout');
    process.exit(1);
  }, 10000).unref();
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  console.error('[fatal] Unhandled rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[fatal] Uncaught exception:', err);
  process.exit(1);
});

// ─── Boot ─────────────────────────────────────────────────────────────────────
start().catch((err) => {
  console.error('[startup] Fatal error:', err.message);
  process.exit(1);
});
