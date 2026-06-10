#!/usr/bin/env node

const path = require('path');
require('dotenv').config();
const { processDocuments } = require('../src/modules/chunking');
const { getEmbeddings, getEmbedding } = require('../src/modules/embedding');
const { InMemoryVectorStore, PineconeVectorStore } = require('../src/modules/vectorStore');

const DOCUMENTS_DIR = path.join(__dirname, '..', 'data', 'documents');
const CHUNK_SIZE = 500;
const OVERLAP = 50;

async function main() {
  console.log('Starting document ingestion...');
  console.log('Documents directory:', DOCUMENTS_DIR);

  // 1. Process documents into chunks
  const chunks = await processDocuments(DOCUMENTS_DIR, CHUNK_SIZE, OVERLAP);
  console.log(`Created ${chunks.length} chunks from documents.`);

  // 2. Generate embeddings for each chunk
  console.log('Generating embeddings...');
  const texts = chunks.map(chunk => chunk.text);
  const embeddings = await getEmbeddings(texts);
  console.log(`Generated ${embeddings.length} embeddings.`);

  // 3. Store vectors in selected vector store
  const usePinecone = process.env.PINECONE_API_KEY && process.env.PINECONE_INDEX_NAME;
  let vectorStore;

  if (usePinecone) {
    console.log('Using Pinecone vector store...');
    vectorStore = new PineconeVectorStore();
    // Prepare vectors for Pinecone
    const vectors = chunks.map((chunk, i) => ({
      id: chunk.id,
      embedding: embeddings[i],
      metadata: chunk.metadata,
      text: chunk.text,
    }));
    await vectorStore.upsert(vectors);
    console.log(`Vectors upserted to Pinecone index "${process.env.PINECONE_INDEX_NAME}".`);
  } else {
    console.log('Using in-memory vector store (for demonstration)...');
    vectorStore = new InMemoryVectorStore();
    // Add vectors to in-memory store
    chunks.forEach((chunk, i) => {
      vectorStore.addVector(chunk.id, embeddings[i], chunk.metadata, chunk.text);
    });
    console.log(`Stored ${vectorStore.count()} vectors in memory.`);
  }

  // 4. Test retrieval with a sample query
  console.log('\nTesting retrieval with sample query: "horarios de clases"');

  const queryEmbedding = await getEmbedding('horarios de clases');
  const results = await vectorStore.search(queryEmbedding, 3);
  
  if (results.length > 0) {
    console.log('Top 3 results:');
    results.forEach((result, i) => {
      console.log(`  ${i + 1}. Similarity: ${result.similarity.toFixed(4)}`);
      console.log(`     Text: ${result.text.substring(0, 100)}...`);
    });
  } else {
    console.log('No results found.');
  }

  console.log('\nIngestion completed successfully!');
}

main().catch(error => {
  console.error('Ingestion failed:', error);
  process.exit(1);
});
