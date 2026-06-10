const OpenAI = require('openai');
require('dotenv').config();

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  timeout: 30 * 1000, // avoid hung requests holding connections open
  maxRetries: 2,
});

const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || 'text-embedding-3-small';
// Must match EMBEDDING_DIMENSION in config/pinecone.js and Pinecone index
const EMBEDDING_DIMENSIONS = 1024;

/**
 * Generate embedding for a single text
 * @param {string} text - The text to embed
 * @returns {Promise<number[]>} Embedding vector
 */
async function getEmbedding(text) {
  try {
    const response = await openai.embeddings.create({
      model: EMBEDDING_MODEL,
      input: text,
      dimensions: EMBEDDING_DIMENSIONS,
      encoding_format: 'float',
    });
    return response.data[0].embedding;
  } catch (error) {
    console.error('Error generating embedding:', error.message);
    throw error;
  }
}

/**
 * Embed one batch, retrying transient failures (429 / 5xx) with exponential backoff
 * @param {string[]} batch - Texts to embed
 * @param {number} attempts - Max attempts before giving up
 * @returns {Promise<number[][]>}
 */
async function embedBatchWithRetry(batch, attempts = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await openai.embeddings.create({
        model: EMBEDDING_MODEL,
        input: batch,
        dimensions: EMBEDDING_DIMENSIONS,
        encoding_format: 'float',
      });
      return response.data.map(item => item.embedding);
    } catch (error) {
      const retryable = error.status === 429 || error.status >= 500;
      if (!retryable || attempt >= attempts) throw error;
      const delayMs = 1000 * 2 ** attempt;
      console.warn(`Embedding batch failed (status ${error.status}), retry ${attempt}/${attempts - 1} in ${delayMs}ms`);
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }
}

/**
 * Generate embeddings for multiple texts in batch
 * @param {string[]} texts - Array of texts
 * @param {number} batchSize - Batch size for API calls
 * @returns {Promise<number[][]>} Array of embedding vectors
 */
async function getEmbeddings(texts, batchSize = 10) {
  const embeddings = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    try {
      const batchEmbeddings = await embedBatchWithRetry(batch);
      embeddings.push(...batchEmbeddings);
    } catch (error) {
      console.error(`Error generating embeddings for batch ${i}:`, error.message);
      throw error;
    }
  }
  return embeddings;
}

module.exports = {
  getEmbedding,
  getEmbeddings,
};
