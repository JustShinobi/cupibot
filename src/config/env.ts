import fs from "node:fs";
import dotenv from "dotenv";
import type { UiLanguage } from "../domain/types.js";
import { resolveDataPath } from "./data-dir.js";

let envLoaded = false;
const loadedEnvKeys = new Set<string>();
const initialProcessKeys = new Set<string>(Object.keys(process.env));

export function loadEnv(forceOverride = false): void {
  if (envLoaded && !forceOverride) {
    return;
  }

  const envPath = resolveDataPath(".env");
  const candidatePath = fs.existsSync(envPath) ? envPath : ".env";

  if (forceOverride) {
    for (const key of loadedEnvKeys) {
      if (!initialProcessKeys.has(key)) {
        delete process.env[key];
      }
    }
    loadedEnvKeys.clear();
  }

  if (fs.existsSync(candidatePath)) {
    const parsed = dotenv.parse(fs.readFileSync(candidatePath, "utf-8"));

    for (const [key, value] of Object.entries(parsed)) {
      if (forceOverride || process.env[key] === undefined) {
        process.env[key] = value;
        loadedEnvKeys.add(key);
      }
    }
  }

  envLoaded = true;
}

loadEnv();

export function reloadEnv(): void {
  envLoaded = false;
  loadEnv(true);
}

export function envBool(key: string, fallback: boolean): boolean {
  const raw = process.env[key];

  if (raw === undefined || raw === "") {
    return fallback;
  }

  return raw === "true" || raw === "1";
}

export function envInt(key: string, fallback: number): number {
  const raw = process.env[key];

  if (raw === undefined || raw === "") {
    return fallback;
  }

  const parsed = parseInt(raw, 10);

  if (Number.isNaN(parsed)) {
    throw new Error(`invalid integer for env var ${key}: "${raw}"`);
  }

  return parsed;
}

export function envString(key: string, fallback: string): string {
  const raw = process.env[key];

  if (raw === undefined || raw === "") {
    return fallback;
  }

  return raw;
}

export function normalizeOllamaUrl(url: string): string {
  try {
    const parsed = new URL(url);

    if (parsed.hostname === "localhost") {
      parsed.hostname = "127.0.0.1";
    }

    return parsed.toString().replace(/\/$/, "");
  } catch {
    return "http://127.0.0.1:11434";
  }
}

export function normalizeApiBaseUrl(url: string, fallback: string): string {
  try {
    const parsed = new URL(url);

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return fallback;
    }

    return parsed.toString().replace(/\/$/, "");
  } catch {
    return fallback;
  }
}

export function resolveUiLanguage(rawValue?: string): UiLanguage {
  const raw = (rawValue ?? envString("UI_LANGUAGE", "pt-BR")).trim().toLowerCase();

  if (raw === "es" || raw.startsWith("es-") || raw === "espanol" || raw === "español") {
    return "es";
  }

  if (raw === "en" || raw.startsWith("en-") || raw === "english" || raw === "ingles" || raw === "inglés") {
    return "en";
  }

  return "pt-BR";
}

export function envOneOf<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const raw = process.env[key];

  if (raw === undefined || raw === "") {
    return fallback;
  }

  const normalized = raw.toLowerCase() as T;

  if (!allowed.includes(normalized)) {
    throw new Error(
      `invalid value for env var ${key}: "${raw}" (allowed: ${allowed.join(", ")})`,
    );
  }

  return normalized;
}
