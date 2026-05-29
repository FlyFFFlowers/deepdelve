import type Database from "better-sqlite3";
import {
  buildKnowledgeChunks,
  rankKnowledgeChunks,
  retrieveRelevantChunks,
} from "../../../../packages/memory/src/rag.js";
import {
  insertKnowledgeChunks,
} from "../../../../packages/memory/src/knowledge-store.js";

export async function indexTaskWebSource(
  db: Database.Database,
  taskId: string,
  source: { title: string; url: string; content: string },
  embed?: (text: string) => Promise<number[]>,
): Promise<void> {
  const embedFn = embed ?? fallbackEmbed;
  const chunks = await buildKnowledgeChunks(
    {
      taskId,
      sourceType: "web",
      sourceTitle: source.title,
      sourceUrl: source.url,
      content: source.content,
    },
    embedFn,
  );

  insertKnowledgeChunks(db, chunks);
}

export async function retrieveTaskContext(
  db: Database.Database,
  taskId: string,
  query: string,
  topK: number = 6,
  embed?: (text: string) => Promise<number[]>,
): Promise<Array<{
  title: string;
  url: string;
  content: string;
  score: number;
  sourceType: "web" | "file";
  sourceTitle: string;
  sourceUrl: string;
}>> {
  const taskFileIds = db.prepare("SELECT file_id FROM task_files WHERE task_id = ?").all(taskId) as { file_id: string }[];
  const fileIdSet = new Set(taskFileIds.map((row) => row.file_id));
  const fileChunks = db
    .prepare(
      `SELECT
        id,
        task_id,
        file_id,
        source_type,
        source_title,
        source_url,
        chunk_index,
        content,
        content_hash,
        embedding,
        metadata_json,
        created_at
      FROM knowledge_chunks
      WHERE source_type = 'file'`,
    )
    .all() as Array<{
      id: string;
      task_id: string | null;
      file_id: string | null;
      source_type: "file" | "web";
      source_title: string;
      source_url: string | null;
      chunk_index: number;
      content: string;
      content_hash: string;
      embedding: string;
      metadata_json: string;
      created_at: string;
    }>;

  const embedFn = embed ?? fallbackEmbed;

  const webResults = await retrieveRelevantChunks({ db, taskId, query, topK, embed: embedFn });
  const queryEmbedding = await embedFn(query);
  const fileResults = rankKnowledgeChunks(
    queryEmbedding,
    fileChunks
      .filter((chunk) => chunk.file_id && fileIdSet.has(chunk.file_id))
      .map((chunk) => ({
        id: chunk.id,
        embedding: JSON.parse(chunk.embedding) as number[],
        sourceType: chunk.source_type,
        sourceTitle: chunk.source_title,
        sourceUrl: chunk.source_url ?? "",
        content: chunk.content,
      })),
  )
    .slice(0, topK)
    .map((chunk) => ({
      id: chunk.id,
      sourceType: chunk.sourceType,
      sourceTitle: chunk.sourceTitle,
      sourceUrl: chunk.sourceUrl,
      content: chunk.content,
      score: chunk.score,
    }));

  const combinedResults = [webResults, fileResults];

  return combinedResults
    .flat()
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map((chunk) => ({
      title: chunk.sourceTitle,
      url: chunk.sourceUrl,
      content: chunk.content,
      score: chunk.score,
      sourceType: chunk.sourceType,
      sourceTitle: chunk.sourceTitle,
      sourceUrl: chunk.sourceUrl,
    }));
}

async function fallbackEmbed(text: string): Promise<number[]> {
  const vector = [0, 0, 0, 0, 0, 0, 0, 0];

  for (let index = 0; index < text.length; index++) {
    vector[index % vector.length] += text.charCodeAt(index);
  }

  return vector;
}
