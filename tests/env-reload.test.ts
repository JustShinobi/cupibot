import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getDataDir, setDataDir } from "../src/config/data-dir.js";
import { envString, reloadEnv } from "../src/config/env.js";
import {
  mergeMissingEnvEntries,
  parseEnvContent,
  serializeEnvEntries,
  upsertEnvEntry,
} from "../src/config/env-file.js";
import { createTempDir, removeTempDir } from "./helpers/temp-dir.js";

describe("env-file helpers", () => {
  it("preserves section headers and multi-line comments on parse/serialize round-trip", () => {
    const sample = [
      "# ── Provedor de IA ──",
      "# Provedor de inferência: ollama | gemini",
      "AI_PROVIDER=ollama",
      "",
      "# Chave da API Gemini",
      "GEMINI_API_KEY=",
      "",
    ].join("\n");

    const parsed = parseEnvContent(sample);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]?.comment).toBe("Provedor de inferência: ollama | gemini");
    expect(parsed[0]?.leadingComments).toEqual([
      "── Provedor de IA ──",
      "Provedor de inferência: ollama | gemini",
    ]);

    const updated = upsertEnvEntry(parsed, "AI_PROVIDER", "gemini");
    const serialized = serializeEnvEntries(updated);

    expect(serialized).toContain("# ── Provedor de IA ──");
    expect(serialized).toContain("AI_PROVIDER=gemini");
  });

  it("merges newly introduced keys from .env.example without overwriting user values", () => {
    const existing = "HEADLESS=true\nSWIPE_MODEL=custom:7b\n";
    const example = "HEADLESS=false\nAI_PROVIDER=ollama\nGEMINI_API_KEY=\nSWIPE_MODEL=llava:7b\n";

    const result = mergeMissingEnvEntries(existing, example);

    expect(result.changed).toBe(true);
    const entries = parseEnvContent(result.merged);
    expect(entries.find((e) => e.key === "HEADLESS")?.value).toBe("true");
    expect(entries.find((e) => e.key === "SWIPE_MODEL")?.value).toBe("custom:7b");
    expect(entries.find((e) => e.key === "AI_PROVIDER")?.value).toBe("ollama");
    expect(entries.find((e) => e.key === "GEMINI_API_KEY")?.value).toBe("");
  });

  it("handles quoted values, inline # comments, and sanitizes multiline values on serialize", () => {
    const parsed = parseEnvContent('API_KEY="abc#123" # trailing note\nPLAIN=val # inline comment\n');
    expect(parsed[0]?.value).toBe("abc#123");
    expect(parsed[1]?.value).toBe("val");

    const serialized = serializeEnvEntries([
      { key: "SECRET", value: "my#value\nline2" },
    ]);
    expect(serialized).toContain('SECRET="my#value line2"');
    expect(parseEnvContent(serialized)[0]?.value).toBe("my#value line2");
  });
});

describe("reloadEnv hot-reload override", () => {
  const originalDataDir = getDataDir();

  afterEach(() => {
    setDataDir(originalDataDir);
    reloadEnv();
  });

  it("overrides modified values and cleans up removed keys when .env changes", () => {
    const tempDir = createTempDir("cupibot-env-reload-");

    try {
      const envFile = path.join(tempDir, ".env");
      fs.writeFileSync(
        envFile,
        "AI_PROVIDER=ollama\nTEMP_CUPIBOT_CUSTOM_VAR=initial\n",
        "utf-8",
      );

      setDataDir(tempDir);
      reloadEnv();

      expect(envString("AI_PROVIDER", "")).toBe("ollama");
      expect(envString("TEMP_CUPIBOT_CUSTOM_VAR", "")).toBe("initial");

      fs.writeFileSync(
        envFile,
        "AI_PROVIDER=gemini\n",
        "utf-8",
      );
      reloadEnv();

      expect(envString("AI_PROVIDER", "")).toBe("gemini");
      expect(envString("TEMP_CUPIBOT_CUSTOM_VAR", "gone")).toBe("gone");
    } finally {
      removeTempDir(tempDir);
    }
  });
});
