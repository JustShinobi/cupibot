import type { UiLanguage } from "../../../shared/types.js";

export function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));

  if (safe < 60) {
    return `${safe}s`;
  }

  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;

  if (minutes < 60) {
    return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  }

  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;

  return `${hours}h ${String(remMinutes).padStart(2, "0")}m`;
}

export function formatDateTime(iso: string | undefined | null, language: UiLanguage): string {
  if (!iso) {
    return "-";
  }

  const parsed = new Date(iso);

  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }

  return new Intl.DateTimeFormat(language, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

export function formatLogTime(date: Date | string): string {
  const parsed = date instanceof Date ? date : new Date(date);

  if (Number.isNaN(parsed.getTime())) {
    return "--:--:--";
  }

  return parsed.toTimeString().slice(0, 8);
}

export function promptToText(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((line) => String(line ?? "")).join("\n");
  }

  if (typeof value === "string") {
    return value;
  }

  return "";
}

export function textToPromptArray(text: string): string[] {
  return text.replace(/\r\n/g, "\n").split("\n");
}

export function hasTemplatePlaceholder(text: string): boolean {
  return /\[[^\]]{2,40}\]/.test(text) || /@?(?:seu_usuario|tu_usuario|your_handle)\b/i.test(text);
}

export function parseEnvNumber(raw: string | undefined | null, fallback: number): number {
  if (raw === undefined || raw === null || raw.trim() === "") {
    return fallback;
  }

  const parsed = Number(raw);

  return Number.isFinite(parsed) ? parsed : fallback;
}

export const PENDING_QUESTIONS_CHANGED_EVENT = "cupibot:pending-questions-changed";

export function notifyPendingQuestionsChanged(): void {
  window.dispatchEvent(new CustomEvent(PENDING_QUESTIONS_CHANGED_EVENT));
}
