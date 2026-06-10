const fs = require('fs').promises;
const path = require('path');

/**
 * Split text into chunks with overlap
 * @param {string} text - The text to split
 * @param {number} chunkSize - Maximum characters per chunk
 * @param {number} overlap - Overlap characters between chunks
 * @returns {Array<{text: string, start: number, end: number}>}
 */
function chunkText(text, chunkSize = 500, overlap = 50) {
  if (overlap >= chunkSize) {
    throw new Error('overlap debe ser menor que chunkSize (de lo contrario el bucle no avanza)');
  }
  const chunks = [];
  let start = 0;

  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    const chunk = text.slice(start, end);
    chunks.push({
      text: chunk,
      start,
      end,
    });
    start += chunkSize - overlap;
  }

  return chunks;
}

/**
 * Read all documents from a directory
 * @param {string} dirPath - Path to documents directory
 * @returns {Promise<Array<{fileName: string, content: string}>>}
 */
async function readDocuments(dirPath) {
  const files = await fs.readdir(dirPath);
  const documents = [];

  for (const file of files) {
    const filePath = path.join(dirPath, file);
    const stats = await fs.stat(filePath);
    if (stats.isFile() && file.endsWith('.md')) {
      const content = await fs.readFile(filePath, 'utf-8');
      documents.push({
        fileName: file,
        content,
      });
    }
  }

  return documents;
}

/**
 * Process documents into chunks with metadata
 * @param {string} documentsDir - Directory containing documents
 * @param {number} chunkSize - Chunk size in characters
 * @param {number} overlap - Overlap in characters
 * @returns {Promise<Array<{id: string, text: string, metadata: object}>>}
 */
async function processDocuments(documentsDir, chunkSize = 500, overlap = 50) {
  const documents = await readDocuments(documentsDir);
  const chunks = [];

  for (const doc of documents) {
    const docChunks = chunkText(doc.content, chunkSize, overlap);
    docChunks.forEach((chunk, index) => {
      chunks.push({
        id: `${doc.fileName}-${index}`,
        text: chunk.text,
        metadata: {
          fileName: doc.fileName,
          chunkIndex: index,
          start: chunk.start,
          end: chunk.end,
        },
      });
    });
  }

  return chunks;
}

module.exports = {
  chunkText,
  readDocuments,
  processDocuments,
};
