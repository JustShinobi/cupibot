import {
  ensureOllamaInstalled,
} from "./ollama-installer.js";
import {
  installChromium,
  isChromiumInstalled,
} from "./playwright-bootstrap.js";
import { loadAppConfig, providerNeedsLocalOllama } from "../../config/app-config.js";
import type { UiLanguage } from "../../domain/types.js";
import { OllamaManager } from "../ai/ollama-manager.js";
import {
  BOOTSTRAP_PERCENT,
  bootstrapProgress,
  type BootstrapProgressCallback,
} from "./bootstrap-progress.js";

export class BootstrapError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BootstrapError";
  }
}

function msg(lang: UiLanguage, ptBr: string, es: string): string {
  return lang === "es" ? es : ptBr;
}

export async function runBrowserBootstrap(
  onProgress?: BootstrapProgressCallback,
): Promise<void> {
  const appConfig = loadAppConfig();
  const lang = appConfig.ui.language;

  console.log("[Bootstrap] checking browser runtime dependencies...");
  onProgress?.(bootstrapProgress(
    "checking",
    msg(lang, "Verificando navegador...", "Verificando navegador..."),
    0,
  ));

  await ensureChromium(onProgress, lang);

  onProgress?.(bootstrapProgress(
    "complete",
    msg(lang, "Navegador pronto", "Navegador listo"),
    BOOTSTRAP_PERCENT.complete,
  ));
}

export async function runDependencyBootstrap(
  onProgress?: BootstrapProgressCallback,
): Promise<void> {
  const appConfig = loadAppConfig();
  const lang = appConfig.ui.language;

  console.log("[Bootstrap] checking runtime dependencies...");
  onProgress?.(bootstrapProgress(
    "checking",
    msg(lang, "Verificando dependências...", "Verificando dependencias..."),
    0,
  ));

  await ensureChromium(onProgress, lang);

  if (providerNeedsLocalOllama(appConfig.ai.provider)) {
    await ensureOllamaCli(onProgress);
    await ensureOllamaServer(appConfig.ollama.url, lang, onProgress);
  } else {
    console.log(`[Bootstrap] external AI provider "${appConfig.ai.provider}" selected - skipping local Ollama bootstrap`);
  }

  onProgress?.(bootstrapProgress(
    "complete",
    msg(lang, "Dependências prontas", "Dependencias listas"),
    BOOTSTRAP_PERCENT.complete,
  ));

  console.log("[Bootstrap] runtime dependencies ready");
}

async function ensureChromium(
  onProgress: BootstrapProgressCallback | undefined,
  lang: UiLanguage,
): Promise<void> {
  if (isChromiumInstalled()) {
    console.log("[Bootstrap] Playwright Chromium: installed");
    onProgress?.(bootstrapProgress(
      "chromium",
      msg(lang, "Chromium já instalado", "Chromium ya instalado"),
      BOOTSTRAP_PERCENT.chromiumDone,
    ));

    return;
  }

  console.log("[Bootstrap] Playwright Chromium: missing - downloading...");
  console.log("[Bootstrap] this may take a few minutes on first run...");
  onProgress?.(bootstrapProgress(
    "chromium",
    msg(lang, "Baixando Chromium do Playwright...", "Descargando Chromium de Playwright..."),
    null,
  ));

  try {
    await installChromium();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);

    throw new BootstrapError(
      `playwright chromium install failed: ${detail}`,
    );
  }

  if (!isChromiumInstalled()) {
    throw new BootstrapError(
      "playwright chromium install finished but browser is still missing",
    );
  }

  console.log("[Bootstrap] Playwright Chromium: ready");
  onProgress?.(bootstrapProgress(
    "chromium",
    msg(lang, "Chromium pronto", "Chromium listo"),
    BOOTSTRAP_PERCENT.chromiumDone,
  ));
}

async function ensureOllamaCli(onProgress?: BootstrapProgressCallback): Promise<void> {
  try {
    await ensureOllamaInstalled({
      onStatus: (message) => {
        console.log(`[Bootstrap] ${message}`);
      },
      onProgress,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);

    throw new BootstrapError(`ollama install failed: ${detail}`);
  }
}

async function ensureOllamaServer(
  baseUrl: string,
  lang: UiLanguage,
  onProgress?: BootstrapProgressCallback,
): Promise<void> {
  onProgress?.(bootstrapProgress(
    "ollama-server",
    msg(lang, "Iniciando servidor Ollama...", "Arrancando servidor Ollama..."),
    BOOTSTRAP_PERCENT.ollamaServer,
  ));

  try {
    const manager = new OllamaManager(baseUrl);

    await manager.startServer();
    console.log(`[Bootstrap] Ollama server: ${baseUrl}`);
    onProgress?.(bootstrapProgress(
      "ollama-server",
      msg(lang, "Servidor Ollama em execução", "Servidor Ollama en marcha"),
      BOOTSTRAP_PERCENT.complete,
    ));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);

    throw new BootstrapError(`ollama server start failed: ${detail}`);
  }
}
