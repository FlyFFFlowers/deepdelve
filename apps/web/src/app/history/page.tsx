"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { listTasks } from "@/lib/api";
import { useLocale } from "@/i18n";
import type { Task } from "@/types";

export default function HistoryPage() {
  const { t } = useLocale();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listTasks()
      .then(setTasks)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const statusColor = (status: string) => {
    switch (status) {
      case "done":
        return "text-green-600 bg-green-50 dark:bg-green-900/20";
      case "failed":
        return "text-red-600 bg-red-50 dark:bg-red-900/20";
      case "pending":
        return "text-gray-600 bg-gray-100 dark:bg-gray-800";
      default:
        return "text-blue-600 bg-blue-50 dark:bg-blue-900/20";
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">{t.history.heading}</h1>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-6 w-6 border-2 border-blue-600 border-t-transparent" />
        </div>
      ) : tasks.length === 0 ? (
        <div className="text-center py-12 text-gray-500">
          <p className="text-lg mb-2">{t.history.empty}</p>
          <Link href="/" className="text-blue-600 hover:underline text-sm">
            {t.history.startFirst}
          </Link>
        </div>
      ) : (
        <div className="space-y-2">
          {tasks.map((task) => (
            <Link
              key={task.id}
              href={`/task/${task.id}`}
              className="block p-4 border border-gray-200 dark:border-gray-800 rounded-lg hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <h3 className="font-medium truncate">{task.question}</h3>
                  <p className="text-xs text-gray-500 mt-1">
                    {new Date(task.created_at).toLocaleString()}
                    {task.token_usage > 0 && `${t.misc.sep}${task.token_usage} ${t.history.token}`}
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${statusColor(task.status)}`}
                >
                  {t.task.statusLabels[task.status] || task.status}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
