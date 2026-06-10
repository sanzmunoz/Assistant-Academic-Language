// Pinecone configuration and client setup
// Requires PINECONE_API_KEY and PINECONE_INDEX_NAME in .env

const { Pinecone } = require('@pinecone-database/pinecone');

let pineconeClient = null;
let pineconeIndex = null;

// Embedding dimension for text-embedding-3-small
// Pinecone free tier limits dimensions to 1024 max
const EMBEDDING_DIMENSION = 1024;
// Default index configuration
const DEFAULT_INDEX_CONFIG = {
  metric: 'cosine',
  spec: {
    serverless: {
      cloud: 'aws',
      region: 'us-east-1',
    },
  },
};

/**initialize Pinecone client and index
 * @returns {Promise<Pinecone.Index>} Pinecone index instance */

async function initPinecone() {
  if (!process.env.PINECONE_API_KEY) {
    throw new Error('PINECONE_API_KEY is not set in environment variables');
  }
  if (!process.env.PINECONE_INDEX_NAME) {
    throw new Error('PINECONE_INDEX_NAME is not set in environment variables');
  }

  const pc = new Pinecone({
    apiKey: process.env.PINECONE_API_KEY,
  });

  pineconeClient = pc;

  // List indexes to check if our index exists
  const indexes = await pc.listIndexes();
  const indexNames = indexes.indexes?.map(idx => idx.name) || [];

  if (!indexNames.includes(process.env.PINECONE_INDEX_NAME)) {
    console.log(`Index "${process.env.PINECONE_INDEX_NAME}" does not exist. Creating...`);
    try {
      await pc.createIndex({
        name: process.env.PINECONE_INDEX_NAME,
        dimension: EMBEDDING_DIMENSION,
        ...DEFAULT_INDEX_CONFIG,
      });
      console.log(`Index "${process.env.PINECONE_INDEX_NAME}" created successfully.`);
      // Poll until the index is actually ready (fixed sleeps are unreliable for serverless)
      const maxWaitMs = 120000;
      const pollIntervalMs = 3000;
      const startTime = Date.now();
      for (;;) {
        const description = await pc.describeIndex(process.env.PINECONE_INDEX_NAME);
        if (description.status?.ready) break;
        if (Date.now() - startTime > maxWaitMs) {
          throw new Error(`Index "${process.env.PINECONE_INDEX_NAME}" not ready after ${maxWaitMs / 1000}s`);
        }
        await new Promise(resolve => setTimeout(resolve, pollIntervalMs));
      }
      console.log(`Index "${process.env.PINECONE_INDEX_NAME}" is ready.`);
    } catch (error) {
      console.error('Failed to create index:', error.message);
      throw error;
    }
  } else {
    console.log(`Index "${process.env.PINECONE_INDEX_NAME}" already exists.`);
  }

  pineconeIndex = pc.Index(process.env.PINECONE_INDEX_NAME);
  return pineconeIndex;
}

/**
 * Get Pinecone index instance, initializing if necessary
 * @returns {Promise<Pinecone.Index>}
 */
async function getPineconeIndex() {
  if (!pineconeIndex) {
    await initPinecone();
  }
  return pineconeIndex;
}

/**
 * Upsert vectors to Pinecone
 * @param {Array<{id: string, values: number[], metadata?: object}>} vectors
 */
async function upsertVectors(vectors) {
  const index = await getPineconeIndex();
  await index.upsert(vectors);
}

/**
 * Query Pinecone for similar vectors
 * @param {number[]} vector - Query embedding vector
 * @param {number} topK - Number of results
 * @param {object} filter - Optional metadata filter
 * @returns {Promise<Array<{id: string, score: number, metadata: object}>>}
 */
async function queryPinecone(vector, topK = 5, filter = {}) {
  const index = await getPineconeIndex();
  
  const queryOptions = {
    vector,
    topK,
    includeMetadata: true,
  };
  
  if (filter && Object.keys(filter).length > 0) {
    queryOptions.filter = filter;
  }
  
  const results = await index.query(queryOptions);
  return results.matches.map(match => ({
    id: match.id,
    score: match.score,
    metadata: match.metadata,
  }));
}

/**
 * Delete vectors by IDs
 * @param {string[]} ids - Vector IDs to delete
 */
async function deleteVectors(ids) {
  const index = await getPineconeIndex();
  await index.deleteMany(ids);
}

module.exports = {
  initPinecone,
  getPineconeIndex,
  upsertVectors,
  queryPinecone,
  deleteVectors,
};
