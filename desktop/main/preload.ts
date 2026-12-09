import { contextBridge, ipcRenderer } from "electron";
import { IPC_CHANNELS } from "../shared/ipc.js";
import type { AppMode } from "../shared/types.js";
import type { CupiBotApi } from "../shared/ipc.js";

const api: CupiBotApi = {
  getDataDir: () => ipcRenderer.invoke(IPC_CHANNELS.CUPIBOT_GET_DATA_DIR),
  readEnv: () => ipcRenderer.invoke(IPC_CHANNELS.CONFIG_READ_ENV),
  writeEnv: (variables) => ipcRenderer.invoke(IPC_CHANNELS.CONFIG_WRITE_ENV, variables),
  getUiLanguage: () => ipcRenderer.invoke(IPC_CHANNELS.CONFIG_GET_UI_LANGUAGE),
  setUiLanguage: (language) => ipcRenderer.invoke(IPC_CHANNELS.CONFIG_SET_UI_LANGUAGE, language),
  listGeminiModels: (apiKey, baseUrl) =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_LIST_GEMINI_MODELS, apiKey, baseUrl),
  listOpenAiModels: (apiKey, baseUrl) =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_LIST_OPENAI_MODELS, apiKey, baseUrl),
  listJsonConfigs: () => ipcRenderer.invoke(IPC_CHANNELS.CONFIG_LIST_JSON),
  readJson: (relativePath) => ipcRenderer.invoke(IPC_CHANNELS.CONFIG_READ_JSON, relativePath),
  readExampleJson: (relativePath) =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_READ_EXAMPLE_JSON, relativePath),
  writeJson: (relativePath, content) =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_WRITE_JSON, relativePath, content),
  validateConfig: () => ipcRenderer.invoke(IPC_CHANNELS.CONFIG_VALIDATE),
  setupConfig: () => ipcRenderer.invoke(IPC_CHANNELS.CONFIG_SETUP),
  listConversations: () => ipcRenderer.invoke(IPC_CHANNELS.DATA_LIST_CONVERSATIONS),
  readConversation: (fileName) => ipcRenderer.invoke(IPC_CHANNELS.DATA_READ_CONVERSATION, fileName),
  readHistorical: () => ipcRenderer.invoke(IPC_CHANNELS.DATA_READ_HISTORICAL),
  readInstagrams: () => ipcRenderer.invoke(IPC_CHANNELS.DATA_READ_INSTAGRAMS),
  readUnmatches: () => ipcRenderer.invoke(IPC_CHANNELS.DATA_READ_UNMATCHES),
  readRuntimeContext: () => ipcRenderer.invoke(IPC_CHANNELS.DATA_READ_RUNTIME_CONTEXT),
  answerRuntimeQuestion: (input) =>
    ipcRenderer.invoke(IPC_CHANNELS.DATA_ANSWER_RUNTIME_QUESTION, input),
  deleteRuntimeQuestion: (question) =>
    ipcRenderer.invoke(IPC_CHANNELS.DATA_DELETE_RUNTIME_QUESTION, question),
  readPendingReplies: () => ipcRenderer.invoke(IPC_CHANNELS.DATA_READ_PENDING_REPLIES),
  approvePendingReply: (input) =>
    ipcRenderer.invoke(IPC_CHANNELS.DATA_APPROVE_PENDING_REPLY, input),
  dismissPendingReply: (id) =>
    ipcRenderer.invoke(IPC_CHANNELS.DATA_DISMISS_PENDING_REPLY, id),
  readAnalysisReport: () => ipcRenderer.invoke(IPC_CHANNELS.DATA_READ_ANALYSIS),
  testPlaygroundProfile: (input) =>
    ipcRenderer.invoke(IPC_CHANNELS.PLAYGROUND_TEST_PROFILE, input),
  testPlaygroundChat: (input) =>
    ipcRenderer.invoke(IPC_CHANNELS.PLAYGROUND_TEST_CHAT, input),
  checkBootstrap: () => ipcRenderer.invoke(IPC_CHANNELS.BOOTSTRAP_CHECK),
  runBootstrap: () => ipcRenderer.invoke(IPC_CHANNELS.BOOTSTRAP_RUN),
  runCupiBot: (mode: AppMode) => ipcRenderer.invoke(IPC_CHANNELS.CUPIBOT_RUN, mode),
  runBrowserLogin: (platform: "tinder" | "bumble") =>
    ipcRenderer.invoke(IPC_CHANNELS.CUPIBOT_BROWSER_LOGIN, platform),
  getBrowserSessionStatus: () => ipcRenderer.invoke(IPC_CHANNELS.CUPIBOT_BROWSER_SESSION_STATUS),
  abortCupiBot: () => ipcRenderer.invoke(IPC_CHANNELS.CUPIBOT_ABORT),
  getUpdateState: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_GET_STATE),
  checkForUpdates: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_CHECK),
  downloadAndInstallUpdate: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_DOWNLOAD_AND_INSTALL),
  installReadyUpdate: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_INSTALL_READY),
  onUpdateState: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, state: unknown) => {
      callback(state as Parameters<CupiBotApi["onUpdateState"]>[0] extends (s: infer S) => void ? S : never);
    };

    ipcRenderer.on(IPC_CHANNELS.UPDATER_STATE, listener);

    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.UPDATER_STATE, listener);
    };
  },
  onLog: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, entry: unknown) => {
      callback(entry as Parameters<CupiBotApi["onLog"]>[0] extends (e: infer E) => void ? E : never);
    };

    ipcRenderer.on(IPC_CHANNELS.CUPIBOT_LOG, listener);

    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.CUPIBOT_LOG, listener);
    };
  },
  onProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: unknown) => {
      callback(progress as Parameters<CupiBotApi["onProgress"]>[0] extends (p: infer P) => void ? P : never);
    };

    ipcRenderer.on(IPC_CHANNELS.CUPIBOT_PROGRESS, listener);

    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.CUPIBOT_PROGRESS, listener);
    };
  },
  onBootstrapProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: unknown) => {
      callback(progress as Parameters<CupiBotApi["onBootstrapProgress"]>[0] extends (p: infer P) => void ? P : never);
    };

    ipcRenderer.on(IPC_CHANNELS.BOOTSTRAP_PROGRESS, listener);

    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.BOOTSTRAP_PROGRESS, listener);
    };
  },
  onComplete: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, result: unknown) => {
      callback(result as Parameters<CupiBotApi["onComplete"]>[0] extends (r: infer R) => void ? R : never);
    };

    ipcRenderer.on(IPC_CHANNELS.CUPIBOT_COMPLETE, listener);

    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.CUPIBOT_COMPLETE, listener);
    };
  },
  onBrowserLoginComplete: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, platform: unknown) => {
      callback(platform as "tinder" | "bumble");
    };

    ipcRenderer.on(IPC_CHANNELS.CUPIBOT_BROWSER_LOGIN_COMPLETE, listener);

    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.CUPIBOT_BROWSER_LOGIN_COMPLETE, listener);
    };
  },
};

contextBridge.exposeInMainWorld("cupibot", api);
