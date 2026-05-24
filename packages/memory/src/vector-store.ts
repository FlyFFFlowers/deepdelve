import OpenAI from "openai";

export class SimpleVectorStore {
  private entries: {
    id: string;
    content: string;
    embedding: number[];
    metadata: Record<string, string>;
  }[] = [];

  add(id: string, content: string, embedding: number[], metadata: Record<string, string> = {}): void {
    this.entries.push({ id, content, embedding, metadata });
  }

  search(queryEmbedding: number[], topK: number = 5): {
    content: string;
    metadata: Record<string, string>;
    score: number;
  }[] {
    return this.entries
      .map((entry) => ({
        content: entry.content,
        metadata: entry.metadata,
        score: cosineSimilarity(queryEmbedding, entry.embedding),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }

  clear(): void {
    this.entries = [];
  }

  size(): number {
    return this.entries.length;
  }
}

export async function getEmbedding(
  text: string,
  apiKey: string,
  baseUrl?: string,
  model: string = "text-embedding-3-small",
): Promise<number[]> {
  const client = new OpenAI({ apiKey, baseURL: baseUrl || "https://api.openai.com/v1" });

  const response = await client.embeddings.create({
    model,
    input: text.slice(0, 8000),
  });

  return response.data[0]?.embedding || [];
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}
