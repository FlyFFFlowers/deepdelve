"use client";

import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from "react";
import type { Locale, LocaleMessages } from "./types";
import zh from "./zh";
import en from "./en";

const messages: Record<Locale, LocaleMessages> = { zh, en };

interface LocaleContextValue {
  locale: Locale;
  t: LocaleMessages;
  setLocale: (l: Locale) => void;
}

export const LocaleContext = createContext<LocaleContextValue>({
  locale: "zh",
  t: zh,
  setLocale: () => {},
});

function getInitialLocale(): Locale {
  if (typeof window !== "undefined") {
    const stored = localStorage.getItem("locale");
    if (stored === "en" || stored === "zh") return stored;
    const nav = navigator.language.toLowerCase();
    return nav.startsWith("zh") ? "zh" : "en";
  }
  return "zh";
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(getInitialLocale);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    localStorage.setItem("locale", l);
  }, []);

  return (
    <LocaleContext.Provider value={{ locale, t: messages[locale], setLocale }}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  return useContext(LocaleContext);
}

export function getMessages(): LocaleMessages {
  if (typeof window !== "undefined") {
    const stored = localStorage.getItem("locale");
    return stored === "en" ? en : zh;
  }
  return zh;
}

export function getLocale(): Locale {
  if (typeof window !== "undefined") {
    const stored = localStorage.getItem("locale");
    if (stored === "en" || stored === "zh") return stored;
  }
  return "zh";
}
