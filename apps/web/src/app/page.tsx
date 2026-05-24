"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChatInput } from "@/components/chat/ChatInput";
import { FileUpload } from "@/components/file/FileUpload";
import { createTask } from "@/lib/api";
import { useLocale } from "@/i18n";
import type { UploadedFile } from "@/types";

export default function HomePage() {
  const router = useRouter();
  const { t } = useLocale();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [files, setFiles] = useState<UploadedFile[]>([]);

  const handleSubmit = async (question: string) => {
    setLoading(true);
    setError("");
    try {
      const fileIds = files.map((f) => f.id);
      const result = await createTask(question, fileIds.length > 0 ? fileIds : undefined);
      router.push(`/task/${result.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.home.failCreate);
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh]">
      <div className="w-full max-w-2xl text-center mb-8">
        <h1 className="text-3xl font-bold mb-3">{t.home.heading}</h1>
        <p className="text-gray-500 dark:text-gray-400">{t.home.description}</p>
      </div>

      <div className="w-full max-w-2xl space-y-4">
        <ChatInput onSubmit={handleSubmit} disabled={loading} placeholder={t.home.placeholder} />

        <FileUpload />

        {loading && (
          <div className="text-center py-4">
            <div className="inline-block animate-spin rounded-full h-6 w-6 border-2 border-blue-600 border-t-transparent" />
            <p className="text-sm text-gray-500 mt-2">{t.home.starting}</p>
          </div>
        )}

        {error && (
          <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-400 text-sm">
            {error}
          </div>
        )}
      </div>

      <div className="mt-16 grid grid-cols-1 sm:grid-cols-3 gap-4 w-full max-w-2xl">
        {(["featureSearch", "featureAnalyze", "featureReport"] as const).map((key, i) => (
          <div key={key} className="p-4 border border-gray-200 dark:border-gray-800 rounded-lg">
            <div className="text-lg mb-1">{["&#128269;","&#128202;","&#128196;"][i].replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))}</div>
            <h3 className="font-medium text-sm mb-1">{t.home[`${key}Title` as keyof typeof t.home]}</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">{t.home[`${key}Desc` as keyof typeof t.home]}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
