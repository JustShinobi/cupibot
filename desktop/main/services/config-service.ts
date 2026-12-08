import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import { loadAiConfig, resolveAiLanguage } from "../../../src/config/ai-config.js";
import { loadAnalysisConfig } from "../../../src/config/analysis-config.js";
import { loadAppConfig, buildSessionConfig } from "../../../src/config/app-config.js";
import { setDataDir } from "../../../src/config/data-dir.js";
import { reloadEnv, resolveUiLanguage } from "../../../src/config/env.js";
import {
  mergeMissingEnvEntries,
  parseEnvContent,
  serializeEnvEntries,
  upsertEnvEntry,
} from "../../../src/config/env-file.js";
import type { GeminiModelOption, UiLanguage } from "../../../src/domain/types.js";
import { formatAiFailure } from "../../../src/infrastructure/ai/ai-error.js";
import { listGeminiModels } from "../../../src/infrastructure/ai/providers/gemini-models.js";
import type { ConfigJsonFile, EnvVariable } from "../../shared/ipc.js";
import { assertAllowedRelativePath } from "../../shared/path-safety.js";
import { ensureDataDir, getCupiBotDataDir, resolveDataFile } from "../data-path.js";

const SAFE_LANG_DIR_RE = /^[a-z0-9_-]+$/i;

function buildJsonConfigs(aiLanguage: string, uiLanguage: UiLanguage): ConfigJsonFile[] {
  const safeLang = SAFE_LANG_DIR_RE.test(aiLanguage) ? aiLanguage : "espanol";
  const isEs = uiLanguage === "es";

  return [
    {
      relativePath: "config/ai/beauty-filter.json",
      label: isEs ? "Filtro de belleza" : "Filtro de beleza",
    },
    {
      relativePath: "config/ai/gender-filter.json",
      label: isEs ? "Filtro de género" : "Filtro de gênero",
    },
    {
      relativePath: "config/ai/excluded-names.json",
      label: isEs ? "Nombres excluidos" : "Nomes excluídos",
    },
    {
      relativePath: `config/ai/${safeLang}/chat.json`,
      label: isEs ? "Persona de chat" : "Persona de chat",
    },
    {
      relativePath: `config/ai/${safeLang}/openers.json`,
      label: "Openers",
    },
    {
      relativePath: `config/ai/${safeLang}/personal-context.json`,
      label: isEs ? "Contexto personal" : "Contexto pessoal",
    },
    {
      relativePath: `config/ai/${safeLang}/analysis.json`,
      label: isEs ? "Prompt de análisis" : "Prompt de análise",
    },
  ];
}

function applyDataDir(): void {
  setDataDir(getCupiBotDataDir());
  reloadEnv();
}

function writePrivateEnvFile(filePath: string, content: string): void {
  fs.writeFileSync(filePath, content, { encoding: "utf-8", mode: 0o600 });

  if (process.platform !== "win32") {
    fs.chmodSync(filePath, 0o600);
  }
}

function copyExampleIfMissing(examplePath: string, targetPath: string): void {
  if (!fs.existsSync(targetPath) && fs.existsSync(examplePath)) {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.copyFileSync(examplePath, targetPath);
  }
}

export class ConfigService {
  private currentAllowedPaths(): string[] {
    const configs = buildJsonConfigs(resolveAiLanguage(), resolveUiLanguage());
    const fallbackEs = buildJsonConfigs("espanol", "es");

    return [...new Set([...configs, ...fallbackEs].map((c) => c.relativePath))];
  }

  private resolveAllowedJsonPath(relativePath: string): string {
    const allowedPath = assertAllowedRelativePath(this.currentAllowedPaths(), relativePath);

    return resolveDataFile(allowedPath);
  }

  init(): void {
    const dataDir = ensureDataDir();
    applyDataDir();

    const repoRoot = appRoot();
    const envExamplePath = path.join(repoRoot, ".env.example");
    const envTargetPath = resolveDataFile(".env");

    if (!fs.existsSync(envTargetPath) && fs.existsSync(envExamplePath)) {
      writePrivateEnvFile(envTargetPath, fs.readFileSync(envExamplePath, "utf-8"));
    } else if (fs.existsSync(envTargetPath) && fs.existsSync(envExamplePath)) {
      const merged = mergeMissingEnvEntries(
        fs.readFileSync(envTargetPath, "utf-8"),
        fs.readFileSync(envExamplePath, "utf-8"),
      );

      if (merged.changed) {
        writePrivateEnvFile(envTargetPath, merged.merged);
      } else if (process.platform !== "win32") {
        fs.chmodSync(envTargetPath, 0o600);
      }
    }

    setDataDir(dataDir);
    reloadEnv();

    for (const config of this.listJsonConfigs()) {
      const examplePath = path.join(repoRoot, config.relativePath.replace(".json", ".example.json"));
      const targetPath = resolveDataFile(config.relativePath);

      copyExampleIfMissing(examplePath, targetPath);
    }

    copyExampleIfMissing(
      path.join(repoRoot, "context/instagrams.example.json"),
      resolveDataFile("context/instagrams.json"),
    );

    setDataDir(dataDir);
    reloadEnv();
  }

  readEnv(): EnvVariable[] {
    applyDataDir();
    const envPath = resolveDataFile(".env");

    if (!fs.existsSync(envPath)) {
      return [];
    }

    return parseEnvContent(fs.readFileSync(envPath, "utf-8"));
  }

  writeEnv(variables: EnvVariable[]): void {
    applyDataDir();
    writePrivateEnvFile(resolveDataFile(".env"), serializeEnvEntries(variables));
    reloadEnv();
  }

  getUiLanguage(): UiLanguage {
    applyDataDir();

    return resolveUiLanguage();
  }

  setUiLanguage(language: UiLanguage): void {
    const safeLanguage: UiLanguage = language === "es" ? "es" : "pt-BR";
    const entries = this.readEnv();
    const updated = upsertEnvEntry(
      entries,
      "UI_LANGUAGE",
      safeLanguage,
      "Idioma da interface e mensagens do sistema: pt-BR (padrão) | es",
    );

    this.writeEnv(updated);
  }

  async listGeminiModels(apiKey: string, baseUrl?: string): Promise<GeminiModelOption[]> {
    applyDataDir();

    try {
      return await listGeminiModels({
        apiKey,
        baseUrl: baseUrl?.trim() || undefined,
      });
    } catch (error) {
      throw new Error(formatAiFailure(error, resolveUiLanguage()).message);
    }
  }

  listJsonConfigs(): ConfigJsonFile[] {
    applyDataDir();

    return buildJsonConfigs(resolveAiLanguage(), resolveUiLanguage());
  }

  readJson(relativePath: string): string {
    applyDataDir();
    const filePath = this.resolveAllowedJsonPath(relativePath);

    if (!fs.existsSync(filePath)) {
      throw new Error(`config not found: ${relativePath}`);
    }

    return fs.readFileSync(filePath, "utf-8");
  }

  writeJson(relativePath: string, content: string): void {
    applyDataDir();
    JSON.parse(content);
    const filePath = this.resolveAllowedJsonPath(relativePath);

    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, `${JSON.stringify(JSON.parse(content), null, 2)}\n`, "utf-8");
    reloadEnv();
  }

  validate(): { ok: boolean; errors: string[] } {
    applyDataDir();
    const errors: string[] = [];
    const uiLang = resolveUiLanguage();

    try {
      const appConfig = loadAppConfig();
      loadAiConfig();
      loadAnalysisConfig();
      buildSessionConfig(appConfig, "tinder", 6);

      if (appConfig.ai.provider === "gemini" && !appConfig.gemini.apiKey) {
        errors.push(
          uiLang === "es"
            ? "GEMINI_API_KEY es obligatoria cuando AI_PROVIDER=gemini"
            : "GEMINI_API_KEY é obrigatória quando AI_PROVIDER=gemini",
        );
      }

      if (
        appConfig.ai.provider === "gemini"
        && (!appConfig.gemini.swipeModel || !appConfig.gemini.chatModel)
      ) {
        errors.push(
          uiLang === "es"
            ? "Selecciona GEMINI_SWIPE_MODEL y GEMINI_CHAT_MODEL cargando los modelos de la API"
            : "Selecione GEMINI_SWIPE_MODEL e GEMINI_CHAT_MODEL carregando os modelos da API",
        );
      }
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }

    for (const config of this.listJsonConfigs()) {
      const filePath = resolveDataFile(config.relativePath);

      if (!fs.existsSync(filePath)) {
        errors.push(`missing config: ${config.relativePath}`);
      }
    }

    return { ok: errors.length === 0, errors };
  }

  setup(): void {
    this.init();
  }
}

function appRoot(): string {
  if (app.isPackaged) {
    return process.resourcesPath;
  }

  return process.cwd();
}
