import type { AgentConfig } from "./types.js";
import { DEFAULT_CONFIG } from "./types.js";

let config: AgentConfig = { ...DEFAULT_CONFIG };

export function getConfig(): AgentConfig {
  return config;
}

export function updateConfig(updates: Partial<AgentConfig>): void {
  config = { ...config, ...updates };
}

export function getApiKey(): string {
  const key = process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY || "";
  return key;
}

export function getBaseUrl(): string {
  return process.env.LLM_BASE_URL || "https://api.openai.com/v1";
}

export function getModel(): string {
  return process.env.LLM_MODEL || config.model;
}
