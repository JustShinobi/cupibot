import { BOOT_ENV } from "./boot-env.js";
import { app, BrowserWindow, ipcMain, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { IPC_CHANNELS } from "../shared/ipc.js";
import { DEFAULT_UPDATE_REPO, detectUpdateTarget } from "../shared/updater.js";
import { ConfigService } from "./services/config-service.js";
import { DataService } from "./services/data-service.js";
import { CupiBotService } from "./services/cupibot-service.js";
import { UpdateService } from "./services/update-service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isDev = !app.isPackaged;
const gotSingleInstanceLock = app.requestSingleInstanceLock();

let mainWindow: BrowserWindow | null = null;

if (!gotSingleInstanceLock) {
  app.quit();
}

const configService = new ConfigService();
const dataService = new DataService();
const cupibotService = new CupiBotService(() => mainWindow);
let updateService: UpdateService | null = null;

function resolveRendererUrl(): string | null {
  const rendererUrl = process.env.ELECTRON_RENDERER_URL?.trim();

  if (!rendererUrl) {
    return null;
  }

  return rendererUrl;
}

function resolveAppIconPath(): string | undefined {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, "build", "icon.png")]
    : [
      path.join(process.cwd(), "build", "icon.png"),
      path.join(process.cwd(), "src", "ui", "Icon.png"),
    ];

  return candidates.find((candidate) => fs.existsSync(candidate));
}

function shouldOpenExternalUrl(url: string): boolean {
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    return false;
  }

  const rendererUrl = resolveRendererUrl();

  if (rendererUrl) {
    try {
      const rendererOrigin = new URL(rendererUrl).origin;

      if (new URL(url).origin === rendererOrigin) {
        return false;
      }
    } catch {
      return false;
    }
  }

  return true;
}

function createWindow(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    focusMainWindow();
    return;
  }

  const iconPath = resolveAppIconPath();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: "CupiBot",
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#0c0f14",
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.mjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (process.platform !== "darwin") {
    mainWindow.setMenuBarVisibility(false);
  }

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (shouldOpenExternalUrl(url)) {
      void shell.openExternal(url);
    }

    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (shouldOpenExternalUrl(url)) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });

  mainWindow.webContents.on("did-fail-load", (_event, code, description, url) => {
    console.error(`[Renderer] failed to load ${url}: ${code} ${description}`);
  });

  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    console.error(`[Renderer] process gone: ${details.reason}`);
  });

  if (isDev) {
    mainWindow.webContents.openDevTools({ mode: "detach" });
  }

  const rendererUrl = resolveRendererUrl();

  if (rendererUrl) {
    console.log(`[CupiBot] loading dev renderer: ${rendererUrl}`);
    void mainWindow.loadURL(rendererUrl);
  } else {
    const filePath = path.join(__dirname, "../renderer/index.html");

    console.log(`[CupiBot] loading built renderer: ${filePath}`);
    void mainWindow.loadFile(filePath);
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.CUPIBOT_GET_DATA_DIR, () => cupibotService.getDataDir());

  ipcMain.handle(IPC_CHANNELS.CONFIG_READ_ENV, () => configService.readEnv());
  ipcMain.handle(IPC_CHANNELS.CONFIG_WRITE_ENV, (_event, variables) => {
    configService.writeEnv(variables);
  });
  ipcMain.handle(IPC_CHANNELS.CONFIG_GET_UI_LANGUAGE, () => configService.getUiLanguage());
  ipcMain.handle(IPC_CHANNELS.CONFIG_SET_UI_LANGUAGE, (_event, language) => {
    configService.setUiLanguage(language);
  });
  ipcMain.handle(
    IPC_CHANNELS.CONFIG_LIST_GEMINI_MODELS,
    (_event, apiKey: unknown, baseUrl?: unknown) =>
      configService.listGeminiModels(
        typeof apiKey === "string" ? apiKey : "",
        typeof baseUrl === "string" ? baseUrl : undefined,
      ),
  );
  ipcMain.handle(
    IPC_CHANNELS.CONFIG_LIST_OPENAI_MODELS,
    (_event, apiKey: unknown, baseUrl?: unknown) =>
      configService.listOpenAiModels(
        typeof apiKey === "string" ? apiKey : "",
        typeof baseUrl === "string" ? baseUrl : undefined,
      ),
  );
  ipcMain.handle(IPC_CHANNELS.CONFIG_LIST_JSON, () => configService.listJsonConfigs());
  ipcMain.handle(IPC_CHANNELS.CONFIG_READ_JSON, (_event, relativePath: string) =>
    configService.readJson(relativePath));
  ipcMain.handle(IPC_CHANNELS.CONFIG_READ_EXAMPLE_JSON, (_event, relativePath: string) =>
    configService.readExampleJson(relativePath));
  ipcMain.handle(IPC_CHANNELS.CONFIG_WRITE_JSON, (_event, relativePath: string, content: string) => {
    configService.writeJson(relativePath, content);
  });
  ipcMain.handle(IPC_CHANNELS.CONFIG_VALIDATE, () => configService.validate());
  ipcMain.handle(IPC_CHANNELS.CONFIG_SETUP, () => configService.setup());

  ipcMain.handle(IPC_CHANNELS.DATA_LIST_CONVERSATIONS, () => dataService.listConversations());
  ipcMain.handle(IPC_CHANNELS.DATA_READ_CONVERSATION, (_event, fileName: string) =>
    dataService.readConversation(fileName));
  ipcMain.handle(IPC_CHANNELS.DATA_READ_HISTORICAL, () => dataService.readHistorical());
  ipcMain.handle(IPC_CHANNELS.DATA_READ_INSTAGRAMS, () => dataService.readInstagrams());
  ipcMain.handle(IPC_CHANNELS.DATA_READ_UNMATCHES, () => dataService.readUnmatches());
  ipcMain.handle(IPC_CHANNELS.DATA_READ_RUNTIME_CONTEXT, () => dataService.readRuntimeContext());
  ipcMain.handle(IPC_CHANNELS.DATA_ANSWER_RUNTIME_QUESTION, (_event, input: unknown) => {
    if (!input || typeof input !== "object") {
      throw new Error("invalid runtime question payload");
    }
    const payload = input as Record<string, unknown>;
    dataService.answerRuntimeQuestion({
      question: typeof payload.question === "string" ? payload.question : "",
      answer: typeof payload.answer === "string" ? payload.answer : "",
      promoteToPersonalContext: payload.promoteToPersonalContext === true,
    });
  });
  ipcMain.handle(IPC_CHANNELS.DATA_DELETE_RUNTIME_QUESTION, (_event, question: unknown) => {
    dataService.deleteRuntimeQuestion(typeof question === "string" ? question : "");
  });
  ipcMain.handle(IPC_CHANNELS.DATA_READ_PENDING_REPLIES, () => dataService.readPendingReplies());
  ipcMain.handle(IPC_CHANNELS.DATA_APPROVE_PENDING_REPLY, (_event, input: unknown) => {
    const payload = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
    return dataService.approvePendingReply({
      id: typeof payload.id === "string" ? payload.id : "",
      editedMessage: typeof payload.editedMessage === "string" ? payload.editedMessage : undefined,
    });
  });
  ipcMain.handle(IPC_CHANNELS.DATA_DISMISS_PENDING_REPLY, (_event, id: unknown) =>
    dataService.dismissPendingReply(typeof id === "string" ? id : ""));
  ipcMain.handle(IPC_CHANNELS.DATA_READ_ANALYSIS, () => dataService.readAnalysisReport());

  ipcMain.handle(IPC_CHANNELS.PLAYGROUND_TEST_PROFILE, (_event, input: unknown) => {
    const payload = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
    return cupibotService.testPlaygroundProfile({
      name: typeof payload.name === "string" ? payload.name : "",
      age: typeof payload.age === "string" ? payload.age : "",
      bio: typeof payload.bio === "string" ? payload.bio : "",
      photos: Array.isArray(payload.photos) ? payload.photos.map(String) : [],
    });
  });
  ipcMain.handle(IPC_CHANNELS.PLAYGROUND_TEST_CHAT, (_event, input: unknown) => {
    const payload = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
    const rawMsgs = Array.isArray(payload.messages) ? payload.messages : [];
    return cupibotService.testPlaygroundChat({
      matchName: typeof payload.matchName === "string" ? payload.matchName : "",
      matchAge: typeof payload.matchAge === "string" ? payload.matchAge : undefined,
      matchBio: typeof payload.matchBio === "string" ? payload.matchBio : undefined,
      messages: rawMsgs
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
        .map((m) => ({
          sender: m.sender === "me" ? ("me" as const) : ("them" as const),
          content: typeof m.content === "string" ? m.content : "",
        })),
    });
  });

  ipcMain.handle(IPC_CHANNELS.BOOTSTRAP_CHECK, () => cupibotService.checkBootstrap());
  ipcMain.handle(IPC_CHANNELS.BOOTSTRAP_RUN, () => cupibotService.runBootstrap());

  ipcMain.handle(IPC_CHANNELS.CUPIBOT_RUN, async (_event, mode: unknown) => {
    const validModes = new Set(["tinder-swipe", "tinder-chat", "bumble-swipe", "tinder-swipe-chat", "tinder-analisis"]);
    if (typeof mode !== "string" || !validModes.has(mode)) {
      throw new Error(`invalid app mode: ${String(mode)}`);
    }
    await cupibotService.run(mode as Parameters<typeof cupibotService.run>[0]);
  });
  ipcMain.handle(IPC_CHANNELS.CUPIBOT_BROWSER_LOGIN, async (_event, platform: unknown) => {
    if (platform !== "tinder" && platform !== "bumble") {
      throw new Error(`invalid browser login platform: ${String(platform)}`);
    }
    await cupibotService.runBrowserLogin(platform);
  });
  ipcMain.handle(IPC_CHANNELS.CUPIBOT_BROWSER_SESSION_STATUS, () =>
    cupibotService.getBrowserSessionStatus());
  ipcMain.handle(IPC_CHANNELS.CUPIBOT_ABORT, () => {
    cupibotService.abort();
  });

  ipcMain.handle(IPC_CHANNELS.UPDATER_GET_STATE, () => {
    if (!updateService) {
      throw new Error("update service not initialized");
    }
    return updateService.getState();
  });
  ipcMain.handle(IPC_CHANNELS.UPDATER_CHECK, () => {
    if (!updateService) {
      throw new Error("update service not initialized");
    }
    return updateService.checkForUpdates({ silent: false });
  });
  ipcMain.handle(IPC_CHANNELS.UPDATER_DOWNLOAD_AND_INSTALL, () => {
    if (!updateService) {
      throw new Error("update service not initialized");
    }
    return updateService.downloadAndInstall();
  });
  ipcMain.handle(IPC_CHANNELS.UPDATER_INSTALL_READY, async () => {
    if (!updateService) {
      throw new Error("update service not initialized");
    }
    await updateService.installReadyUpdate();
  });
}

function focusMainWindow(): void {
  if (!mainWindow) {
    return;
  }

  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }

  mainWindow.focus();
}

function createUpdateService(): UpdateService {
  const repoSlug = app.isPackaged
    ? DEFAULT_UPDATE_REPO
    : (BOOT_ENV.updateRepoOverride ?? DEFAULT_UPDATE_REPO);

  return new UpdateService({
    currentVersion: app.getVersion(),
    stagingDir: path.join(app.getPath("userData"), "updates-staging"),
    repoSlug,
    detectTarget: () =>
      detectUpdateTarget({
        isPackaged: app.isPackaged,
        platform: process.platform,
        execPath: process.execPath,
        appImagePath: BOOT_ENV.appImagePath,
        portableExePath: BOOT_ENV.portableExePath,
      }),
    isSessionRunning: () => cupibotService.isBusy(),
    onStateChange: (state) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.UPDATER_STATE, state);
      }
    },
    onQuitForRelaunch: () => {
      app.releaseSingleInstanceLock();
      app.quit();
      setTimeout(() => {
        app.exit(0);
      }, 5000).unref();
    },
  });
}

function startApp(): void {
  process.env.CUPIBOT_APP_ROOT = app.isPackaged
    ? process.resourcesPath
    : process.cwd();

  try {
    configService.init();
  } catch (error) {
    console.error(
      `[Config] init failed: ${error instanceof Error ? error.message : error}`,
    );
  }

  updateService = createUpdateService();
  void updateService.cleanupStaging();

  registerIpcHandlers();
  createWindow();

  void cupibotService.runBootstrap().catch((error) => {
    console.error(
      `[Bootstrap] startup install failed: ${error instanceof Error ? error.message : error}`,
    );
  });

  if (BOOT_ENV.autoUpdateCheck?.trim().toLowerCase() !== "false") {
    setTimeout(() => {
      void updateService?.checkForUpdates({ silent: true }).catch((error) => {
        console.warn(
          `[Updater] automatic check failed: ${error instanceof Error ? error.message : error}`,
        );
      });
    }, 1500).unref();
  }
}

if (gotSingleInstanceLock) {
  app.on("second-instance", () => {
    focusMainWindow();
  });

  app.whenReady().then(() => {
    startApp();

    app.on("activate", () => {
      createWindow();
    });
  });

  let shutdownComplete = false;
  let shutdownInFlight = false;

  app.on("before-quit", (event) => {
    if (shutdownComplete) {
      return;
    }
    event.preventDefault();
    if (shutdownInFlight) {
      return;
    }
    shutdownInFlight = true;
    void cupibotService.shutdown().finally(() => {
      shutdownComplete = true;
      app.quit();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
