import { getMessages } from "@/i18n";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

function t() {
  return getMessages().api;
}

export async function createTask(question: string, fileIds?: string[]): Promise<{ id: string; status: string }> {
  const res = await fetch(`${API_URL}/api/tasks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, files: fileIds }),
  });
  if (!res.ok) throw new Error(t().failCreateTask);
  return res.json();
}

export async function getTask(id: string): Promise<import("@/types").Task> {
  const res = await fetch(`${API_URL}/api/tasks/${id}`);
  if (!res.ok) throw new Error(t().failGetTask);
  return res.json();
}

export async function listTasks(): Promise<import("@/types").Task[]> {
  const res = await fetch(`${API_URL}/api/tasks`);
  if (!res.ok) throw new Error(t().failListTasks);
  return res.json();
}

export async function uploadFile(file: File): Promise<import("@/types").UploadedFile> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${API_URL}/api/files/upload`, {
    method: "POST",
    body: formData,
  });
  if (!res.ok) throw new Error(t().failUpload);
  return res.json();
}

export function subscribeToTask(
  id: string,
  onStatus: (status: string, message: string) => void,
  onStep: (step: import("@/types").AgentStep) => void,
  onDone: (report: string | null) => void,
  onError: (error: string) => void,
): () => void {
  const eventSource = new EventSource(`${API_URL}/api/tasks/${id}/stream`);

  eventSource.addEventListener("status", (e: MessageEvent) => {
    const data = JSON.parse(e.data);
    onStatus(data.status, data.message);
  });

  eventSource.addEventListener("step", (e: MessageEvent) => {
    const data = JSON.parse(e.data);
    onStep(data);
  });

  eventSource.addEventListener("done", (e: MessageEvent) => {
    const data = JSON.parse(e.data);
    onDone(typeof data.report === "string" ? data.report : null);
    eventSource.close();
  });

  eventSource.addEventListener("error", (e: MessageEvent) => {
    try {
      const data = JSON.parse(e.data);
      onError(data.error);
    } catch {
      onError(getMessages().api.failConnection);
    }
    eventSource.close();
  });

  return () => eventSource.close();
}

export async function sendChatMessage(taskId: string, message: string): Promise<import("@/types").ChatMessage> {
  const res = await fetch(`${API_URL}/api/tasks/${taskId}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });
  if (!res.ok) throw new Error(t().failSendMessage);
  return res.json();
}

export async function getModelSettings(): Promise<import("@/types").ModelSettings> {
  const res = await fetch(`${API_URL}/api/settings/model`);
  if (!res.ok) throw new Error(t().failGetSettings);
  return res.json();
}

export async function updateModelSettings(input: import("@/types").ModelSettingsUpdate): Promise<import("@/types").ModelSettings> {
  const res = await fetch(`${API_URL}/api/settings/model`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(t().failSaveSettings);
  return res.json();
}
