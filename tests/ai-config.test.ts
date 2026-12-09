import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  canonicalAiLanguageForUi,
  isExcludedName,
  loadAiConfig,
  normalizeAiLanguageKey,
  pickRandomOpener,
  resolveActiveAiLanguageFolder,
  resolveAiLanguage,
} from "../src/config/ai-config.js";
import { getDataDir, setDataDir } from "../src/config/data-dir.js";
import { createTempDir, removeTempDir } from "./helpers/temp-dir.js";

describe("resolveAiLanguage", () => {
  const prevAiLang = process.env.AI_LANGUAGE;
  const prevUiLang = process.env.UI_LANGUAGE;

  afterEach(() => {
    if (prevAiLang === undefined) delete process.env.AI_LANGUAGE;
    else process.env.AI_LANGUAGE = prevAiLang;

    if (prevUiLang === undefined) delete process.env.UI_LANGUAGE;
    else process.env.UI_LANGUAGE = prevUiLang;
  });

  it("maps auto to the active UI language", () => {
    process.env.AI_LANGUAGE = "auto";

    process.env.UI_LANGUAGE = "pt-BR";
    expect(resolveAiLanguage()).toBe("portugues");

    process.env.UI_LANGUAGE = "es";
    expect(resolveAiLanguage()).toBe("espanol");

    process.env.UI_LANGUAGE = "en";
    expect(resolveAiLanguage()).toBe("english");
  });

  it("normalizes explicit aliases and canonical language keys", () => {
    expect(normalizeAiLanguageKey("pt-BR")).toBe("portugues");
    expect(normalizeAiLanguageKey("es-CO")).toBe("espanol");
    expect(normalizeAiLanguageKey("en-US")).toBe("english");
    expect(canonicalAiLanguageForUi("pt-BR")).toBe("portugues");
    expect(canonicalAiLanguageForUi("es")).toBe("espanol");
    expect(canonicalAiLanguageForUi("en")).toBe("english");
  });

  it("rejects path traversal segments in AI_LANGUAGE", () => {
    process.env.AI_LANGUAGE = "../../etc";
    expect(() => loadAiConfig()).toThrow(/Invalid AI_LANGUAGE/);
  });

  it("prioritizes portugues and english before espanol when falling back under AI_LANGUAGE=auto", () => {
    const prevDataDir = getDataDir();
    const tempDir = createTempDir("ai-lang-fallback-");
    try {
      fs.mkdirSync(path.join(tempDir, "config", "ai", "portugues"), { recursive: true });
      fs.mkdirSync(path.join(tempDir, "config", "ai", "espanol"), { recursive: true });
      setDataDir(tempDir);
      process.env.AI_LANGUAGE = "auto";
      process.env.UI_LANGUAGE = "en";
      expect(resolveActiveAiLanguageFolder()).toBe("portugues");
    } finally {
      setDataDir(prevDataDir);
      removeTempDir(tempDir);
    }
  });
});

describe("repository default .example.json templates localization", () => {
  it("keeps portugues, espanol, and english default templates strictly localized with native placeholders", () => {
    const readExample = (lang: string, name: string): string =>
      fs.readFileSync(path.join(process.cwd(), "config", "ai", lang, `${name}.example.json`), "utf-8");

    const ptChat = readExample("portugues", "chat");
    const ptOpeners = readExample("portugues", "openers");
    const ptContext = readExample("portugues", "personal-context");
    const ptAnalysis = readExample("portugues", "analysis");

    expect(ptChat).toContain("@seu_usuario");
    expect(ptChat).toContain("VOCÊ É {personaName}");
    expect(ptChat).not.toContain("@tu_usuario");
    expect(ptChat).not.toContain("ERES {personaName}");

    expect(ptOpeners).toContain("oi, tudo bem?");
    expect(ptOpeners).not.toContain("Hola,");

    expect(ptContext).toContain("[sua cidade]");
    expect(ptContext).toContain("[sua idade]");
    expect(ptContext).toContain("@[seu_usuario]");
    expect(ptContext).not.toContain("[tu ciudad]");
    expect(ptContext).not.toContain("De dónde eres");

    expect(ptAnalysis).toContain("Resumo executivo");
    expect(ptAnalysis).not.toContain("Resumen ejecutivo");

    const enContext = readExample("english", "personal-context");
    expect(enContext).toContain("[your city]");
    expect(enContext).toContain("@[your_handle]");
    expect(enContext).not.toContain("[tu ciudad]");

    const esContext = readExample("espanol", "personal-context");
    expect(esContext).toContain("[tu ciudad]");
    expect(esContext).toContain("@[tu_usuario]");
  });
});

describe("loadAiConfig", () => {
  const prevAiLang = process.env.AI_LANGUAGE;

  afterEach(() => {
    if (prevAiLang === undefined) delete process.env.AI_LANGUAGE;
    else process.env.AI_LANGUAGE = prevAiLang;
  });

  it.each(["portugues", "espanol", "english"])(
    "loads complete native config bundle for %s",
    (langFolder) => {
      process.env.AI_LANGUAGE = langFolder;
      const config = loadAiConfig();

      expect(config.genderFilter.enabled).toBe(true);
      expect(config.beautyFilter.minScore).toBeGreaterThanOrEqual(1);
      expect(config.excludedNames.names.length).toBeGreaterThan(10);
      expect(config.openers.messages.length).toBeGreaterThan(0);
      expect(config.chat.systemPrompt).toContain("{knownContext}");
      expect(config.personalContext.length).toBeGreaterThan(0);
      expect(config.genderFilter.genderPrompt).toContain("gender classifier");
      expect(config.beautyFilter.scoringPrompt).toContain("strict visual judge");
      expect(config.chat.personaName.length).toBeGreaterThan(0);
      expect(config.chat.maxRetries).toBeGreaterThanOrEqual(1);
    },
  );
});

describe("isExcludedName", () => {
  const excluded = new Set(loadAiConfig().excludedNames.names);

  it("detects masculine first names", () => {
    expect(isExcludedName("Carlos", excluded)).toBe(true);
    expect(isExcludedName("João Silva", excluded)).toBe(true);
  });

  it("normalizes accents", () => {
    expect(isExcludedName("José", excluded)).toBe(true);
  });

  it("allows feminine names", () => {
    expect(isExcludedName("Maria", excluded)).toBe(false);
    expect(isExcludedName("Ana Paula", excluded)).toBe(false);
  });

  it("returns false for empty name", () => {
    expect(isExcludedName("", excluded)).toBe(false);
  });
});

describe("pickRandomOpener", () => {
  it("returns a message from the pool", () => {
    const messages = ["hola", "oi", "hey"];
    const opener = pickRandomOpener(messages);

    expect(messages).toContain(opener);
  });
});
