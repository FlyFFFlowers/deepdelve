import type { ToolDefinition, ToolResult } from "@deepdelve/tools";

export type TaskStatus =
  | "pending"
  | "planning"
  | "searching"
  | "analyzing"
  | "writing"
  | "done"
  | "failed";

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

export interface Source {
  title: string;
  url: string;
  snippet: string;
}

export interface ReportSection {
  heading: string;
  content: string;
}

export interface ResearchReport {
  title: string;
  summary: string;
  sections: ReportSection[];
  sources: Source[];
  markdown?: string;
  generatedAt: string;
  tokenUsage: number;
}

export interface UploadedFile {
  name: string;
  path: string;
  content: string;
}

export interface RetrievedContextChunk {
  title: string;
  url: string;
  content: string;
  score: number;
  sourceType: "web" | "file";
}

export interface SubQuestion {
  question: string;
  searchQueries: string[];
}

export interface PlanOutput {
  subQuestions: SubQuestion[];
  overallApproach: string;
}

export interface AgentConfig {
  maxSteps: number;
  maxTokensPerStep: number;
  maxTotalTokens: number;
  maxSearchResults: number;
  maxConcurrentRequests: number;
  timeoutPerStep: number;
  retryCount: number;
  model: string;
}

export const DEFAULT_CONFIG: AgentConfig = {
  maxSteps: 15,
  maxTokensPerStep: 8000,
  maxTotalTokens: 100000,
  maxSearchResults: 5,
  maxConcurrentRequests: 3,
  timeoutPerStep: 30000,
  retryCount: 2,
  model: "gpt-4o-mini",
};

export interface AgentContext {
  goal: string;
  plan?: PlanOutput;
  files: UploadedFile[];
  steps: AgentStep[];
  sources: Source[];
  totalTokens: number;
  collectedContent: string[];
}

export type StatusCallback = (status: TaskStatus, message: string) => void;
export type StepCallback = (step: AgentStep) => void;
