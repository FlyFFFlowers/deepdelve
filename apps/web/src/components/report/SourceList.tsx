"use client";

import type { Source } from "@/types";
import { useLocale } from "@/i18n";

interface SourceListProps {
  sources: Source[];
}

export function SourceList({ sources }: SourceListProps) {
  const { t } = useLocale();

  if (sources.length === 0) return null;

  return (
    <div className="mt-6 p-4 bg-gray-50 dark:bg-gray-800/50 rounded-lg">
      <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
        {t.report.sources} ({sources.length})
      </h3>
      <ul className="space-y-1">
        {sources.map((source, i) => (
          <li key={i} className="text-sm">
            {source.url ? (
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 dark:text-blue-400 hover:underline"
              >
                {i + 1}. {source.title || source.url}
              </a>
            ) : (
              <span className="text-gray-600 dark:text-gray-400">
                {i + 1}. {source.title}
              </span>
            )}
            {source.snippet && (
              <p className="text-xs text-gray-500 dark:text-gray-500 mt-0.5 ml-4">
                {source.snippet.slice(0, 150)}{t.misc.ellipsis}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
