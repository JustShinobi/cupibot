import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTempDir, removeTempDir } from "./helpers/temp-dir.js";

let tempDataDir = "";

vi.mock("electron", () => ({
  app: {
    getPath: () => tempDataDir,
    isPackaged: true,
  },
}));

describe("DataService interactive runtime questions", () => {
  beforeEach(() => {
    tempDataDir = createTempDir("cupibot-runtime-q-");
  });

  afterEach(() => {
    removeTempDir(tempDataDir);
  });

  it("answers an existing runtime question and promotes it to personal-context.json", async () => {
    const { DataService } = await import("../desktop/main/services/data-service.js");
    const cupibotRoot = path.join(tempDataDir, "cupibot");
    const contextDir = path.join(cupibotRoot, "context");
    const aiDir = path.join(cupibotRoot, "config", "ai", "espanol");
    fs.mkdirSync(contextDir, { recursive: true });
    fs.mkdirSync(aiDir, { recursive: true });

    fs.writeFileSync(
      path.join(contextDir, "runtime-context.json"),
      JSON.stringify([
        { question: "Tienes mascotas?", answer: "", askedBy: "Camila", askedAt: "2026-12-08T00:00:00Z" },
      ], null, 2),
      "utf-8",
    );
    fs.writeFileSync(
      path.join(aiDir, "personal-context.json"),
      JSON.stringify({ entries: [{ question: "De dónde eres?", answer: "Bogotá" }] }, null, 2),
      "utf-8",
    );

    const prevAiLang = process.env.AI_LANGUAGE;
    const prevUiLang = process.env.UI_LANGUAGE;
    process.env.AI_LANGUAGE = "auto";
    process.env.UI_LANGUAGE = "pt-BR";

    try {
      const service = new DataService();
      service.answerRuntimeQuestion({
        question: "tienes mascotas?",
        answer: "sí, tengo un perro golden",
        promoteToPersonalContext: true,
      });
    } finally {
      if (prevAiLang === undefined) delete process.env.AI_LANGUAGE;
      else process.env.AI_LANGUAGE = prevAiLang;
      if (prevUiLang === undefined) delete process.env.UI_LANGUAGE;
      else process.env.UI_LANGUAGE = prevUiLang;
    }

    const service = new DataService();

    const updatedRuntime = service.readRuntimeContext() as Array<Record<string, string>>;
    expect(updatedRuntime).toHaveLength(1);
    expect(updatedRuntime[0]?.answer).toBe("sí, tengo un perro golden");

    const personalRaw = JSON.parse(
      fs.readFileSync(path.join(aiDir, "personal-context.json"), "utf-8"),
    ) as { entries: Array<{ question: string; answer: string }> };
    expect(personalRaw.entries).toHaveLength(2);
    expect(personalRaw.entries[1]).toEqual({
      question: "Tienes mascotas?",
      answer: "sí, tengo un perro golden",
    });

    expect(() => service.answerRuntimeQuestion(null as unknown as { question: string; answer: string }))
      .toThrow("invalid runtime question payload");

    service.deleteRuntimeQuestion("TIENES MASCOTAS?");
    expect(service.readRuntimeContext()).toEqual([]);
  });
});
