"use client";

import { useEffect, useState } from "react";
import { getModelSettings, updateModelSettings } from "@/lib/api";
import { useLocale } from "@/i18n";
import type { ModelSettings } from "@/types";

export default function SettingsPage() {
  const { t } = useLocale();
  const [settings, setSettings] = useState<ModelSettings | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [chatModel, setChatModel] = useState("");
  const [embeddingModel, setEmbeddingModel] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void loadSettings();
  }, []);

  async function loadSettings() {
    setLoading(true);
    setError("");
    try {
      const next = await getModelSettings();
      setSettings(next);
      setBaseUrl(next.baseUrl);
      setChatModel(next.chatModel);
      setEmbeddingModel(next.embeddingModel);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.api.failGetSettings);
    } finally {
      setLoading(false);
    }
  }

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
      setApiKey("");
      setMessage(t.settings.saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.api.failSaveSettings);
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
          <input
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder={t.settings.apiKeyPlaceholder}
            className="w-full rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
            autoComplete="off"
          />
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
