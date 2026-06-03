import type Database from "better-sqlite3";
import {
  deleteFileIndex,
  deleteTaskIndex,
  indexFileSource,
  indexTaskWebSource as indexTaskWebSourceInStore,
  retrieveTaskContext as retrieveTaskContextFromStore,
} from "./llamaindex-store.js";

export async function indexTaskWebSource(
  _db: Database.Database,
  taskId: string,
  source: { title: string; url: string; content: string },
): Promise<void> {
  await indexTaskWebSourceInStore(taskId, source);
}

export async function indexTaskFileSource(
  _db: Database.Database,
  fileId: string,
  source: { title: string; url?: string; content: string },
): Promise<void> {
  await indexFileSource(fileId, source);
}

export async function retrieveTaskContext(
  db: Database.Database,
  taskId: string,
  query: string,
  topK: number = 6,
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
  return retrieveTaskContextFromStore(taskId, taskFileIds.map((row) => row.file_id), query, topK);
}

export function deleteTaskRagArtifacts(db: Database.Database, taskId: string, fileIds: string[] = []): void {
  // 清理 LlamaIndex 文件索引
  deleteTaskIndex(taskId);
  for (const fileId of fileIds) {
    deleteFileIndex(fileId);
  }

  // 清理 SQLite 知识块（如果表存在）
  try {
    db.prepare("DELETE FROM knowledge_chunks WHERE task_id = ?").run(taskId);
  } catch {
    // knowledge_chunks 表可能尚未创建，忽略
  }
}
