import {
  loadAppConfig,
  modeLabel,
  modePlatform,
  modelsForMode,
  modeUsesAnalysis,
  modeUsesChat,
  modeUsesChatBreaks,
  modeUsesSwipe,
} from "../config/app-config.js";
import { setDataDir } from "../config/data-dir.js";
import { reloadEnv } from "../config/env.js";
import { clearShutdownHandlers, registerShutdownHandler } from "../application/shutdown-coordinator.js";
import {
  formatAiFailure,
  isAiConsultationError,
  isOllamaConnectionError,
  toAiFailure,
  AiConsultationError,
} from "../infrastructure/ai/ai-error.js";
import { createAiRuntimeManager } from "../infrastructure/ai/providers/provider-factory.js";
import { BrowserManager } from "../infrastructure/browser/browser-manager.js";
import {
  BootstrapError,
  runDependencyBootstrap,
} from "../infrastructure/bootstrap/dependency-bootstrap.js";
import { setLogSink } from "../infrastructure/logging/logger.js";
import { createAnalysisSession } from "./create-sessions.js";
import { createSwipePage } from "./create-pages.js";
import { runChatSession, runSwipeSession } from "./run-mode.js";
import type { RunCupiBotOptions, RunCupiBotResult } from "./run-types.js";
import { wireAbortSignal } from "./wire-abort.js";

export async function runCupiBot(options: RunCupiBotOptions): Promise<RunCupiBotResult> {
  const startedAt = Date.now();
  const {
    mode,
    signal,
    onLog,
    onProgress,
    onBootstrapProgress,
    skipBootstrap = false,
    keepOllamaAlive = false,
  } = options;

  if (options.dataDir) {
    setDataDir(options.dataDir);
    reloadEnv();
  }

  clearShutdownHandlers();

  if (onLog) {
    setLogSink(onLog, false);
  } else {
    setLogSink(null);
  }

  try {
    try {
      if (!skipBootstrap) {
        await runDependencyBootstrap(onBootstrapProgress);
      }
    } catch (error) {
      const message = error instanceof BootstrapError
        ? error.message
        : error instanceof Error
          ? error.message
          : String(error);

      console.error(`[Bootstrap] setup failed: ${message}`);

      return {
        ok: false,
        reason: "bootstrap_failed",
        mode,
        durationMs: Date.now() - startedAt,
        error: { code: "BootstrapError", message },
      };
    }

    let appConfig;

    try {
      appConfig = loadAppConfig();
    } catch (error) {
      return {
        ok: false,
        reason: "fatal",
        mode,
        durationMs: Date.now() - startedAt,
        error: formatAiFailure(error),
      };
    }
  const platform = modePlatform(mode);
  const label = modeLabel(mode, appConfig.ui.language);

  console.log(`[CupiBot] Mode: ${label}`);
  console.log(`[CupiBot] AI provider: ${appConfig.ai.provider}`);

  const aiRuntime = options.runtimeManager ?? createAiRuntimeManager(appConfig);
  const endpointLabel = appConfig.ai.provider === "gemini"
    ? appConfig.gemini.baseUrl
    : appConfig.ai.provider === "openai"
      ? appConfig.openai.baseUrl
      : appConfig.ollama.url;

  console.log(`[CupiBot] AI endpoint: ${endpointLabel}`);

  try {
    await aiRuntime.startServer();
  } catch (error) {
    const aiError = error instanceof AiConsultationError
      ? error
      : new AiConsultationError(`${appConfig.ai.provider} startup`, error);

    return {
      ok: false,
      reason: "ai_unavailable",
      mode,
      durationMs: Date.now() - startedAt,
      error: formatAiFailure(aiError, appConfig.ui.language),
    };
  }

  console.log(`[CupiBot] Swipe model: ${appConfig.ai.swipeModel}`);
  console.log(`[CupiBot] Chat model: ${appConfig.ai.chatModel}`);

  try {
    await aiRuntime.ensureReady(modelsForMode(mode, appConfig));
  } catch (error) {
    const aiError = error instanceof AiConsultationError
      ? error
      : new AiConsultationError("AI startup", error);

    return {
      ok: false,
      reason: "ai_unavailable",
      mode,
      durationMs: Date.now() - startedAt,
      error: formatAiFailure(aiError, appConfig.ui.language),
    };
  }

  const browserManager = new BrowserManager(appConfig.browser.headless, platform);

  try {
    const { page } = await browserManager.launch();

    wireAbortSignal(signal, [
      () => {
        void browserManager.close();
      },
    ]);

    const swipePage = createSwipePage(platform, page);

    console.log(`[CupiBot] navigating to ${platform}...`);
    await swipePage.navigate();
    console.log("[CupiBot] log in manually in the browser window if needed");

    if (modeUsesAnalysis(mode)) {
      await aiRuntime.activate(appConfig.ai.chatModel);
      const session = createAnalysisSession(page, platform, appConfig);
      wireAbortSignal(signal, [() => session.abort()]);
      registerShutdownHandler(() => session.abort());

      const analysisResult = await session.run();

      return {
        ok: true,
        reason: signal?.aborted ? "aborted" : "completed",
        mode,
        durationMs: Date.now() - startedAt,
        analysis: analysisResult.report ?? undefined,
        conversationsSynced: analysisResult.conversationsSynced,
      };
    }

    if (modeUsesSwipe(mode)) {
      await aiRuntime.activate(appConfig.ai.swipeModel);

      const swipeResult = await runSwipeSession(
        page,
        platform,
        modeUsesChatBreaks(mode),
        appConfig,
        aiRuntime,
        onProgress,
        signal,
      );

      const nonFatalReasons = new Set<string>(["completed", "aborted", "out_of_likes", "empty_stack"]);
      const isOk = nonFatalReasons.has(swipeResult.reason);
      const uiLang = appConfig.ui.language;
      const localizedCircuitError = (reason: string): string => {
        if (reason === "login_required") {
          return uiLang === "es"
            ? "Se requiere iniciar sesión en la cuenta - usa Conectar cuenta en el Centro de Mando."
            : uiLang === "en"
              ? "Account login required - click Connect account in Command Center."
              : "Login da conta necessário - clique em Conectar conta na Central de Comando.";
        }
        if (reason === "captcha_blocked") {
          return uiLang === "es"
            ? "Verificación humana / CAPTCHA detectada en el navegador."
            : uiLang === "en"
              ? "Human verification / CAPTCHA detected in browser."
              : "Verificação humana / CAPTCHA detectada no navegador.";
        }
        return uiLang === "es"
          ? "Sesión pausada tras múltiples tarjetas de perfil ilegibles consecutivas."
          : uiLang === "en"
            ? "Stopped after consecutive unreadable profile cards."
            : "Sessão pausada após múltiplos cards de perfil ilegíveis consecutivos.";
      };

      return {
        ok: isOk,
        reason: swipeResult.reason,
        mode,
        durationMs: Date.now() - startedAt,
        stats: swipeResult.stats,
        error: swipeResult.reason === "ai_unavailable"
          ? formatAiFailure(
            swipeResult.error ?? new AiConsultationError("swipe session", "AI unavailable"),
            uiLang,
          )
          : !isOk
            ? {
              code: swipeResult.reason,
              message: localizedCircuitError(swipeResult.reason),
            }
            : undefined,
      };
    }

    if (modeUsesChat(mode) && !modeUsesChatBreaks(mode)) {
      const chatResult = await runChatSession(
        page,
        platform,
        appConfig,
        aiRuntime,
        signal,
      );

      return {
        ok: true,
        reason: chatResult.reason,
        mode,
        durationMs: Date.now() - startedAt,
        chatSummary: chatResult.chatSummary,
      };
    }

    return {
      ok: true,
      reason: "completed",
      mode,
      durationMs: Date.now() - startedAt,
    };
  } catch (error) {
    if (signal?.aborted) {
      return {
        ok: true,
        reason: "aborted",
        mode,
        durationMs: Date.now() - startedAt,
      };
    }

    if (isAiConsultationError(error) || isOllamaConnectionError(error)) {
      return {
        ok: false,
        reason: "ai_unavailable",
        mode,
        durationMs: Date.now() - startedAt,
        error: formatAiFailure(toAiFailure(error, "session"), appConfig.ui.language),
      };
    }

    return {
      ok: false,
      reason: "fatal",
      mode,
      durationMs: Date.now() - startedAt,
      error: formatAiFailure(error, appConfig.ui.language),
    };
  } finally {
    await browserManager.close();

    if (keepOllamaAlive) {
      await aiRuntime.releaseModels();
    } else {
      await aiRuntime.shutdown();
    }
  }
  } finally {
    clearShutdownHandlers();
    setLogSink(null);
  }
}
