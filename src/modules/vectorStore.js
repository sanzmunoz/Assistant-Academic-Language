const { getEmbedding } = require('./embedding');
const { initPinecone, upsertVectors, queryPinecone } = require('../../config/pinecone');

/**
 * In-memory vector store for demonstration
 * In production, replace with Pinecone, Weaviate, etc.
 */
class InMemoryVectorStore {
  constructor() {
    this.vectors = []; // array of {id, embedding, metadata, text}
  }

  /**
   * Add a vector to the store
   * @param {string} id - Unique identifier
   * @param {number[]} embedding - Vector embedding
   * @param {object} metadata - Associated metadata
   * @param {string} text - Original text
   */
  addVector(id, embedding, metadata, text) {
    this.vectors.push({ id, embedding, metadata, text });
  }

  /**
   * Upsert vectors (insert or replace by id) — same interface as PineconeVectorStore
   * @param {Array<{id: string, embedding: number[], metadata: object, text: string}>} vectors
   */
  async upsert(vectors) {
    for (const v of vectors) {
      const existing = this.vectors.findIndex(x => x.id === v.id);
      const entry = { id: v.id, embedding: v.embedding, metadata: v.metadata, text: v.text };
      if (existing >= 0) {
        this.vectors[existing] = entry;
      } else {
        this.vectors.push(entry);
      }
    }
  }

  /**
   * Search for similar vectors using cosine similarity
   * @param {number[]} queryEmbedding - Query vector
   * @param {number} topK - Number of results to return
   * @returns {Promise<Array<{id: string, text: string, metadata: object, similarity: number}>>}
   */
  async search(queryEmbedding, topK = 5) {
    const results = this.vectors.map(vector => {
      const similarity = cosineSimilarity(queryEmbedding, vector.embedding);
      return {
        id: vector.id,
        text: vector.text,
        metadata: vector.metadata,
        similarity,
      };
    });

    // Sort by similarity descending
    results.sort((a, b) => b.similarity - a.similarity);
    return results.slice(0, topK);
  }

  /**
   * Get total number of vectors
   */
  count() {
    return this.vectors.length;
  }

  /**
   * Clear all vectors
   */
  clear() {
    this.vectors = [];
  }
}

/**
 * Pinecone vector store adapter
 * Requires PINECONE_API_KEY and PINECONE_INDEX_NAME environment variables
 */
class PineconeVectorStore {
  constructor() {
    this.initialized = false;
  }

  async init() {
    if (this.initialized) return;
    await initPinecone();
    this.initialized = true;
  }

  /**
   * Upsert vectors to Pinecone
   * @param {Array<{id: string, embedding: number[], metadata: object, text: string}>} vectors
   */
  async upsert(vectors) {
    await this.init();
    const pineconeVectors = vectors.map(vector => ({
      id: vector.id,
      values: vector.embedding,
      metadata: {
        ...vector.metadata,
        text: vector.text.substring(0, 1000), // Store truncated text in metadata
      },
    }));
    await upsertVectors(pineconeVectors);
    console.log(`Upserted ${vectors.length} vectors to Pinecone.`);
  }

  /**
   * Search for similar vectors
   * @param {number[]} queryEmbedding - Query embedding vector
   * @param {number} topK - Number of results
   * @returns {Promise<Array<{id: string, text: string, metadata: object, similarity: number}>>}
   */
  async search(queryEmbedding, topK = 5) {
    await this.init();
    const results = await queryPinecone(queryEmbedding, topK);
    return results.map(result => ({
      id: result.id,
      text: result.metadata.text || '',
      metadata: result.metadata,
      similarity: result.score,
    }));
  }
}

/**
 * Compute cosine similarity between two vectors
 * @param {number[]} a - Vector A
 * @param {number[]} b - Vector B
 * @returns {number} Cosine similarity
 */
function cosineSimilarity(a, b) {
  if (a.length !== b.length) {
    throw new Error('Vectors must have same length');
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) {
    return 0; // zero vector: no meaningful similarity (avoids NaN propagation)
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

module.exports = {
  InMemoryVectorStore,
  PineconeVectorStore,
  cosineSimilarity,
};
