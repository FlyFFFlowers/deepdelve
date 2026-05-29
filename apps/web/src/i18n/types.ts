export interface LocaleMessages {
  app: {
    title: string;
    tagline: string;
    description: string;
    navNew: string;
    navHistory: string;
    navSettings: string;
  };
  home: {
    heading: string;
    description: string;
    placeholder: string;
    button: string;
    starting: string;
    failCreate: string;
    featureSearchTitle: string;
    featureSearchDesc: string;
    featureAnalyzeTitle: string;
    featureAnalyzeDesc: string;
    featureReportTitle: string;
    featureReportDesc: string;
  };
  task: {
    status: string;
    agentSteps: string;
    plan: string;
    failed: string;
    followUp: string;
    you: string;
    assistant: string;
    placeholder: string;
    send: string;
    statusLabels: Record<string, string>;
  };
  history: {
    heading: string;
    empty: string;
    startFirst: string;
    token: string;
  };
  file: {
    label: string;
  };
  report: {
    sources: string;
  };
  progress: {
    planning: string;
    searching: string;
    analyzing: string;
    writing: string;
  };
  api: {
    failCreateTask: string;
    failGetTask: string;
    failListTasks: string;
    failUpload: string;
    failConnection: string;
    failSendMessage: string;
    failGetSettings: string;
    failSaveSettings: string;
    failReachSettingsService: string;
  };
  settings: {
    heading: string;
    description: string;
    apiKey: string;
    apiKeyPlaceholder: string;
    apiKeyConfigured: string;
    apiKeyMissing: string;
    showApiKey: string;
    hideApiKey: string;
    baseUrl: string;
    chatModel: string;
    embeddingModel: string;
    save: string;
    saving: string;
    saved: string;
    note: string;
  };
  lang: {
    shortLabel: string;
    switchTo: string;
  };
  misc: {
    remove: string;
    ellipsis: string;
    colon: string;
    sep: string;
  };
}

export type Locale = "zh" | "en";
