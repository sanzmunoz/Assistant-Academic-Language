'use strict';

const { Router } = require('express');
const ragService = require('../services/ragService');

const router = Router();

/**
 * POST /webhook
 * Body esperado:
 * {
 *   "userId": "string",        // identificador único del remitente
 *   "message": "string",       // texto de la consulta
 *   "channel": "web|n8n|...",  // canal de origen
 *   "name": "string"           // nombre del usuario (opcional)
 * }
 */
const MAX_MESSAGE_LENGTH = 1000;
const MAX_USER_ID_LENGTH = 100;

// Strip control chars so user input can't forge log lines (CWE-117)
function sanitizeForLog(text, maxLength = 80) {
  return String(text).replace(/[\r\n\t\x00-\x1f]/g, ' ').substring(0, maxLength);
}

router.post('/', async (req, res) => {
  const { userId, message, channel = 'web', name = 'Usuario' } = req.body;

  // ── Validación básica ────────────────────────────────────────────────────
  if (!userId || typeof userId !== 'string' || !userId.trim()) {
    return res.status(400).json({ error: 'El campo "userId" es requerido.' });
  }
  if (userId.length > MAX_USER_ID_LENGTH) {
    return res.status(400).json({ error: `El campo "userId" no puede superar ${MAX_USER_ID_LENGTH} caracteres.` });
  }
  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'El campo "message" es requerido.' });
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({ error: `El campo "message" no puede superar ${MAX_MESSAGE_LENGTH} caracteres.` });
  }

  console.log(`[webhook] channel=${sanitizeForLog(channel, 20)} userId=${sanitizeForLog(userId, 40)} msg="${sanitizeForLog(message)}"`);

  try {
    const result = await ragService.query(message.trim(), userId, { channel, name });

    // System failures surface as 5xx so clients (n8n) can distinguish them
    // from legitimate escalations and retry: 503 for rate limits, 502 otherwise
    const status = result.source === 'error'
      ? (result.errorType === 'rate_limit' ? 503 : 502)
      : 200;

    return res.status(status).json({
      userId,
      channel,
      answer: result.answer,
      escalated: result.escalated,
      source: result.source,
      metrics: result.metrics,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[webhook] Error procesando consulta:', err);
    return res.status(500).json({ error: 'Error interno al procesar la consulta.' });
  }
});

// Any other method on /webhook → 405 instead of generic 404
router.all('/', (_req, res) => {
  res.set('Allow', 'POST').status(405).json({ error: 'Método no permitido. Usa POST.' });
});

/**
 * GET /webhook/health
 * Endpoint de verificación rápida de la ruta webhook.
 */
router.get('/health', (_req, res) => {
  res.json({ route: 'webhook', status: 'ok' });
});

module.exports = router;
