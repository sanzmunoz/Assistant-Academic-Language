'use strict';

const { Router } = require('express');
const ragService = require('../services/ragService');
const path = require('path');

const router = Router();

const DOCUMENTS_DIR = path.join(__dirname, '..', '..', 'data', 'documents');

/**
 * POST /ingest
 * Ingest documents into vector store
 * Optional query parameter: force=true to clear cache and re-ingest
 */
// Ingestion is expensive (embeddings for every document): only one run at a time
let ingestInProgress = false;

router.post('/', async (req, res) => {
  // req.query values are strings: 'false' is truthy, so compare explicitly
  const force = req.query.force === 'true';

  if (ingestInProgress) {
    return res.status(409).json({
      success: false,
      error: 'Ya hay una ingesta en curso. Intenta de nuevo cuando termine.',
      timestamp: new Date().toISOString(),
    });
  }
  ingestInProgress = true;

  console.log(`[ingest] Starting document ingestion from ${DOCUMENTS_DIR}, force=${force}`);

  try {
    if (force) {
      ragService.clearCache();
      console.log('[ingest] Cache cleared due to force flag');
    }

    await ragService.ingestDocuments(DOCUMENTS_DIR);

    const metrics = ragService.getMetrics();

    return res.status(200).json({
      success: true,
      message: 'Documents ingested successfully',
      metrics: {
        totalQueries: metrics.totalQueries,
        totalCost: metrics.totalCost,
        escalationRate: metrics.escalationRate,
        cacheHitRate: metrics.cacheHitRate,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    // Full details stay in server logs; never leak internals to the client
    console.error('[ingest] Error during ingestion:', error);
    return res.status(500).json({
      success: false,
      error: 'Error durante la ingesta de documentos.',
      timestamp: new Date().toISOString(),
    });
  } finally {
    ingestInProgress = false;
  }
});

// Any other method on /ingest → 405 instead of generic 404
router.all('/', (_req, res) => {
  res.set('Allow', 'POST').status(405).json({ error: 'Método no permitido. Usa POST.' });
});

/**
 * GET /ingest/health
 * Check if ingestion endpoint is working
 */
router.get('/health', (_req, res) => {
  res.json({
    route: 'ingest',
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;