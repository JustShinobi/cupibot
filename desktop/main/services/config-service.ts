import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import {
  canonicalAiLanguageForUi,
  loadAiConfig,
  resolveActiveAiLanguageFolder,
} from "../../../src/config/ai-config.js";
import { loadAnalysisConfig } from "../../../src/config/analysis-config.js";
import { loadAppConfig, buildSessionConfig } from "../../../src/config/app-config.js";
import { setDataDir } from "../../../src/config/data-dir.js";
import { isReservedRuntimeEnvKey, reloadEnv, resolveUiLanguage } from "../../../src/config/env.js";
import {
  mergeMissingEnvEntries,
  parseEnvContent,
  serializeEnvEntries,
  upsertEnvEntry,
} from "../../../src/config/env-file.js";
import type { GeminiModelOption, OpenAiModelOption, UiLanguage } from "../../../src/domain/types.js";
import { formatAiFailure } from "../../../src/infrastructure/ai/ai-error.js";
import { listGeminiModels } from "../../../src/infrastructure/ai/providers/gemini-models.js";
import { isLocalOpenAiEndpoint, listOpenAiModels } from "../../../src/infrastructure/ai/providers/openai-models.js";
import type { ConfigJsonFile, EnvVariable } from "../../shared/ipc.js";
import { assertAllowedRelativePath } from "../../shared/path-safety.js";
import { ensureDataDir, getCupiBotDataDir, resolveDataFile } from "../data-path.js";

const SAFE_LANG_DIR_RE = /^[a-z0-9_-]+$/i;

function pickLabel(uiLanguage: UiLanguage, ptBr: string, es: string, en: string): string {
  if (uiLanguage === "es") return es;
  if (uiLanguage === "en") return en;
  return ptBr;
}

function buildJsonConfigs(aiLanguage: string, uiLanguage: UiLanguage): ConfigJsonFile[] {
  const safeLang = SAFE_LANG_DIR_RE.test(aiLanguage)
    ? aiLanguage
    : canonicalAiLanguageForUi(uiLanguage);

  return [
    {
      relativePath: "config/ai/beauty-filter.json",
      label: pickLabel(uiLanguage, "Filtro de beleza", "Filtro de belleza", "Beauty filter"),
    },
    {
      relativePath: "config/ai/gender-filter.json",
      label: pickLabel(uiLanguage, "Filtro de gênero", "Filtro de género", "Gender filter"),
    },
    {
      relativePath: "config/ai/excluded-names.json",
      label: pickLabel(uiLanguage, "Nomes excluídos", "Nombres excluidos", "Excluded names"),
    },
    {
      relativePath: `config/ai/${safeLang}/chat.json`,
      label: pickLabel(uiLanguage, "Persona de chat", "Persona de chat", "Chat persona"),
    },
    {
      relativePath: `config/ai/${safeLang}/openers.json`,
      label: "Openers",
    },
    {
      relativePath: `config/ai/${safeLang}/personal-context.json`,
      label: pickLabel(uiLanguage, "Contexto pessoal", "Contexto personal", "Personal context"),
    },
    {
      relativePath: `config/ai/${safeLang}/analysis.json`,
      label: pickLabel(uiLanguage, "Prompt de análise", "Prompt de análisis", "Analysis prompt"),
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

const LEGACY_V140_PT_DUMMY_ANSWERS = [
  "moro por aqui mesmo, na região central",
  "tenho 28",
  "trabalho com tecnologia e projetos digitais",
  "curto treinar, sair pra comer algo bom e viajar quando dá",
  "tenho sim, @seu_usuario, me chama lá",
  "conhecer alguém legal, trocar uma ideia boa e ver no que dá",
] as const;

const LEGACY_V140_EN_DUMMY_ANSWERS = [
  "i live right here in town, near downtown",
  "i'm 28",
  "i work in tech and product",
  "working out, trying good food spots, and weekend trips",
  "yeah, @your_handle, shoot me a message there",
  "meeting someone cool, good energy, and seeing where it goes",
] as const;

function isExactLegacyV140PersonalContext(rawContent: string): boolean {
  try {
    const parsed = JSON.parse(rawContent) as { entries?: Array<{ answer?: unknown }> };
    if (!Array.isArray(parsed.entries) || parsed.entries.length !== 6) {
      return false;
    }
    const answers = parsed.entries.map((e) => String(e?.answer ?? ""));
    return (
      LEGACY_V140_PT_DUMMY_ANSWERS.every((ans, idx) => answers[idx] === ans)
      || LEGACY_V140_EN_DUMMY_ANSWERS.every((ans, idx) => answers[idx] === ans)
    );
  } catch {
    return false;
  }
}

function copyExampleIfMissing(examplePath: string, targetPath: string): void {
  if (!fs.existsSync(examplePath)) {
    return;
  }

  if (!fs.existsSync(targetPath)) {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.copyFileSync(examplePath, targetPath);
    return;
  }

  if (targetPath.endsWith("personal-context.json")) {
    const current = fs.readFileSync(targetPath, "utf-8");
    if (isExactLegacyV140PersonalContext(current)) {
      fs.copyFileSync(examplePath, targetPath);
    }
  }
}

export class ConfigService {
  private currentAllowedPaths(): string[] {
    const uiLang = resolveUiLanguage();
    const langs = new Set<string>([resolveActiveAiLanguageFolder(), "portugues", "espanol", "english"]);
    const allConfigs = [...langs].flatMap((lang) => buildJsonConfigs(lang, uiLang));

    return [...new Set(allConfigs.map((c) => c.relativePath))];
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

    const provisionPaths = this.currentAllowedPaths();
    for (const relPath of provisionPaths) {
      const examplePath = path.join(repoRoot, relPath.replace(".json", ".example.json"));
      const targetPath = resolveDataFile(relPath);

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
    const sanitized = variables.filter((entry) => !isReservedRuntimeEnvKey(entry.key));
    writePrivateEnvFile(resolveDataFile(".env"), serializeEnvEntries(sanitized));
    reloadEnv();
  }

  getUiLanguage(): UiLanguage {
    applyDataDir();

    return resolveUiLanguage();
  }

  setUiLanguage(language: UiLanguage): void {
    const safeLanguage: UiLanguage = language === "es"
      ? "es"
      : language === "en"
        ? "en"
        : "pt-BR";
    const entries = this.readEnv();
    const updated = upsertEnvEntry(
      entries,
      "UI_LANGUAGE",
      safeLanguage,
      "Idioma da interface e mensagens do sistema: pt-BR (padrão) | es | en",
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

  async listOpenAiModels(apiKey: string, baseUrl?: string): Promise<OpenAiModelOption[]> {
    applyDataDir();

    try {
      return await listOpenAiModels({
        apiKey,
        baseUrl: baseUrl?.trim() || undefined,
      });
    } catch (error) {
      throw new Error(formatAiFailure(error, resolveUiLanguage()).message);
    }
  }

  listJsonConfigs(): ConfigJsonFile[] {
    applyDataDir();

    return buildJsonConfigs(resolveActiveAiLanguageFolder(), resolveUiLanguage());
  }

  readJson(relativePath: string): string {
    applyDataDir();
    const filePath = this.resolveAllowedJsonPath(relativePath);

    if (!fs.existsSync(filePath)) {
      throw new Error(`config not found: ${relativePath}`);
    }

    return fs.readFileSync(filePath, "utf-8");
  }

  readExampleJson(relativePath: string): string {
    applyDataDir();
    const allowedPath = assertAllowedRelativePath(this.currentAllowedPaths(), relativePath);
    const exampleRelativePath = allowedPath.replace(/\.json$/, ".example.json");
    const examplePath = path.join(appRoot(), exampleRelativePath);

    if (!fs.existsSync(examplePath)) {
      throw new Error(`example config not found: ${exampleRelativePath}`);
    }

    return fs.readFileSync(examplePath, "utf-8");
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
          pickLabel(
            uiLang,
            "GEMINI_API_KEY é obrigatória quando AI_PROVIDER=gemini",
            "GEMINI_API_KEY es obligatoria cuando AI_PROVIDER=gemini",
            "GEMINI_API_KEY is required when AI_PROVIDER=gemini",
          ),
        );
      }

      if (
        appConfig.ai.provider === "gemini"
        && (!appConfig.gemini.swipeModel || !appConfig.gemini.chatModel)
      ) {
        errors.push(
          pickLabel(
            uiLang,
            "Selecione GEMINI_SWIPE_MODEL e GEMINI_CHAT_MODEL carregando os modelos da API",
            "Selecciona GEMINI_SWIPE_MODEL y GEMINI_CHAT_MODEL cargando los modelos de la API",
            "Select GEMINI_SWIPE_MODEL and GEMINI_CHAT_MODEL after loading models from the API",
          ),
        );
      }

      if (
        appConfig.ai.provider === "openai"
        && !appConfig.openai.apiKey
        && !isLocalOpenAiEndpoint(appConfig.openai.baseUrl)
      ) {
        errors.push(
          pickLabel(
            uiLang,
            "OPENAI_API_KEY é obrigatória quando AI_PROVIDER=openai em endpoint remoto",
            "OPENAI_API_KEY es obligatoria cuando AI_PROVIDER=openai en endpoint remoto",
            "OPENAI_API_KEY is required when AI_PROVIDER=openai on a remote endpoint",
          ),
        );
      }

      if (
        appConfig.ai.provider === "openai"
        && (!appConfig.openai.swipeModel || !appConfig.openai.chatModel)
      ) {
        errors.push(
          pickLabel(
            uiLang,
            "Informe OPENAI_SWIPE_MODEL e OPENAI_CHAT_MODEL em Motor IA & Ajustes",
            "Configura OPENAI_SWIPE_MODEL y OPENAI_CHAT_MODEL en Motor IA y Ajustes",
            "Configure OPENAI_SWIPE_MODEL and OPENAI_CHAT_MODEL in AI & Settings",
          ),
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
