export type ChunkTextOptions = {
  chunkSize?: number;
  overlap?: number;
};

export type TextChunk = {
  index: number;
  content: string;
};

const DEFAULT_CHUNK_SIZE = 1000;
const DEFAULT_OVERLAP = 200;

export function normalizeText(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/[\t\f\v ]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

export function chunkText(text: string, options: ChunkTextOptions = {}): TextChunk[] {
  const normalized = normalizeText(text);

  if (!normalized) {
    return [];
  }

  const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const overlap = options.overlap ?? DEFAULT_OVERLAP;
  const step = Math.max(1, chunkSize - overlap);
  const chunks: TextChunk[] = [];

  for (let start = 0; start < normalized.length; start += step) {
    const content = normalized.slice(start, start + chunkSize).trim();

    if (!content) {
      continue;
    }

    chunks.push({
      index: chunks.length,
      content,
    });

    if (start + chunkSize >= normalized.length) {
      break;
    }
  }

  return chunks;
}
