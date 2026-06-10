'use strict';

const crypto = require('crypto');

/**
 * API key authentication middleware.
 * Expects the shared secret in the `x-api-key` header (set API_KEY in .env).
 * Fails closed: if API_KEY is not configured, all requests are rejected.
 */
function requireApiKey(req, res, next) {
  const expected = process.env.API_KEY || '';
  const provided = req.get('x-api-key') || '';

  // timingSafeEqual requires equal-length buffers; length check first
  const ok =
    expected.length > 0 &&
    provided.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));

  if (!ok) {
    return res.status(401).json({ error: 'No autorizado.' });
  }
  next();
}

module.exports = { requireApiKey };
