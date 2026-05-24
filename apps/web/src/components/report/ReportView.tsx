"use client";

interface ReportViewProps {
  report: string;
}

export function ReportView({ report }: ReportViewProps) {
  return (
    <div className="prose prose-gray dark:prose-invert max-w-none">
      <div
        dangerouslySetInnerHTML={{ __html: renderMarkdown(report) }}
        className="text-gray-900 dark:text-gray-100"
      />
    </div>
  );
}

function renderMarkdown(md: string): string {
  let html = md
    // Headers
    .replace(/^### (.+)$/gm, "<h3 class='text-lg font-semibold mt-4 mb-2'>$1</h3>")
    .replace(/^## (.+)$/gm, "<h2 class='text-xl font-bold mt-6 mb-3'>$1</h2>")
    .replace(/^# (.+)$/gm, "<h1 class='text-2xl font-bold mt-6 mb-4'>$1</h1>")
    // Bold and italic
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    // Links
    .replace(/\[(.+?)\]\((.+?)\)/g, "<a href='$2' class='text-blue-600 dark:text-blue-400 hover:underline' target='_blank'>$1</a>")
    // Lists
    .replace(/^- (.+)$/gm, "<li class='ml-4 list-disc'>$1</li>")
    .replace(/^(\d+)\. (.+)$/gm, "<li class='ml-4 list-decimal'>$2</li>")
    // Code
    .replace(/`(.+?)`/g, "<code class='bg-gray-100 dark:bg-gray-800 px-1 py-0.5 rounded text-sm'>$1</code>")
    // Paragraphs
    .replace(/\n\n/g, "</p><p class='my-2'>");

  html = "<p class='my-2'>" + html + "</p>";

  return html;
}
