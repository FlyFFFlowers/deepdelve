export interface Task {
  id: string;
  title: string;
  question: string;
  status: TaskStatus;
  report: string | null;
  sources: Source[];
  token_usage: number;
  tool_calls: number;
  created_at: string;
  updated_at: string;
  messages?: ChatMessage[];
}

export type TaskStatus =
  | "pending"
  | "planning"
  | "searching"
  | "analyzing"
  | "writing"
  | "done"
  | "failed";

export interface Source {
  title: string;
  url: string;
  snippet: string;
  sourceType: "file" | "web";
}

export interface ChatMessage {
  id: string;
  task_id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

export interface AgentStep {
  type: "plan" | "tool_call" | "write" | "error";
  thought?: string;
  toolCall?: {
    name: string;
    args: Record<string, unknown>;
  };
  toolResult?: string;
  content?: string;
}

export interface UploadedFile {
  id: string;
  filename: string;
  originalName: string;
  size: number;
  createdAt: string;
}

export interface ModelSettings {
  apiKey: string;
  apiKeyConfigured: boolean;
  baseUrl: string;
  chatModel: string;
  embeddingModel: string;
}

export interface ModelSettingsUpdate {
  apiKey?: string;
  baseUrl?: string;
  chatModel?: string;
  embeddingModel?: string;
}
