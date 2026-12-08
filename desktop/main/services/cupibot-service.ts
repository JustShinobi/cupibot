import type { BrowserWindow } from "electron";
import type { AiProviderId, AppMode } from "../../shared/types.js";
import type { AiRuntimeManagerPort, Platform } from "../../../src/domain/types.js";
import { loadAiConfig, pickRandomOpener } from "../../../src/config/ai-config.js";
import { DEFAULT_OPENAI_BASE_URL, loadAppConfig, type ResolvedAppConfig } from "../../../src/config/app-config.js";
import { setDataDir } from "../../../src/config/data-dir.js";
import { envString, reloadEnv, resolveUiLanguage } from "../../../src/config/env.js";
import { runCupiBot, runBrowserLogin } from "../../../src/cupibot-runner.js";
import { formatAiFailure } from "../../../src/infrastructure/ai/ai-error.js";
import { ChatGenerator } from "../../../src/infrastructure/ai/chat-generator.js";
import { ProfileClassifier } from "../../../src/infrastructure/ai/profile-classifier.js";
import { isLocalOpenAiEndpoint } from "../../../src/infrastructure/ai/providers/openai-models.js";
import { createAiClient, createAiRuntimeManager } from "../../../src/infrastructure/ai/providers/provider-factory.js";
import { isBrowserSessionAuthenticated } from "../../../src/infrastructure/persistence/session-storage.js";
import { PersonalContextStore } from "../../../src/infrastructure/storage/personal-context-store.js";
import { isChromiumInstalled } from "../../../src/infrastructure/bootstrap/playwright-bootstrap.js";
import { locateOllamaBinary } from "../../../src/infrastructure/bootstrap/ollama-binary-locator.js";
import { runDependencyBootstrap } from "../../../src/infrastructure/bootstrap/dependency-bootstrap.js";
import type { BootstrapProgress, LogEntry, RunCupiBotResult, SwipeProgress } from "../../shared/types.js";
import type {
  BootstrapStatus,
  PlaygroundChatInput,
  PlaygroundChatResult,
  PlaygroundProfileInput,
  PlaygroundProfileResult,
} from "../../shared/ipc.js";
import { IPC_CHANNELS } from "../../shared/ipc.js";
import { getCupiBotDataDir } from "../data-path.js";

export class CupiBotService {
  private abortController: AbortController | null = null;
  private running = false;
  private activeTaskPromise: Promise<unknown> | null = null;
  private managedOllamaRuntime: { url: string; manager: AiRuntimeManagerPort } | null = null;
  private bootstrapPromise: Promise<void> | null = null;
  private bootstrappedProvider: AiProviderId | null = null;

  constructor(private readonly getWindow: () => BrowserWindow | null) {}

  private resolveRuntimeManager(appConfig: ResolvedAppConfig): AiRuntimeManagerPort {
    if (appConfig.ai.provider !== "ollama") {
      return createAiRuntimeManager(appConfig);
    }

    if (this.managedOllamaRuntime && this.managedOllamaRuntime.url === appConfig.ollama.url) {
      return this.managedOllamaRuntime.manager;
    }

    const prev = this.managedOllamaRuntime?.manager;
    if (prev) {
      void prev.shutdown().catch(() => undefined);
    }

    const manager = createAiRuntimeManager(appConfig);
    this.managedOllamaRuntime = { url: appConfig.ollama.url, manager };
    return manager;
  }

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
        openAiConfigured:
          (appConfig.openai.apiKey.length > 0 || isLocalOpenAiEndpoint(appConfig.openai.baseUrl))
          && appConfig.openai.swipeModel.length > 0
          && appConfig.openai.chatModel.length > 0,
      };
    } catch {
      const rawProvider = envString("AI_PROVIDER", "ollama").trim().toLowerCase();
      const aiProvider: AiProviderId = rawProvider === "gemini"
        ? "gemini"
        : rawProvider === "openai"
          ? "openai"
          : "ollama";

      return {
        chromium: isChromiumInstalled(),
        ollama,
        aiProvider,
        geminiApiKeyConfigured: envString("GEMINI_API_KEY", "").trim().length > 0,
        geminiModelsConfigured:
          envString("GEMINI_SWIPE_MODEL", "").trim().length > 0
          && envString("GEMINI_CHAT_MODEL", "").trim().length > 0,
        openAiConfigured:
          (envString("OPENAI_API_KEY", "").trim().length > 0
            || isLocalOpenAiEndpoint(envString("OPENAI_BASE_URL", DEFAULT_OPENAI_BASE_URL)))
          && envString("OPENAI_SWIPE_MODEL", "").trim().length > 0
          && envString("OPENAI_CHAT_MODEL", "").trim().length > 0,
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

    if (appConfig.ai.provider !== "ollama") {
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
      tinder: isBrowserSessionAuthenticated("tinder"),
      bumble: isBrowserSessionAuthenticated("bumble"),
    };
  }

  async testPlaygroundProfile(input: PlaygroundProfileInput): Promise<PlaygroundProfileResult> {
    const startedAt = Date.now();
    try {
      const appConfig = this.currentAppConfig();
      const aiConfig = loadAiConfig();
      const runtime = this.resolveRuntimeManager(appConfig);
      await runtime.ensureReady([appConfig.ai.swipeModel]);

      const client = createAiClient(appConfig);
      const classifier = new ProfileClassifier(client, appConfig.ai.swipeModel, aiConfig);
      const profile = {
        name: String(input.name ?? "").trim(),
        age: String(input.age ?? "").trim(),
        bio: String(input.bio ?? "").trim(),
        raw: `${input.name ?? ""} ${input.age ?? ""} ${input.bio ?? ""}`.trim(),
        photos: Array.isArray(input.photos)
          ? input.photos.filter((p): p is string => typeof p === "string" && p.trim().length > 0).slice(0, 6)
          : [],
      };

      const verdict = await classifier.classifyDetailed(profile);
      let opener = "";
      if (verdict.approved && aiConfig.openers.messages.length > 0) {
        const base = pickRandomOpener(aiConfig.openers.messages);
        opener = await classifier.personalizeOpener(profile, base);
      }

      return {
        approved: verdict.approved,
        rejectedBy: verdict.rejectedBy,
        score: verdict.score,
        reason: verdict.reason,
        visualHook: verdict.visualHook,
        opener,
        durationMs: Date.now() - startedAt,
      };
    } catch (error) {
      throw new Error(formatAiFailure(error, resolveUiLanguage()).message);
    }
  }

  async testPlaygroundChat(input: PlaygroundChatInput): Promise<PlaygroundChatResult> {
    const startedAt = Date.now();
    try {
      const appConfig = this.currentAppConfig();
      const aiConfig = loadAiConfig();
      const runtime = this.resolveRuntimeManager(appConfig);
      await runtime.ensureReady([appConfig.ai.chatModel]);

      const client = createAiClient(appConfig);
      const generator = new ChatGenerator(client, appConfig.ai.chatModel, aiConfig);
      const contextStore = new PersonalContextStore(aiConfig.personalContext);
      const matchName = String(input.matchName ?? "").trim() || "Match";
      const messages = (Array.isArray(input.messages) ? input.messages : [])
        .filter((m) => (m.sender === "me" || m.sender === "them") && typeof m.content === "string" && m.content.trim())
        .map((m) => ({
          sender: m.sender,
          content: m.content.trim(),
          timestamp: new Date(),
        }));

      const result = await generator.generateReply(
        {
          name: matchName,
          platformId: "playground",
          messages,
        },
        contextStore.loadKnownContext(),
        {
          matchProfile: input.matchBio || input.matchAge
            ? {
              name: matchName,
              age: String(input.matchAge ?? "").trim(),
              bio: String(input.matchBio ?? "").trim(),
              capturedAt: new Date().toISOString(),
            }
            : null,
        },
      );

      return {
        reply: result.message,
        unknownQuestions: result.unknownQuestions,
        durationMs: Date.now() - startedAt,
      };
    } catch (error) {
      throw new Error(formatAiFailure(error, resolveUiLanguage()).message);
    }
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

    const task = runBrowserLogin({
      platform,
      dataDir: getCupiBotDataDir(),
      signal: this.abortController.signal,
      onLog: emitLog,
      onBootstrapProgress: emitBootstrapProgress,
      skipBootstrap: isChromiumInstalled(),
    });
    this.activeTaskPromise = task;

    try {
      const result = await task;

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
      this.activeTaskPromise = null;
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

    let managedRuntime: AiRuntimeManagerPort | undefined;
    try {
      const cfg = this.currentAppConfig();
      if (cfg.ai.provider === "ollama") {
        managedRuntime = this.resolveRuntimeManager(cfg);
      }
    } catch {
      // let runCupiBot surface config errors cleanly
    }

    const task = runCupiBot({
      mode,
      dataDir: getCupiBotDataDir(),
      signal: this.abortController.signal,
      onLog: emitLog,
      onProgress: emitProgress,
      onBootstrapProgress: emitBootstrapProgress,
      skipBootstrap: this.canSkipBootstrap(),
      keepOllamaAlive: true,
      runtimeManager: managedRuntime,
    });
    this.activeTaskPromise = task;

    try {
      const result = await task;

      window?.webContents.send(IPC_CHANNELS.CUPIBOT_COMPLETE, result);

      return result;
    } finally {
      this.activeTaskPromise = null;
      this.running = false;
      this.abortController = null;
    }
  }

  abort(): void {
    this.abortController?.abort();
  }

  async shutdown(): Promise<void> {
    this.abort();

    if (this.activeTaskPromise) {
      await Promise.race([
        this.activeTaskPromise.catch(() => undefined),
        new Promise<void>((resolve) => setTimeout(resolve, 5_000)),
      ]);
    }

    const managed = this.managedOllamaRuntime;
    this.managedOllamaRuntime = null;
    if (managed) {
      await Promise.race([
        managed.manager.shutdown().catch(() => undefined),
        new Promise<void>((resolve) => setTimeout(resolve, 3_000)),
      ]);
    }
  }

  private emitBootstrapProgress(progress: BootstrapProgress): void {
    this.getWindow()?.webContents.send(IPC_CHANNELS.BOOTSTRAP_PROGRESS, progress);
  }
}
