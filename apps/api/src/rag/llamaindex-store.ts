import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  Document,
  IngestionPipeline,
  SentenceSplitter,
  Settings,
  VectorStoreIndex,
  storageContextFromDefaults,
  type BaseEmbedding,
} from "llamaindex";
// 与 packages/memory/src/rag.ts 中的常量保持一致
const OLLAMA_EMBEDDING_UNAVAILABLE_MESSAGE = "未连接到 Ollama embedding 服务，请确认本地 Ollama 已启动且嵌入模型可用。";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type IndexedSource = {
  id: string;
  title: string;
  url: string;
  content: string;
  sourceType: "web" | "file";
};

export type RetrievedContext = {
  title: string;
  url: string;
  content: string;
  score: number;
  sourceType: "web" | "file";
  sourceTitle: string;
  sourceUrl: string;
};

const CHUNK_SIZE = 512;
const CHUNK_OVERLAP = 64;
const DEFAULT_OLLAMA_BASE_URL = "http://127.0.0.1:11434";
const DEFAULT_OLLAMA_EMBED_MODEL = "nomic-embed-text";
const EMBED_CONCURRENCY = 5;

export async function indexTaskWebSource(
  taskId: string,
  source: { title: string; url: string; content: string },
): Promise<void> {
  await upsertSource(getTaskPersistDir(taskId), {
    id: sourceKey("web", source.url || source.title),
    title: source.title,
    url: source.url,
    content: source.content,
    sourceType: "web",
  });
}

export async function indexFileSource(
  fileId: string,
  source: { title: string; url?: string; content: string },
): Promise<void> {
  await upsertSource(getFilePersistDir(fileId), {
    id: fileId,
    title: source.title,
    url: source.url || "",
    content: source.content,
    sourceType: "file",
  });
}

export async function retrieveTaskContext(
  taskId: string,
  fileIds: string[],
  query: string,
  topK: number = 6,
): Promise<RetrievedContext[]> {
  const results = await Promise.all([
    retrieveFromPersistDir(getTaskPersistDir(taskId), query, topK),
    ...fileIds.map((fileId) => retrieveFromPersistDir(getFilePersistDir(fileId), query, topK)),
  ]);

  return results
    .flat()
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export function deleteTaskIndex(taskId: string): void {
  fs.rmSync(getTaskPersistDir(taskId), { recursive: true, force: true });
}

export function deleteFileIndex(fileId: string): void {
  fs.rmSync(getFilePersistDir(fileId), { recursive: true, force: true });
}

async function upsertSource(persistDir: string, source: IndexedSource): Promise<void> {
  ensurePersistDir(persistDir);

  // 快照当前全局 Settings，避免并发任务互相覆盖
  const snapshot = snapshotSettings();

  try {
    applyLocalSettings();

    const storageContext = await storageContextFromDefaults({ persistDir });
    const pipeline = new IngestionPipeline({
      transformations: [new SentenceSplitter({ chunkSize: CHUNK_SIZE, chunkOverlap: CHUNK_OVERLAP })],
    });

    const documents = [
      new Document({
        id_: source.id,
        text: source.content,
        metadata: {
          title: source.title,
          url: source.url,
          sourceType: source.sourceType,
          sourceId: source.id,
        },
      }),
    ];

    const nodes = await pipeline.run({ documents });
    const index = await VectorStoreIndex.init({ storageContext, nodes: [] });

    await index.insertNodes(nodes);
    await persistStorage(persistDir, storageContext);
  } finally {
    restoreSettings(snapshot);
  }
}

async function retrieveFromPersistDir(
  persistDir: string,
  query: string,
  topK: number,
): Promise<RetrievedContext[]> {
  if (!fs.existsSync(path.join(persistDir, "doc_store.json"))) {
    return [];
  }

  const snapshot = snapshotSettings();

  try {
    applyLocalSettings();

    const storageContext = await storageContextFromDefaults({ persistDir });
    const index = await VectorStoreIndex.init({ storageContext, nodes: [] });
    const retriever = index.asRetriever({ similarityTopK: topK * 2 });
    const results = await retriever.retrieve({ query });

    const deduped = new Map<string, RetrievedContext>();
    for (const result of results) {
      const metadata = readMetadata(result.node?.metadata);
      const content = readNodeText(result.node);
      const sourceId = metadata.sourceId || result.node?.id_ || `${metadata.title}:${metadata.url}`;

      if (!content.trim()) {
        continue;
      }

      const candidate: RetrievedContext = {
        title: metadata.title || "Untitled source",
        url: metadata.url || "",
        content,
        score: typeof result.score === "number" ? result.score : lexicalTieBreaker(query, metadata.title || "", metadata.url || "", content),
        sourceType: metadata.sourceType === "file" ? "file" : "web",
        sourceTitle: metadata.title || "Untitled source",
        sourceUrl: metadata.url || "",
      };

      const existing = deduped.get(sourceId);
      if (!existing || candidate.score > existing.score) {
        deduped.set(sourceId, candidate);
      }
    }

    return Array.from(deduped.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  } finally {
    restoreSettings(snapshot);
  }
}

// ─── Settings 快照与恢复 ───────────────────────────────────────────

type SettingsSnapshot = {
  embedModel: unknown;
  nodeParser: unknown;
  chunkSize: number | undefined;
  chunkOverlap: number | undefined;
};

function snapshotSettings(): SettingsSnapshot {
  return {
    embedModel: safeReadSetting(() => Settings.embedModel),
    nodeParser: safeReadSetting(() => Settings.nodeParser),
    chunkSize: Settings.chunkSize,
    chunkOverlap: Settings.chunkOverlap,
  };
}

function applyLocalSettings(): void {
  Settings.embedModel = createLocalEmbedModel() as unknown as BaseEmbedding;
  Settings.nodeParser = new SentenceSplitter({ chunkSize: CHUNK_SIZE, chunkOverlap: CHUNK_OVERLAP }) as unknown as typeof Settings.nodeParser;
  Settings.chunkSize = CHUNK_SIZE;
  Settings.chunkOverlap = CHUNK_OVERLAP;
}

function restoreSettings(snapshot: SettingsSnapshot): void {
  if (snapshot.embedModel !== null) {
    Settings.embedModel = snapshot.embedModel as BaseEmbedding;
  }
  if (snapshot.nodeParser !== null) {
    Settings.nodeParser = snapshot.nodeParser as typeof Settings.nodeParser;
  }
  Settings.chunkSize = snapshot.chunkSize;
  Settings.chunkOverlap = snapshot.chunkOverlap;
}

// ─── 存储持久化 ────────────────────────────────────────────────────

async function persistStorage(
  persistDir: string,
  storageContext: Awaited<ReturnType<typeof storageContextFromDefaults>>,
): Promise<void> {
  const textVectorStore = storageContext.vectorStores.TEXT as { persist: (filePath: string) => Promise<void> } | undefined;

  await storageContext.docStore.persist(path.join(persistDir, "doc_store.json"));
  await storageContext.indexStore.persist(path.join(persistDir, "index_store.json"));
  if (textVectorStore) {
    await textVectorStore.persist(path.join(persistDir, "vector_store.json"));
  }
}

// ─── 嵌入模型 ──────────────────────────────────────────────────────

function createLocalEmbedModel(): {
  (nodes: Array<{ text?: string; getContent?: () => string; embedding?: number[] | undefined }>): Promise<void>;
  getQueryEmbedding: (query: unknown) => Promise<number[]>;
} {
  const embedModel = async (nodes: Array<{ text?: string; getContent?: () => string; embedding?: number[] | undefined }>): Promise<void> => {
    // 带并发控制的批量嵌入
    await mapWithConcurrency(nodes, EMBED_CONCURRENCY, async (node) => {
      const text = typeof node.text === "string"
        ? node.text
        : typeof node.getContent === "function"
          ? node.getContent()
          : "";
      node.embedding = await embedText(text);
    });
  };

  embedModel.getQueryEmbedding = async (query: unknown): Promise<number[]> => {
    const text = normalizeQueryInput(query);
    return embedText(text);
  };

  return embedModel;
}

async function embedText(text: string): Promise<number[]> {
  const normalized = text.trim();
  if (!normalized) {
    // 空文本返回零向量，避免调用 embedding API 产生垃圾数据
    return new Array(64).fill(0);
  }

  return getOllamaEmbedding(normalized);
}

export async function getOllamaEmbedding(text: string): Promise<number[]> {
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
    throw new Error(formatOllamaEmbeddingError(error, baseUrl, model));
  }
}

function formatOllamaEmbeddingError(error: unknown, baseUrl: string, model: string): string {
  const detail = error instanceof Error && error.message.trim().length > 0
    ? error.message
    : "未知错误";
  return `${OLLAMA_EMBEDDING_UNAVAILABLE_MESSAGE} 地址：${baseUrl}，模型：${model}。详情：${detail}`;
}

// ─── 并发控制 ──────────────────────────────────────────────────────

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await fn(items[index]);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => worker(),
  );
  await Promise.all(workers);
  return results;
}

// ─── 工具函数 ──────────────────────────────────────────────────────

function normalizeQueryInput(query: unknown): string {
  if (typeof query === "string") {
    return query;
  }

  if (Array.isArray(query)) {
    return query
      .map((item) => {
        if (!item || typeof item !== "object") {
          return "";
        }

        const candidate = item as { text?: unknown };
        return typeof candidate.text === "string" ? candidate.text : "";
      })
      .join(" ");
  }

  return String(query ?? "");
}

function readMetadata(metadata: unknown): Record<string, string> {
  if (!metadata || typeof metadata !== "object") {
    return {};
  }

  return Object.fromEntries(
    Object.entries(metadata as Record<string, unknown>).map(([key, value]) => [key, typeof value === "string" ? value : String(value ?? "")]),
  );
}

function readNodeText(node: unknown): string {
  if (!node || typeof node !== "object") {
    return "";
  }

  const candidate = node as {
    text?: unknown;
    getContent?: () => string;
  };

  if (typeof candidate.text === "string") {
    return candidate.text;
  }

  if (typeof candidate.getContent === "function") {
    return candidate.getContent();
  }

  return "";
}

function lexicalTieBreaker(query: string, title: string, url: string, content: string): number {
  const terms = extractQueryTerms(query);
  let score = 0;

  for (const term of terms) {
    if (title.includes(term)) score += 6;
    if (url.includes(term)) score += 2;
    if (content.includes(term)) score += 4;
  }

  return score;
}

function extractQueryTerms(query: string): string[] {
  const chineseTerms = query.match(/[一-鿿]{2,}/g) || [];
  const latinTerms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((term) => term.length >= 3);

  return Array.from(new Set([...chineseTerms, ...latinTerms]));
}

function getTaskPersistDir(taskId: string): string {
  return path.join(getLlamaIndexRootDir(), "tasks", taskId);
}

function getFilePersistDir(fileId: string): string {
  return path.join(getLlamaIndexRootDir(), "files", fileId);
}

function getLlamaIndexRootDir(): string {
  // 使用 __dirname 定位，避免 process.cwd() 从不同目录启动时路径错位
  return process.env.LLAMAINDEX_STORE_DIR || path.join(__dirname, "..", "..", "..", "..", "data", "llamaindex");
}

function ensurePersistDir(persistDir: string): void {
  fs.mkdirSync(persistDir, { recursive: true });
}

function sourceKey(sourceType: "web" | "file", value: string): string {
  return `${sourceType}:${value}`;
}

function safeReadSetting<T>(reader: () => T): T | null {
  try {
    return reader();
  } catch {
    return null;
  }
}
