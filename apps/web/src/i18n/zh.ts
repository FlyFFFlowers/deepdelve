import type { LocaleMessages } from "./types";

const zh: LocaleMessages = {
  app: {
    title: "DeepDelve",
    tagline: "AI 深度研究助手",
    description: "DeepDelve — 输入问题，自动搜索、分析、生成带来源引用的结构化报告",
    navNew: "新建研究",
    navHistory: "历史记录",
  },
  home: {
    heading: "DeepDelve",
    description: "输入一个研究问题，DeepDelve 将自动搜索网页、分析信息，并生成带引用来源的结构化报告。",
    placeholder: "例如：分析 AI coding agent 的市场机会...",
    button: "开始研究",
    starting: "正在启动研究...",
    failCreate: "启动研究失败",
    featureSearchTitle: "网页搜索",
    featureSearchDesc: "自动搜索与问题相关的网页信息。",
    featureAnalyzeTitle: "分析",
    featureAnalyzeDesc: "拆解问题并从多个来源综合分析。",
    featureReportTitle: "报告",
    featureReportDesc: "生成带引用来源的结构化报告。",
  },
  task: {
    status: "状态",
    agentSteps: "执行步骤",
    plan: "规划",
    failed: "研究失败，请换个问题重试。",
    followUp: "追问",
    you: "你",
    assistant: "助手",
    placeholder: "输入追问内容...",
    send: "发送",
    statusLabels: {
      pending: "等待中",
      planning: "规划中",
      searching: "搜索中",
      analyzing: "分析中",
      writing: "撰写中",
      done: "已完成",
      failed: "失败",
    },
  },
  history: {
    heading: "研究历史",
    empty: "暂无研究任务",
    startFirst: "开始你的第一次研究",
    token: "token",
  },
  file: {
    label: "参考文件（可选）",
  },
  report: {
    sources: "参考来源",
  },
  progress: {
    planning: "规划",
    searching: "搜索",
    analyzing: "分析中",
    writing: "撰写",
  },
  api: {
    failCreateTask: "创建任务失败",
    failGetTask: "任务未找到",
    failListTasks: "获取任务列表失败",
    failUpload: "上传失败",
    failConnection: "连接异常",
    failSendMessage: "发送消息失败",
  },
  lang: {
    shortLabel: "中",
    switchTo: "切换到英文",
  },
  misc: {
    remove: "删除",
    ellipsis: "…",
    colon: "：",
    sep: " · ",
  },
};

export default zh;
