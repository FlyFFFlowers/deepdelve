import type { Source } from "@deepdelve/agent-core";

export interface MemoryEntry {
  id: string;
  content: string;
  metadata: Record<string, string>;
  embedding?: number[];
  createdAt: string;
}

export class ConversationMemory {
  private messages: { role: "user" | "assistant" | "system"; content: string }[] = [];
  private sources: MemoryEntry[] = [];
  private plan: string = "";

  addMessage(role: "user" | "assistant" | "system", content: string): void {
    this.messages.push({ role, content });
  }

  getMessages(): { role: "user" | "assistant" | "system"; content: string }[] {
    return [...this.messages];
  }

  addSource(entry: { title: string; url: string; content: string }): void {
    this.sources.push({
      id: `source_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      content: entry.content,
      metadata: { title: entry.title, url: entry.url },
      createdAt: new Date().toISOString(),
    });
  }

  addPlan(planText: string): void {
    this.plan = planText;
  }

  getContext(): string {
    const parts: string[] = [];

    if (this.plan) {
      parts.push(`## Plan\n${this.plan}`);
    }

    if (this.sources.length > 0) {
      const sourcesText = this.sources
        .map(
          (s) =>
            `Source: ${s.metadata.title || "unknown"}\nURL: ${s.metadata.url || "N/A"}\n${s.content.slice(0, 3000)}`,
        )
        .join("\n\n---\n\n");
      parts.push(`## Collected Information\n${sourcesText}`);
    }

    return parts.join("\n\n");
  }

  getSources(): Source[] {
    return this.sources.map((s) => ({
      title: s.metadata.title || "unknown",
      url: s.metadata.url || "",
      snippet: s.content.slice(0, 200),
    }));
  }

  reset(): void {
    this.messages = [];
    this.sources = [];
    this.plan = "";
  }
}
