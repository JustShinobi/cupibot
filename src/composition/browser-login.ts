import type { Platform } from "../domain/types.js";
import { setDataDir } from "../config/data-dir.js";
import { reloadEnv, resolveUiLanguage } from "../config/env.js";
import { BrowserManager } from "../infrastructure/browser/browser-manager.js";
import { markBrowserSessionVerified } from "../infrastructure/persistence/session-storage.js";
import {
  BootstrapError,
  runBrowserBootstrap,
} from "../infrastructure/bootstrap/dependency-bootstrap.js";
import { setLogSink } from "../infrastructure/logging/logger.js";
import type { BootstrapProgress } from "../infrastructure/bootstrap/bootstrap-progress.js";
import type { LogEntry } from "../infrastructure/logging/logger.js";
import { createSwipePage } from "./create-pages.js";

export interface RunBrowserLoginOptions {
  platform: Platform;
  dataDir?: string;
  signal?: AbortSignal;
  onLog?: (entry: LogEntry) => void;
  onBootstrapProgress?: (progress: BootstrapProgress) => void;
  skipBootstrap?: boolean;
}

export interface RunBrowserLoginResult {
  ok: boolean;
  platform: Platform;
  reason: "completed" | "aborted" | "bootstrap_failed";
  error?: { code: string; message: string };
}

function waitForAbort(signal?: AbortSignal): Promise<void> {
  if (!signal || signal.aborted) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    signal.addEventListener("abort", () => resolve(), { once: true });
  });
}

export async function runBrowserLogin(
  options: RunBrowserLoginOptions,
): Promise<RunBrowserLoginResult> {
  const {
    platform,
    signal,
    onLog,
    onBootstrapProgress,
    skipBootstrap = false,
  } = options;

  if (options.dataDir) {
    setDataDir(options.dataDir);
    reloadEnv();
  }

  if (onLog) {
    setLogSink(onLog, false);
  } else {
    setLogSink(null);
  }

  try {
    if (!skipBootstrap) {
      await runBrowserBootstrap(onBootstrapProgress);
    }
  } catch (error) {
    const message = error instanceof BootstrapError
      ? error.message
      : error instanceof Error
        ? error.message
        : String(error);

    return {
      ok: false,
      platform,
      reason: "bootstrap_failed",
      error: { code: "BootstrapError", message },
    };
  }

  const browserManager = new BrowserManager(false, platform);

  try {
    const { page } = await browserManager.launch();
    const swipePage = createSwipePage(platform, page);

    const uiLang = resolveUiLanguage();
    const finishBtn = uiLang === "es"
      ? "Finalizar login"
      : uiLang === "en"
        ? "Finish login"
        : "Concluir login";
    console.log(`[CupiBot] opening ${platform} for manual login`);
    await swipePage.navigate();
    console.log("[CupiBot] log in manually in the browser window");
    console.log(`[CupiBot] press ${finishBtn} in the app when you finish`);

    let loggedInDetected = false;
    let checkInFlight = false;

    const checkAuthenticated = async () => {
      if (checkInFlight || loggedInDetected || page.isClosed()) {
        return;
      }
      checkInFlight = true;
      try {
        if (await swipePage.isOnSwipeScreen()) {
          loggedInDetected = true;
          markBrowserSessionVerified(platform, true);
          console.log(`[CupiBot] ${platform} login detected and verified`);
        }
      } catch {
        // page may be navigating or closing
      } finally {
        checkInFlight = false;
      }
    };

    await checkAuthenticated();

    const pollTimer = setInterval(() => {
      void checkAuthenticated();
    }, 1_500);
    pollTimer.unref?.();

    try {
      await waitForAbort(signal);

      if (!loggedInDetected && !page.isClosed()) {
        await checkAuthenticated();
        if (!loggedInDetected && !page.isClosed()) {
          markBrowserSessionVerified(platform, false);
        }
      }

      return {
        ok: true,
        platform,
        reason: signal?.aborted ? "aborted" : "completed",
      };
    } finally {
      clearInterval(pollTimer);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    return {
      ok: false,
      platform,
      reason: "bootstrap_failed",
      error: { code: "BrowserLoginError", message },
    };
  } finally {
    await browserManager.close();
    setLogSink(null);
  }
}
