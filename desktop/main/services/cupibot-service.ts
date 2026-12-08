import type { BrowserWindow } from "electron";
import type { AiProviderId, AppMode } from "../../shared/types.js";
import type { Platform } from "../../../src/domain/types.js";
import { loadAppConfig } from "../../../src/config/app-config.js";
import { setDataDir } from "../../../src/config/data-dir.js";
import { envString, reloadEnv } from "../../../src/config/env.js";
import { runCupiBot, runBrowserLogin } from "../../../src/cupibot-runner.js";
import { browserSessionExists } from "../../../src/infrastructure/persistence/session-storage.js";
import { isChromiumInstalled } from "../../../src/infrastructure/bootstrap/playwright-bootstrap.js";
import { locateOllamaBinary } from "../../../src/infrastructure/bootstrap/ollama-binary-locator.js";
import { runDependencyBootstrap } from "../../../src/infrastructure/bootstrap/dependency-bootstrap.js";
import type { BootstrapProgress, LogEntry, RunCupiBotResult, SwipeProgress } from "../../shared/types.js";
import type { BootstrapStatus } from "../../shared/ipc.js";
import { IPC_CHANNELS } from "../../shared/ipc.js";
import { getCupiBotDataDir } from "../data-path.js";

export class CupiBotService {
  private abortController: AbortController | null = null;
  private running = false;
  private bootstrapPromise: Promise<void> | null = null;
  private bootstrappedProvider: AiProviderId | null = null;

  constructor(private readonly getWindow: () => BrowserWindow | null) {}

  getDataDir(): string {
    return getCupiBotDataDir();
  }

  private currentAppConfig() {
    setDataDir(getCupiBotDataDir());
    reloadEnv();

    return loadAppConfig();
  }

  async checkBootstrap(): Promise<BootstrapStatus> {
    const ollama = (await locateOllamaBinary()) !== null;

    try {
      const appConfig = this.currentAppConfig();

      return {
        chromium: isChromiumInstalled(),
        ollama,
        aiProvider: appConfig.ai.provider,
        geminiApiKeyConfigured: appConfig.gemini.apiKey.length > 0,
        geminiModelsConfigured:
          appConfig.gemini.swipeModel.length > 0 && appConfig.gemini.chatModel.length > 0,
      };
    } catch {
      const rawProvider = envString("AI_PROVIDER", "ollama").trim().toLowerCase();

      return {
        chromium: isChromiumInstalled(),
        ollama,
        aiProvider: rawProvider === "gemini" ? "gemini" : "ollama",
        geminiApiKeyConfigured: envString("GEMINI_API_KEY", "").trim().length > 0,
        geminiModelsConfigured:
          envString("GEMINI_SWIPE_MODEL", "").trim().length > 0
          && envString("GEMINI_CHAT_MODEL", "").trim().length > 0,
      };
    }
  }

  async runBootstrap(): Promise<void> {
    if (this.bootstrapPromise) {
      await this.bootstrapPromise;

      return;
    }

    const appConfig = this.currentAppConfig();

    this.bootstrapPromise = runDependencyBootstrap((progress) => {
      this.emitBootstrapProgress(progress);
    });

    try {
      await this.bootstrapPromise;
      this.bootstrappedProvider = appConfig.ai.provider;
    } finally {
      this.bootstrapPromise = null;
    }
  }

  private canSkipBootstrap(): boolean {
    const appConfig = this.currentAppConfig();

    if (!isChromiumInstalled()) {
      return false;
    }

    if (appConfig.ai.provider === "gemini") {
      return true;
    }

    return this.bootstrappedProvider === "ollama";
  }

  isRunning(): boolean {
    return this.running;
  }

  isBusy(): boolean {
    return this.running || this.bootstrapPromise !== null;
  }

  async getBrowserSessionStatus(): Promise<{ tinder: boolean; bumble: boolean }> {
    return {
      tinder: browserSessionExists("tinder"),
      bumble: browserSessionExists("bumble"),
    };
  }

  async runBrowserLogin(platform: Platform): Promise<void> {
    if (this.running) {
      throw new Error("cupibot is already running");
    }

    this.running = true;
    this.abortController = new AbortController();
    const window = this.getWindow();

    const emitLog = (entry: LogEntry) => {
      window?.webContents.send(IPC_CHANNELS.CUPIBOT_LOG, {
        ...entry,
        ts: entry.ts.toISOString(),
      });
    };

    const emitBootstrapProgress = (progress: BootstrapProgress) => {
      this.emitBootstrapProgress(progress);
    };

    try {
      const result = await runBrowserLogin({
        platform,
        dataDir: getCupiBotDataDir(),
        signal: this.abortController.signal,
        onLog: emitLog,
        onBootstrapProgress: emitBootstrapProgress,
        skipBootstrap: isChromiumInstalled(),
      });

      if (!result.ok && result.error) {
        emitLog({
          level: "error",
          tag: "CupiBot",
          message: result.error.message,
          ts: new Date(),
        });
      }

      window?.webContents.send(IPC_CHANNELS.CUPIBOT_BROWSER_LOGIN_COMPLETE, platform);
    } finally {
      this.running = false;
      this.abortController = null;
    }
  }

  async run(mode: AppMode): Promise<RunCupiBotResult> {
    if (this.running) {
      throw new Error("cupibot is already running");
    }

    this.running = true;
    this.abortController = new AbortController();
    const window = this.getWindow();

    const emitLog = (entry: LogEntry) => {
      window?.webContents.send(IPC_CHANNELS.CUPIBOT_LOG, {
        ...entry,
        ts: entry.ts.toISOString(),
      });
    };

    const emitProgress = (progress: SwipeProgress) => {
      window?.webContents.send(IPC_CHANNELS.CUPIBOT_PROGRESS, progress);
    };

    const emitBootstrapProgress = (progress: BootstrapProgress) => {
      this.emitBootstrapProgress(progress);
    };

    try {
      const result = await runCupiBot({
        mode,
        dataDir: getCupiBotDataDir(),
        signal: this.abortController.signal,
        onLog: emitLog,
        onProgress: emitProgress,
        onBootstrapProgress: emitBootstrapProgress,
        skipBootstrap: this.canSkipBootstrap(),
        keepOllamaAlive: true,
      });

      window?.webContents.send(IPC_CHANNELS.CUPIBOT_COMPLETE, result);

      return result;
    } finally {
      this.running = false;
      this.abortController = null;
    }
  }

  abort(): void {
    this.abortController?.abort();
  }

  private emitBootstrapProgress(progress: BootstrapProgress): void {
    this.getWindow()?.webContents.send(IPC_CHANNELS.BOOTSTRAP_PROGRESS, progress);
  }
}
