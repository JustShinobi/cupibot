import fs from "node:fs";
import path from "node:path";
import type { InstagramEntry, InstagramStorePort } from "../../domain/types.js";
import { resolveDataPath } from "../../config/data-dir.js";

function defaultFilePath(): string {
  return resolveDataPath("context", "instagrams.json");
}

export class InstagramStore implements InstagramStorePort {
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

  save(entry: InstagramEntry): void {
    const entries = this.loadAll();
    const existingIdx = entries.findIndex((e) =>
      this.matchesKey(e, entry.platformId, entry.name));

    if (existingIdx >= 0) {
      const existing = entries[existingIdx]!;
      if (!existing.platformId && entry.platformId) {
        entries[existingIdx] = { ...existing, platformId: entry.platformId };
        this.writeAtomic(entries);
      }
      if (existing.handle.toLowerCase() === entry.handle.toLowerCase()) {
        return;
      }
    }

    entries.push({
      ...entry,
      kind: entry.kind ?? "instagram",
      closingSent: entry.closingSent ?? false,
    });
    this.writeAtomic(entries);
  }

  loadAll(): InstagramEntry[] {
    if (!fs.existsSync(this.filePath)) {
      return [];
    }
    const raw = fs.readFileSync(this.filePath, "utf-8");

    try {
      return JSON.parse(raw) as InstagramEntry[];
    } catch {
      return [];
    }
  }

  getEntry(platformId: string, name?: string): InstagramEntry | undefined {
    const entries = this.loadAll();
    return entries.find((e) => this.matchesLookup(e, platformId, name));
  }

  hasInstagram(platformId: string, name?: string): boolean {
    return this.getEntry(platformId, name) !== undefined;
  }

  needsClosingMessage(platformId: string, name?: string): boolean {
    const entry = this.getEntry(platformId, name);
    if (!entry) {
      return false;
    }
    return entry.closingSent === false;
  }

  markClosingSent(platformId: string, name?: string): void {
    const entries = this.loadAll();
    let changed = false;

    const updated = entries.map((e) => {
      if (this.matchesLookup(e, platformId, name) && e.closingSent !== true) {
        changed = true;
        return { ...e, closingSent: true };
      }
      return e;
    });

    if (changed) {
      this.writeAtomic(updated);
    }
  }

  private matchesLookup(entry: InstagramEntry, platformId: string, name?: string): boolean {
    if (name !== undefined) {
      return this.matchesKey(entry, platformId, name);
    }
    return (
      (Boolean(entry.platformId) && entry.platformId.toLowerCase() === platformId.toLowerCase())
      || (!entry.platformId && entry.name.toLowerCase() === platformId.toLowerCase())
    );
  }

  private matchesKey(entry: InstagramEntry, platformId: string, name: string): boolean {
    if (platformId && entry.platformId) {
      return entry.platformId.toLowerCase() === platformId.toLowerCase();
    }

    if (name && entry.name) {
      return entry.name.toLowerCase() === name.toLowerCase();
    }

    return (entry.platformId || entry.name).toLowerCase() === (platformId || name).toLowerCase();
  }

  private writeAtomic(entries: InstagramEntry[]): void {
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, `${JSON.stringify(entries, null, 2)}\n`, "utf-8");
    fs.renameSync(tmpPath, this.filePath);
  }
}
