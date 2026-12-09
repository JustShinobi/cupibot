import type {
  AiProviderId,
  AppMode,
  BootstrapProgress,
  GeminiModelOption,
  LogEntry,
  OpenAiModelOption,
  PendingReplyEntry,
  RunCupiBotResult,
  SwipeProgress,
  UiLanguage,
} from "./types.js";
import type {
  UpdatePhase,
  UpdateState,
  UpdateTargetKind,
  UpdateUnsupportedReason,
} from "./updater.js";

export type {
  AiProviderId,
  AppMode,
  BootstrapProgress,
  ContactKind,
  GeminiModelOption,
  GeminiThinkingLevel,
  LogEntry,
  OpenAiModelOption,
  PendingReplyEntry,
  RunCupiBotResult,
  SwipeProgress,
  UiLanguage,
} from "./types.js";
export type {
  UpdatePhase,
  UpdateState,
  UpdateTargetKind,
  UpdateUnsupportedReason,
};

export const IPC_CHANNELS = {
  CONFIG_READ_ENV: "config:readEnv",
  CONFIG_WRITE_ENV: "config:writeEnv",
  CONFIG_GET_UI_LANGUAGE: "config:getUiLanguage",
  CONFIG_SET_UI_LANGUAGE: "config:setUiLanguage",
  CONFIG_LIST_GEMINI_MODELS: "config:listGeminiModels",
  CONFIG_LIST_OPENAI_MODELS: "config:listOpenAiModels",
  CONFIG_READ_JSON: "config:readJson",
  CONFIG_READ_EXAMPLE_JSON: "config:readExampleJson",
  CONFIG_WRITE_JSON: "config:writeJson",
  CONFIG_VALIDATE: "config:validate",
  CONFIG_SETUP: "config:setup",
  CONFIG_LIST_JSON: "config:listJson",
  DATA_LIST_CONVERSATIONS: "data:listConversations",
  DATA_READ_CONVERSATION: "data:readConversation",
  DATA_READ_HISTORICAL: "data:readHistorical",
  DATA_READ_INSTAGRAMS: "data:readInstagrams",
  DATA_READ_UNMATCHES: "data:readUnmatches",
  DATA_READ_RUNTIME_CONTEXT: "data:readRuntimeContext",
  DATA_ANSWER_RUNTIME_QUESTION: "data:answerRuntimeQuestion",
  DATA_DELETE_RUNTIME_QUESTION: "data:deleteRuntimeQuestion",
  DATA_READ_PENDING_REPLIES: "data:readPendingReplies",
  DATA_APPROVE_PENDING_REPLY: "data:approvePendingReply",
  DATA_DISMISS_PENDING_REPLY: "data:dismissPendingReply",
  DATA_READ_ANALYSIS: "data:readAnalysisReport",
  PLAYGROUND_TEST_PROFILE: "playground:testProfile",
  PLAYGROUND_TEST_CHAT: "playground:testChat",
  BOOTSTRAP_CHECK: "bootstrap:check",
  BOOTSTRAP_RUN: "bootstrap:run",
  BOOTSTRAP_PROGRESS: "bootstrap:progress",
  CUPIBOT_RUN: "cupibot:run",
  CUPIBOT_BROWSER_LOGIN: "cupibot:browserLogin",
  CUPIBOT_BROWSER_SESSION_STATUS: "cupibot:browserSessionStatus",
  CUPIBOT_BROWSER_LOGIN_COMPLETE: "cupibot:browserLoginComplete",
  CUPIBOT_ABORT: "cupibot:abort",
  CUPIBOT_GET_DATA_DIR: "cupibot:getDataDir",
  CUPIBOT_LOG: "cupibot:log",
  CUPIBOT_PROGRESS: "cupibot:progress",
  CUPIBOT_COMPLETE: "cupibot:complete",
  UPDATER_GET_STATE: "updater:getState",
  UPDATER_CHECK: "updater:check",
  UPDATER_DOWNLOAD_AND_INSTALL: "updater:downloadAndInstall",
  UPDATER_INSTALL_READY: "updater:installReady",
  UPDATER_STATE: "updater:state",
} as const;

export interface EnvVariable {
  key: string;
  value: string;
  comment?: string;
  leadingComments?: string[];
}

export interface ConfigJsonFile {
  relativePath: string;
  label: string;
}

export interface BootstrapStatus {
  chromium: boolean;
  ollama: boolean;
  aiProvider: AiProviderId;
  geminiApiKeyConfigured: boolean;
  geminiModelsConfigured: boolean;
  openAiConfigured?: boolean;
}

export interface ConversationListItem {
  fileName: string;
  name: string;
  platformId: string;
  messageCount: number;
}

export interface AnalysisReportData {
  markdown: string | null;
  metrics: unknown | null;
}

export interface BrowserSessionStatus {
  tinder: boolean;
  bumble: boolean;
}

export interface AnswerRuntimeQuestionInput {
  question: string;
  answer: string;
  promoteToPersonalContext?: boolean;
}

export interface ApprovePendingReplyInput {
  id: string;
  editedMessage?: string;
}

export interface PlaygroundProfileInput {
  name: string;
  age: string;
  bio: string;
  photos: string[];
}

export interface PlaygroundProfileResult {
  approved: boolean;
  rejectedBy?: string;
  score?: number;
  reason?: string;
  visualHook?: string;
  opener: string;
  durationMs: number;
}

export interface PlaygroundChatInput {
  matchName: string;
  matchAge?: string;
  matchBio?: string;
  messages: Array<{ sender: "me" | "them"; content: string }>;
}

export interface PlaygroundChatResult {
  reply: string;
  unknownQuestions: string[];
  durationMs: number;
}

export interface CupiBotApi {
  getDataDir(): Promise<string>;
  readEnv(): Promise<EnvVariable[]>;
  writeEnv(variables: EnvVariable[]): Promise<void>;
  getUiLanguage(): Promise<UiLanguage>;
  setUiLanguage(language: UiLanguage): Promise<void>;
  listGeminiModels(apiKey: string, baseUrl?: string): Promise<GeminiModelOption[]>;
  listOpenAiModels(apiKey: string, baseUrl?: string): Promise<OpenAiModelOption[]>;
  listJsonConfigs(): Promise<ConfigJsonFile[]>;
  readJson(relativePath: string): Promise<string>;
  readExampleJson(relativePath: string): Promise<string>;
  writeJson(relativePath: string, content: string): Promise<void>;
  validateConfig(): Promise<{ ok: boolean; errors: string[] }>;
  setupConfig(): Promise<void>;
  listConversations(): Promise<ConversationListItem[]>;
  readConversation(fileName: string): Promise<unknown[]>;
  readHistorical(): Promise<unknown>;
  readInstagrams(): Promise<unknown[]>;
  readUnmatches(): Promise<unknown[]>;
  readRuntimeContext(): Promise<unknown[]>;
  answerRuntimeQuestion(input: AnswerRuntimeQuestionInput): Promise<void>;
  deleteRuntimeQuestion(question: string): Promise<void>;
  readPendingReplies(): Promise<PendingReplyEntry[]>;
  approvePendingReply(input: ApprovePendingReplyInput): Promise<PendingReplyEntry | null>;
  dismissPendingReply(id: string): Promise<boolean>;
  readAnalysisReport(): Promise<AnalysisReportData>;
  testPlaygroundProfile(input: PlaygroundProfileInput): Promise<PlaygroundProfileResult>;
  testPlaygroundChat(input: PlaygroundChatInput): Promise<PlaygroundChatResult>;
  checkBootstrap(): Promise<BootstrapStatus>;
  runBootstrap(): Promise<void>;
  runCupiBot(mode: AppMode): Promise<void>;
  runBrowserLogin(platform: "tinder" | "bumble"): Promise<void>;
  getBrowserSessionStatus(): Promise<BrowserSessionStatus>;
  abortCupiBot(): Promise<void>;
  getUpdateState(): Promise<UpdateState>;
  checkForUpdates(): Promise<UpdateState>;
  downloadAndInstallUpdate(): Promise<UpdateState>;
  installReadyUpdate(): Promise<void>;
  onUpdateState(callback: (state: UpdateState) => void): () => void;
  onLog(callback: (entry: LogEntry) => void): () => void;
  onProgress(callback: (progress: SwipeProgress) => void): () => void;
  onBootstrapProgress(callback: (progress: BootstrapProgress) => void): () => void;
  onComplete(callback: (result: RunCupiBotResult) => void): () => void;
  onBrowserLoginComplete(callback: (platform: "tinder" | "bumble") => void): () => void;
}

declare global {
  interface Window {
    cupibot: CupiBotApi;
  }
}
