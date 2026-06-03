"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { getTask, subscribeToTask, sendChatMessage } from "@/lib/api";
import { ProgressBar } from "@/components/chat/ProgressBar";
import { ReportView } from "@/components/report/ReportView";
import { SourceList } from "@/components/report/SourceList";
import { useLocale } from "@/i18n";
import type { Task, AgentStep, Source, ChatMessage, TaskStatus } from "@/types";

export default function TaskDetailPage() {
  const { t } = useLocale();
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [task, setTask] = useState<Task | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<TaskStatus>("pending");
  const [statusMessage, setStatusMessage] = useState("");
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [report, setReport] = useState<string | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");

  useEffect(() => {
    if (!id) {
      return;
    }

    let cleanup: (() => void) | undefined;
    let disposed = false;

    async function init() {
      try {
        const taskData = await getTask(id);
        if (disposed) {
          return;
        }
        setTask(taskData);
        setStatus(taskData.status);
        setSources(taskData.sources || []);
        setMessages(taskData.messages || []);
        setSteps(taskData.steps || []);

        if (taskData.status === "done" || taskData.status === "failed") {
          setReport(taskData.report || null);
          setLoading(false);
        } else if (taskData.status === "pending") {
          setLoading(false);
        } else {
          const unsubscribe = subscribeToTask(
            id,
            (s, msg) => {
              setStatus(s as TaskStatus);
              setStatusMessage(msg);
            },
            (step) => {
              setSteps((prev) => [...prev, step]);
            },
            (doneReport) => {
              setStatus("done");
              setReport(typeof doneReport === "string" ? doneReport : null);
              setLoading(false);
              getTask(id).then((td) => {
                setReport(td.report || (typeof doneReport === "string" ? doneReport : null));
                setSources(td.sources || []);
              });
            },
            (err) => {
              setError(err);
              setStatus("failed");
              setLoading(false);
            },
          );

          if (disposed) {
            unsubscribe();
            return;
          }

          cleanup = unsubscribe;
        }
      } catch (err) {
        if (disposed) {
          return;
        }
        setError(err instanceof Error ? err.message : t.api.failGetTask);
        setLoading(false);
      }
    }

    init();
    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [id, t.api.failGetTask]);

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;

    try {
      const msg = await sendChatMessage(id, chatInput);
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), task_id: id, role: "user" as const, content: chatInput, created_at: new Date().toISOString() },
        msg,
      ]);
      setChatInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : t.api.failSendMessage);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (error && !task) {
    return (
      <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-400">
        {error}
      </div>
    );
  }

  if (!task) return null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{task.question}</h1>
        <p className="text-sm text-gray-500 mt-1">
          {t.task.status}{t.misc.colon}<span className="font-medium">{t.task.statusLabels[status] || status}</span>
          {task.token_usage > 0 && `${t.misc.sep}${task.token_usage} ${t.history.token}`}
        </p>
      </div>

      {(status === "planning" || status === "searching" || status === "analyzing" || status === "writing") && (
        <ProgressBar status={status} message={statusMessage} />
      )}

      {steps.length > 0 && (
        <div className="p-4 bg-gray-50 dark:bg-gray-800/50 rounded-lg max-h-80 overflow-y-auto">
          <h3 className="text-sm font-semibold mb-2">{t.task.agentSteps}</h3>
          {steps.map((step, i) => (
            <div key={i} className="text-xs text-gray-600 dark:text-gray-400 py-1 border-b border-gray-200/60 dark:border-gray-700/50 last:border-b-0">
              {step.type === "tool_call" && step.toolCall && (
                <span>
                  &#128736; <strong>{step.toolCall.name}</strong>:{" "}
                  {JSON.stringify(step.toolCall.args).slice(0, 80)}
                </span>
              )}
              {step.type === "plan" && <span>&#128221; {t.task.plan}{t.misc.colon}{step.thought}</span>}
              {step.type === "write" && <span>&#128172; {step.content}</span>}
              {step.type === "error" && (
                <span className="text-red-500">&#10060; {step.content}</span>
              )}
            </div>
          ))}
        </div>
      )}

      {status === "failed" && !report && (
        <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-400">
          {t.task.failed}
        </div>
      )}

      {report && (
        <div className="border border-gray-200 dark:border-gray-800 rounded-lg p-6">
          <ReportView report={report} />
          <SourceList sources={sources} />
        </div>
      )}

      <div className="border border-gray-200 dark:border-gray-800 rounded-lg p-4">
        <h3 className="text-sm font-semibold mb-3">{t.task.followUp}</h3>

        {messages.length > 0 && (
          <div className="space-y-3 mb-4 max-h-60 overflow-y-auto">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`p-2 rounded-lg text-sm ${
                  msg.role === "user"
                    ? "bg-blue-50 dark:bg-blue-900/20 ml-8"
                    : "bg-gray-50 dark:bg-gray-800/50 mr-8"
                }`}
              >
                <p className="text-xs text-gray-500 mb-1">{msg.role === "user" ? t.task.you : t.task.assistant}</p>
                <p>{msg.content}</p>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleChatSubmit} className="flex gap-2">
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder={t.task.placeholder}
            className="flex-1 px-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={!chatInput.trim()}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {t.task.send}
          </button>
        </form>
      </div>
    </div>
  );
}
