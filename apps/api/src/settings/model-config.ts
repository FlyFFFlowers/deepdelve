import type Database from "better-sqlite3";

export type ModelSettings = {
  apiKey: string;
  apiKeyConfigured: boolean;
  baseUrl: string;
  chatModel: string;
  embeddingModel: string;
};

export type ModelSettingsInput = {
  apiKey?: string;
  baseUrl?: string;
  chatModel?: string;
  embeddingModel?: string;
};

const SETTING_KEYS = {
  apiKey: "llm.apiKey",
  baseUrl: "llm.baseUrl",
  chatModel: "llm.chatModel",
  embeddingModel: "llm.embeddingModel",
} as const;

const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_EMBEDDING_MODEL = "text-embedding-3-small";

export function getModelSettings(db: Database.Database): ModelSettings {
  const values = readSettings(db);
  const apiKey = values[SETTING_KEYS.apiKey] || process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY || "";

  return {
    apiKey,
    apiKeyConfigured: Boolean(apiKey),
    baseUrl: values[SETTING_KEYS.baseUrl] || process.env.LLM_BASE_URL || DEFAULT_BASE_URL,
    chatModel: values[SETTING_KEYS.chatModel] || process.env.LLM_MODEL || "gpt-4o-mini",
    embeddingModel: values[SETTING_KEYS.embeddingModel] || process.env.EMBEDDING_MODEL || DEFAULT_EMBEDDING_MODEL,
  };
}

export function updateModelSettings(db: Database.Database, input: ModelSettingsInput): ModelSettings {
  const now = new Date().toISOString();
  const updates: Array<[string, string]> = [];

  if (typeof input.apiKey === "string" && input.apiKey.trim()) {
    updates.push([SETTING_KEYS.apiKey, input.apiKey.trim()]);
  }
  if (typeof input.baseUrl === "string" && input.baseUrl.trim()) {
    updates.push([SETTING_KEYS.baseUrl, input.baseUrl.trim()]);
  }
  if (typeof input.chatModel === "string" && input.chatModel.trim()) {
    updates.push([SETTING_KEYS.chatModel, input.chatModel.trim()]);
  }
  if (typeof input.embeddingModel === "string" && input.embeddingModel.trim()) {
    updates.push([SETTING_KEYS.embeddingModel, input.embeddingModel.trim()]);
  }

  const stmt = db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  );

  const writeSettings = db.transaction((entries: Array<[string, string]>) => {
    for (const [key, value] of entries) {
      stmt.run(key, value, now);
    }
  });

  writeSettings(updates);
  applyModelSettingsToEnv(readSettings(db));

  return getModelSettings(db);
}

export function applyStoredModelSettings(db: Database.Database): void {
  applyModelSettingsToEnv(readSettings(db));
}

function readSettings(db: Database.Database): Record<string, string> {
  const rows = db.prepare("SELECT key, value FROM app_settings").all() as { key: string; value: string }[];
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

function applyModelSettingsToEnv(values: Record<string, string>): void {
  if (values[SETTING_KEYS.apiKey]) {
    process.env.OPENAI_API_KEY = values[SETTING_KEYS.apiKey];
  }
  if (values[SETTING_KEYS.baseUrl]) {
    process.env.LLM_BASE_URL = values[SETTING_KEYS.baseUrl];
  }
  if (values[SETTING_KEYS.chatModel]) {
    process.env.LLM_MODEL = values[SETTING_KEYS.chatModel];
  }
  if (values[SETTING_KEYS.embeddingModel]) {
    process.env.EMBEDDING_MODEL = values[SETTING_KEYS.embeddingModel];
  }
}
