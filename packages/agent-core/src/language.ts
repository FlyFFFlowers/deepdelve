export function prefersChinese(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

export function getLanguageInstruction(text: string): string {
  if (prefersChinese(text)) {
    return "Respond in Simplified Chinese. Keep explanations, section headings, planning text, and search queries in Chinese unless an exact foreign term is necessary.";
  }

  return "Respond in the same language as the user's question. Keep the answer concise and professional.";
}
