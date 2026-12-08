import { afterEach, describe, expect, it } from "vitest";
import {
  canonicalAiLanguageForUi,
  isExcludedName,
  loadAiConfig,
  normalizeAiLanguageKey,
  pickRandomOpener,
  resolveAiLanguage,
} from "../src/config/ai-config.js";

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
