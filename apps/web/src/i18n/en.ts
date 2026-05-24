import type { LocaleMessages } from "./types";

const en: LocaleMessages = {
  app: {
    title: "DeepDelve",
    tagline: "AI Research Assistant",
    description: "DeepDelve — AI-powered research assistant. Enter a question, and it searches the web, analyzes findings, and generates structured reports with citations.",
    navNew: "New Research",
    navHistory: "History",
  },
  home: {
    heading: "DeepDelve",
    description: "Enter a research question and DeepDelve will search the web, analyze information, and generate a structured report with sources.",
    placeholder: "e.g. Analyze the market opportunity for AI coding agents...",
    button: "Research",
    starting: "Starting research...",
    failCreate: "Failed to start research",
    featureSearchTitle: "Web Search",
    featureSearchDesc: "Automatically searches the web for relevant information about your question.",
    featureAnalyzeTitle: "Analysis",
    featureAnalyzeDesc: "Breaks down the question and analyzes findings from multiple sources.",
    featureReportTitle: "Report",
    featureReportDesc: "Generates a structured report with source citations you can review.",
  },
  task: {
    status: "Status",
    agentSteps: "DeepDelve Steps",
    plan: "Plan",
    failed: "Research failed. Please try again with a different question.",
    followUp: "Follow-up Questions",
    you: "You",
    assistant: "Assistant",
    placeholder: "Ask a follow-up question...",
    send: "Send",
    statusLabels: {
      pending: "Pending",
      planning: "Planning",
      searching: "Searching",
      analyzing: "Analyzing",
      writing: "Writing",
      done: "Done",
      failed: "Failed",
    },
  },
  history: {
    heading: "Research History",
    empty: "No research tasks yet",
    startFirst: "Start your first research",
    token: "tokens",
  },
  file: {
    label: "Reference Files (optional)",
  },
  report: {
    sources: "Sources",
  },
  progress: {
    planning: "Planning",
    searching: "Searching",
    analyzing: "Analyzing",
    writing: "Writing",
  },
  api: {
    failCreateTask: "Failed to create task",
    failGetTask: "Task not found",
    failListTasks: "Failed to fetch tasks",
    failUpload: "Upload failed",
    failConnection: "Connection error",
    failSendMessage: "Failed to send message",
  },
  lang: {
    shortLabel: "EN",
    switchTo: "Switch to Chinese",
  },
  misc: {
    remove: "Remove",
    ellipsis: "...",
    colon: ": ",
    sep: " · ",
  },
};

export default en;
