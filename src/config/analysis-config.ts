import fs from "node:fs";
import path from "node:path";
import { resolveAiLanguage, resolveAiLanguageDir } from "./ai-config.js";
import { envInt } from "./env.js";

export interface AnalysisConfig {
  systemPrompt: string;
  temperature: number;
  timeoutMs: number;
  maxConversationSamples: number;
}

interface AnalysisConfigRaw {
  systemPrompt: string | string[];
  temperature: number;
  timeoutMs: number;
  maxConversationSamples: number;
}

function normalizePrompt(value: string | string[]): string {
  if (Array.isArray(value)) {
    return value.join("\n");
  }

  return value;
}

export function loadAnalysisConfig(): AnalysisConfig {
  const lang = resolveAiLanguage();
  const filePath = path.join(resolveAiLanguageDir(), "analysis.json");

  if (!fs.existsSync(filePath)) {
    throw new Error(`analysis config not found for AI_LANGUAGE="${lang}" at ${filePath}`);
  }

  const raw = JSON.parse(fs.readFileSync(filePath, "utf-8")) as AnalysisConfigRaw;

  return {
    systemPrompt: normalizePrompt(raw.systemPrompt),
    temperature: raw.temperature,
    timeoutMs: envInt("ANALYSIS_TIMEOUT_MS", raw.timeoutMs),
    maxConversationSamples: raw.maxConversationSamples,
  };
}
