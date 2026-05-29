"use client";

import { type ReactNode } from "react";
import Link from "next/link";
import { LocaleProvider, useLocale } from "@/i18n";

function LangIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <line x1="2" y1="12" x2="22" y2="12" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </svg>
  );
}

function Header() {
  const { t, locale, setLocale } = useLocale();

  return (
    <header className="border-b border-gray-200 dark:border-gray-800">
      <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
        <Link href="/" className="text-lg font-bold tracking-tight">
          {t.app.title}
        </Link>
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
            {t.app.navNew}
          </Link>
          <Link href="/history" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
            {t.app.navHistory}
          </Link>
          <Link href="/settings" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
            {t.app.navSettings}
          </Link>
          <button
            onClick={() => setLocale(locale === "zh" ? "en" : "zh")}
            className="flex items-center gap-1 px-2 py-1 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors text-gray-500 hover:text-gray-900 dark:hover:text-gray-100"
            title={t.lang.switchTo}
          >
            <LangIcon />
            <span className="text-xs font-medium">{locale === "zh" ? "EN" : "中"}</span>
          </button>
        </nav>
      </div>
    </header>
  );
}

export function ClientLayout({ children }: { children: ReactNode }) {
  return (
    <LocaleProvider>
      <Header />
      <main className="flex-1 max-w-4xl mx-auto w-full px-4 py-8">
        {children}
      </main>
    </LocaleProvider>
  );
}
