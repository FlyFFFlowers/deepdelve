"use client";

import type { TaskStatus } from "@/types";
import { useLocale } from "@/i18n";

interface ProgressBarProps {
  status: TaskStatus;
  message?: string;
}

const stepKeys = ["planning", "searching", "analyzing", "writing"] as const;

const statusOrder: Record<TaskStatus, number> = {
  pending: 0,
  planning: 1,
  searching: 2,
  analyzing: 3,
  writing: 4,
  done: 5,
  failed: -1,
};

export function ProgressBar({ status, message }: ProgressBarProps) {
  const { t } = useLocale();

  if (status === "done" || status === "failed" || status === "pending") return null;

  const currentIdx = statusOrder[status] || 0;

  return (
    <div className="w-full my-4">
      <div className="flex items-center justify-between mb-2">
        {stepKeys.map((key, i) => (
          <div key={key} className="flex items-center">
            <div
              className={`w-3 h-3 rounded-full ${
                i < currentIdx
                  ? "bg-green-500"
                  : i === currentIdx
                    ? "bg-blue-500 animate-pulse"
                    : "bg-gray-300 dark:bg-gray-600"
              }`}
            />
            <span
              className={`ml-1 text-xs ${
                i <= currentIdx ? "text-gray-900 dark:text-gray-100" : "text-gray-400"
              }`}
            >
              {t.progress[key]}
            </span>
            {i < stepKeys.length - 1 && (
              <div
                className={`w-8 h-0.5 mx-1 ${
                  i < currentIdx ? "bg-green-500" : "bg-gray-300 dark:bg-gray-600"
                }`}
              />
            )}
          </div>
        ))}
      </div>
      {message && <p className="text-sm text-gray-500 dark:text-gray-400 animate-pulse">{message}</p>}
    </div>
  );
}
