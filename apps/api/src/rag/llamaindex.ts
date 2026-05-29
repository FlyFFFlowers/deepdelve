import {
  type BaseEmbedding,
  Document,
  SentenceSplitter,
  Settings,
  VectorStoreIndex,
} from "llamaindex";

export type RAGDocument = {
  id: string;
  title: string;
  url: string;
  content: string;
  sourceType: "web" | "file";
};

export type RetrievedRAGChunk = {
  id: string;
  title: string;
  url: string;
  content: string;
  score: number;
  sourceType: "web" | "file";
};

const EMBEDDING_DIMENSION = 64;

export async function retrieveWithLlamaIndex(
  docs: RAGDocument[],
  query: string,
  topK: number,
): Promise<RetrievedRAGChunk[]> {
  if (docs.length === 0) {
    return [];
  }

  const previousNodeParser = safeReadSetting(() => Settings.nodeParser);
  const previousChunkSize = Settings.chunkSize;
  const previousChunkOverlap = Settings.chunkOverlap;

  try {
    Settings.embedModel = createLocalEmbedModel() as unknown as BaseEmbedding;
    Settings.nodeParser = new SentenceSplitter({ chunkSize: 512, chunkOverlap: 64 });
    Settings.chunkSize = 512;
    Settings.chunkOverlap = 64;

    const documents = docs.map(
      (doc) =>
        new Document({
          id_: doc.id,
          text: doc.content,
          metadata: {
            title: doc.title,
            url: doc.url,
            sourceType: doc.sourceType,
            sourceId: doc.id,
          },
        }),
    );

    const index = await VectorStoreIndex.fromDocuments(documents);
    const retriever = index.asRetriever({ similarityTopK: topK * 2 });
    const results = await retriever.retrieve({ query });

    const deduped = new Map<string, RetrievedRAGChunk>();
    for (const result of results) {
      const metadata = readMetadata(result.node?.metadata);
      const content = readNodeText(result.node);
      const sourceId = metadata.sourceId || result.node?.id_ || crypto.randomUUID();

      if (!content.trim()) {
        continue;
      }

      const candidate: RetrievedRAGChunk = {
        id: sourceId,
        title: metadata.title || "Untitled source",
        url: metadata.url || "",
        content,
        score: typeof result.score === "number" ? result.score : lexicalTieBreaker(query, metadata.title || "", metadata.url || "", content),
        sourceType: metadata.sourceType === "file" ? "file" : "web",
      };

      const existing = deduped.get(candidate.id);
      if (!existing || candidate.score > existing.score) {
        deduped.set(candidate.id, candidate);
      }
    }

    return Array.from(deduped.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  } finally {
    if (previousNodeParser) {
      Settings.nodeParser = previousNodeParser;
    }
    Settings.chunkSize = previousChunkSize;
    Settings.chunkOverlap = previousChunkOverlap;
  }
}

function createLocalEmbedModel(): {
  (nodes: Array<{ text?: string; getContent?: () => string; embedding?: number[] | undefined }>): Promise<void>;
  getQueryEmbedding: (query: unknown) => Promise<number[]>;
} {
  const embedModel = async (nodes: Array<{ text?: string; getContent?: () => string; embedding?: number[] | undefined }>): Promise<void> => {
    for (const node of nodes) {
      const text = typeof node.text === "string"
        ? node.text
        : typeof node.getContent === "function"
          ? node.getContent()
          : "";
      node.embedding = localEmbedding(text);
    }
  };

  embedModel.getQueryEmbedding = async (query: unknown): Promise<number[]> => {
    const text = normalizeQueryInput(query);
    return localEmbedding(text);
  };

  return embedModel;
}

function localEmbedding(text: string): number[] {
  const vector = Array.from({ length: EMBEDDING_DIMENSION }, () => 0);

  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    vector[index % EMBEDDING_DIMENSION] += code;
    vector[(index * 7) % EMBEDDING_DIMENSION] += code / 255;
  }

  return vector;
}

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

function safeReadSetting<T>(reader: () => T): T | null {
  try {
    return reader();
  } catch {
    return null;
  }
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
  const chineseTerms = query.match(/[\u4e00-\u9fff]{2,}/g) || [];
  const latinTerms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((term) => term.length >= 3);

  return Array.from(new Set([...chineseTerms, ...latinTerms]));
}
