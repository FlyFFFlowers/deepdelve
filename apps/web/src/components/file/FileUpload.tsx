"use client";

import { useState } from "react";
import type { UploadedFile } from "@/types";
import { uploadFile } from "@/lib/api";
import { useLocale } from "@/i18n";

interface FileUploadProps {
  onFilesChange?: (files: UploadedFile[]) => void;
}

export function FileUpload({ onFilesChange }: FileUploadProps) {
  const { t } = useLocale();
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [uploading, setUploading] = useState(false);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files;
    if (!selected || selected.length === 0) return;

    setUploading(true);
    const uploaded: UploadedFile[] = [];

    for (const file of Array.from(selected)) {
      try {
        const result = await uploadFile(file);
        uploaded.push(result);
      } catch (err) {
        console.error("Upload failed:", err);
      }
    }

    const updated = [...files, ...uploaded];
    setFiles(updated);
    onFilesChange?.(updated);
    setUploading(false);
  };

  const removeFile = (id: string) => {
    const updated = files.filter((f) => f.id !== id);
    setFiles(updated);
    onFilesChange?.(updated);
  };

  return (
    <div className="w-full">
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
        {t.file.label}
      </label>
      <input
        type="file"
        multiple
        accept=".pdf,.md,.txt,.markdown"
        onChange={handleUpload}
        disabled={uploading}
        className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 dark:file:bg-gray-700 dark:file:text-blue-300"
      />
      {files.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {files.map((f) => (
            <span
              key={f.id}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs bg-gray-100 dark:bg-gray-700 rounded-full"
            >
              {f.originalName}
              <button
                onClick={() => removeFile(f.id)}
                className="text-gray-400 hover:text-red-500 ml-1"
                title={t.misc.remove}
              >
                x
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
