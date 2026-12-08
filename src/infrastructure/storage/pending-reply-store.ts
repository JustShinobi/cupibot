import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { resolveDataPath } from "../../config/data-dir.js";
import type {
  PendingReplyEntry,
  PendingReplyStorePort,
} from "../../domain/types.js";

function defaultFilePath(): string {
  return resolveDataPath("context", "pending-replies.json");
}

function matchesConversation(
  entry: PendingReplyEntry,
  platformId: string,
  name: string,
): boolean {
  if (platformId && entry.platformId) {
    return entry.platformId.toLowerCase() === platformId.toLowerCase();
  }
  return entry.name.trim().toLowerCase() === name.trim().toLowerCase();
}

export class PendingReplyStore implements PendingReplyStorePort {
  private readonly filePath: string;

  constructor(filePath?: string) {
    this.filePath = filePath ?? defaultFilePath();
    const dir = path.dirname(this.filePath);

    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (!fs.existsSync(this.filePath)) {
      fs.writeFileSync(this.filePath, "[]\n", "utf-8");
    }
  }

  upsertPending(
    input: Omit<PendingReplyEntry, "id" | "status" | "createdAt" | "updatedAt">,
  ): PendingReplyEntry {
    const entries = this.loadAll();
    const now = new Date().toISOString();
    const existingIdx = entries.findIndex((item) =>
      matchesConversation(item, input.platformId, input.name));

    if (existingIdx >= 0) {
      const prev = entries[existingIdx]!;
      if (prev.lastThemMessage === input.lastThemMessage) {
        return prev;
      }

      const updated: PendingReplyEntry = {
        ...prev,
        lastThemMessage: input.lastThemMessage,
        draftMessage: input.draftMessage,
        status: "pending",
        updatedAt: now,
      };
      entries[existingIdx] = updated;
      this.writeAtomic(entries);
      return updated;
    }

    const created: PendingReplyEntry = {
      id: randomUUID(),
      platformId: input.platformId,
      name: input.name,
      lastThemMessage: input.lastThemMessage,
      draftMessage: input.draftMessage,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };
    entries.push(created);
    this.writeAtomic(entries);
    return created;
  }

  approve(id: string, editedMessage?: string): PendingReplyEntry | null {
    const entries = this.loadAll();
    const idx = entries.findIndex((item) => item.id === id);
    if (idx < 0) {
      return null;
    }

    const prev = entries[idx]!;
    const finalMessage = typeof editedMessage === "string" && editedMessage.trim()
      ? editedMessage.trim()
      : prev.draftMessage;
    const updated: PendingReplyEntry = {
      ...prev,
      draftMessage: finalMessage,
      status: "approved",
      updatedAt: new Date().toISOString(),
    };
    entries[idx] = updated;
    this.writeAtomic(entries);
    return updated;
  }

  dismiss(id: string): boolean {
    const entries = this.loadAll();
    const idx = entries.findIndex((item) => item.id === id);
    if (idx < 0) {
      return false;
    }

    const prev = entries[idx]!;
    if (prev.status === "dismissed") {
      return true;
    }

    entries[idx] = {
      ...prev,
      status: "dismissed",
      updatedAt: new Date().toISOString(),
    };
    this.writeAtomic(entries);
    return true;
  }

  markSent(id: string): void {
    const entries = this.loadAll();
    const filtered = entries.filter((item) => item.id !== id);
    if (filtered.length !== entries.length) {
      this.writeAtomic(filtered);
    }
  }

  findForConversation(platformId: string, name: string): PendingReplyEntry | null {
    const entries = this.loadAll();
    return entries.find((item) => matchesConversation(item, platformId, name)) ?? null;
  }

  findApprovedForConversation(platformId: string, name: string): PendingReplyEntry | null {
    const entries = this.loadAll();
    return entries.find(
      (item) => item.status === "approved" && matchesConversation(item, platformId, name),
    ) ?? null;
  }

  loadActive(): PendingReplyEntry[] {
    return this.loadAll().filter((item) => item.status !== "dismissed");
  }

  loadAll(): PendingReplyEntry[] {
    if (!fs.existsSync(this.filePath)) {
      return [];
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, "utf-8")) as unknown;
      return Array.isArray(parsed) ? (parsed as PendingReplyEntry[]) : [];
    } catch {
      return [];
    }
  }

  private writeAtomic(entries: PendingReplyEntry[]): void {
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, `${JSON.stringify(entries, null, 2)}\n`, "utf-8");
    fs.renameSync(tmpPath, this.filePath);
  }
}
