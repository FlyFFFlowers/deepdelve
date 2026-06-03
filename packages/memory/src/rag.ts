import type Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { chunkText } from "./chunking.js";
import { type KnowledgeChunkRecord, listKnowledgeChunksByTask } from "./knowledge-store.js";

const DEFAULT_OLLAMA_BASE_URL = "http://127.0.0.1:11434";
const DEFAULT_OLLAMA_EMBED_MODEL = "nomic-embed-text";

/** Ollama embedding 服务不可用时的统一错误前缀，与 apps/api/src/rag/llamaindex-store.ts 保持一致。 */
export const OLLAMA_EMBEDDING_UNAVAILABLE_MESSAGE = "未连接到 Ollama embedding 服务，请确认本地 Ollama 已启动且嵌入模型可用。";

export type BuildKnowledgeChunksInput = {
  taskId?: string | null;
  fileId?: string | null;
  sourceType: "file" | "web";
  sourceTitle: string;
  sourceUrl?: string | null;
  content: string;
  metadata?: Record<string, unknown>;
  chunkSize?: number;
  overlap?: number;
  now?: string;
};

export type RankedKnowledgeChunk = {
  id: string;
  score: number;
};

export type RetrievedChunk = {
  id: string;
  sourceType: "file" | "web";
  sourceTitle: string;
  sourceUrl: string;
  content: string;
  score: number;
};

type EmbeddingCarrier = {
  id: string;
  embedding: number[];
};

export async function buildKnowledgeChunks(
  input: BuildKnowledgeChunksInput,
  embed: (text: string) => Promise<number[]> = defaultEmbed,
): Promise<KnowledgeChunkRecord[]> {
  const createdAt = input.now ?? new Date().toISOString();
  const chunks = chunkText(input.content, {
    chunkSize: input.chunkSize,
    overlap: input.overlap,
  });

  return Promise.all(
    chunks.map(async (chunk) => {
      const embedding = await embed(chunk.content);
      const contentHash = createHash("sha256").update(chunk.content).digest("hex");

      return {
        id: `${input.sourceType}-${input.fileId ?? input.taskId ?? "global"}-${chunk.index}-${contentHash.slice(0, 12)}`,
        taskId: input.taskId ?? null,
        fileId: input.fileId ?? null,
        sourceType: input.sourceType,
        sourceTitle: input.sourceTitle,
        sourceUrl: input.sourceUrl ?? "",
        chunkIndex: chunk.index,
        content: chunk.content,
        contentHash,
        embedding,
        metadataJson: JSON.stringify(input.metadata ?? {}),
        createdAt,
      } satisfies KnowledgeChunkRecord;
    }),
  );
}

export function rankKnowledgeChunks<T extends EmbeddingCarrier>(queryEmbedding: number[], chunks: T[]): Array<T & { score: number }> {
  return chunks
    .map((chunk) => ({
      ...chunk,
      score: cosineSimilarity(queryEmbedding, chunk.embedding),
    }))
    .sort((a, b) => b.score - a.score);
}

export async function retrieveRelevantChunks({
  db,
  taskId,
  query,
  topK = 5,
  embed = defaultEmbed,
}: {
  db: Database.Database;
  taskId: string;
  query: string;
  topK?: number;
  embed?: (text: string) => Promise<number[]>;
}): Promise<RetrievedChunk[]> {
  const queryEmbedding = await embed(query);
  const chunks = listKnowledgeChunksByTask(db, taskId);
  const ranked = rankKnowledgeChunks(queryEmbedding, chunks);

  return ranked.slice(0, topK).map((chunk) => ({
    id: chunk.id,
    sourceType: chunk.sourceType,
    sourceTitle: chunk.sourceTitle,
    sourceUrl: chunk.sourceUrl ?? "",
    content: chunk.content,
    score: chunk.score,
  }));
}

async function defaultEmbed(text: string): Promise<number[]> {
  const baseUrl = process.env.OLLAMA_BASE_URL || DEFAULT_OLLAMA_BASE_URL;
  const model = process.env.OLLAMA_EMBED_MODEL || DEFAULT_OLLAMA_EMBED_MODEL;

  try {
    const primaryResponse = await fetch(`${baseUrl}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, prompt: text }),
    });

    if (primaryResponse.ok) {
      const data = await primaryResponse.json() as { embedding?: number[] };
      if (Array.isArray(data.embedding)) {
        return data.embedding;
      }
    }

    const secondaryResponse = await fetch(`${baseUrl}/api/embed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, input: text }),
    });

    if (!secondaryResponse.ok) {
      throw new Error(`Ollama embedding request failed: ${secondaryResponse.status}`);
    }

    const data = await secondaryResponse.json() as {
      embeddings?: number[][];
      embedding?: number[];
    };

    if (Array.isArray(data.embedding)) {
      return data.embedding;
    }

    if (Array.isArray(data.embeddings) && Array.isArray(data.embeddings[0])) {
      return data.embeddings[0];
    }

    throw new Error("Ollama embedding response did not contain embeddings");
  } catch (error) {
    const detail = error instanceof Error && error.message.trim().length > 0
      ? error.message
      : "未知错误";
    throw new Error(`${OLLAMA_EMBEDDING_UNAVAILABLE_MESSAGE} 地址：${baseUrl}，模型：${model}。详情：${detail}`);
  }
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) {
    return 0;
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let index = 0; index < a.length; index++) {
    dotProduct += a[index] * b[index];
    normA += a[index] * a[index];
    normB += b[index] * b[index];
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}
