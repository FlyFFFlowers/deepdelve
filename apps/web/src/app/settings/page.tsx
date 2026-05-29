"use client";

import { useEffect, useState } from "react";
import { getModelSettings, updateModelSettings } from "@/lib/api";
import { useLocale } from "@/i18n";
import type { ModelSettings } from "@/types";

export default function SettingsPage() {
  const { t } = useLocale();
  const [settings, setSettings] = useState<ModelSettings | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [baseUrl, setBaseUrl] = useState("");
  const [chatModel, setChatModel] = useState("");
  const [embeddingModel, setEmbeddingModel] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadSettings() {
      setLoading(true);
      setError("");
      try {
        const next = await getModelSettings();
        if (cancelled) {
          return;
        }

        setSettings(next);
        setApiKey(next.apiKey);
        setBaseUrl(next.baseUrl);
        setChatModel(next.chatModel);
        setEmbeddingModel(next.embeddingModel);
      } catch (err) {
        if (!cancelled) {
          setError(getSettingsErrorMessage(err, t.api.failGetSettings, t.api.failReachSettingsService));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadSettings();

    return () => {
      cancelled = true;
    };
  }, [t.api.failGetSettings, t.api.failReachSettingsService]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");

    try {
      const next = await updateModelSettings({
        apiKey: apiKey.trim() || undefined,
        baseUrl,
        chatModel,
        embeddingModel,
      });
      setSettings(next);
      setApiKey(next.apiKey);
      setMessage(t.settings.saved);
    } catch (err) {
      setError(getSettingsErrorMessage(err, t.api.failSaveSettings, t.api.failReachSettingsService));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold mb-2">{t.settings.heading}</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">{t.settings.description}</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5 border border-gray-200 dark:border-gray-800 rounded-lg p-5">
        <div className="text-sm">
          <span className={settings?.apiKeyConfigured ? "text-green-600 dark:text-green-400" : "text-amber-600 dark:text-amber-400"}>
            {settings?.apiKeyConfigured ? t.settings.apiKeyConfigured : t.settings.apiKeyMissing}
          </span>
        </div>

        <label className="block space-y-2">
          <span className="text-sm font-medium">{t.settings.apiKey}</span>
          <div className="relative">
            <input
              type={showApiKey ? "text" : "password"}
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={t.settings.apiKeyPlaceholder}
              className="w-full rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 px-3 py-2 pr-11 text-sm outline-none focus:ring-2 focus:ring-blue-500"
              autoComplete="off"
            />
            <button
              type="button"
              onClick={() => setShowApiKey((value) => !value)}
              aria-label={showApiKey ? t.settings.hideApiKey : t.settings.showApiKey}
              title={showApiKey ? t.settings.hideApiKey : t.settings.showApiKey}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-gray-500 transition-colors hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            >
              {showApiKey ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
        </label>

        <label className="block space-y-2">
          <span className="text-sm font-medium">{t.settings.baseUrl}</span>
          <input
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
            disabled={loading}
            className="w-full rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
          />
        </label>

        <label className="block space-y-2">
          <span className="text-sm font-medium">{t.settings.chatModel}</span>
          <input
            value={chatModel}
            onChange={(event) => setChatModel(event.target.value)}
            disabled={loading}
            className="w-full rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
          />
        </label>

        <label className="block space-y-2">
          <span className="text-sm font-medium">{t.settings.embeddingModel}</span>
          <input
            value={embeddingModel}
            onChange={(event) => setEmbeddingModel(event.target.value)}
            disabled={loading}
            className="w-full rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
          />
        </label>

        <p className="text-xs text-gray-500 dark:text-gray-400">{t.settings.note}</p>

        {message && <div className="text-sm text-green-600 dark:text-green-400">{message}</div>}
        {error && <div className="text-sm text-red-600 dark:text-red-400">{error}</div>}

        <button
          type="submit"
          disabled={loading || saving}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {saving ? t.settings.saving : t.settings.save}
        </button>
      </form>
    </div>
  );
}

function getSettingsErrorMessage(err: unknown, fallback: string, reachabilityHint: string): string {
  if (!(err instanceof Error)) {
    return fallback;
  }

  if (err.message === "Failed to fetch") {
    return reachabilityHint;
  }

  return err.message || fallback;
}

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
      <path d="M3 3l18 18" />
      <path d="M10.6 10.7A3 3 0 0 0 12 15a3 3 0 0 0 2.3-1.1" />
      <path d="M9.9 5.1A11 11 0 0 1 12 5c6.5 0 10 7 10 7a18.7 18.7 0 0 1-4 4.9" />
      <path d="M6.7 6.8C4.1 8.6 2 12 2 12s3.5 6 10 6a10.7 10.7 0 0 0 4-.8" />
    </svg>
  );
}
