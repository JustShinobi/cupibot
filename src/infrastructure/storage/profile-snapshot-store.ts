import fs from "node:fs";
import path from "node:path";
import { resolveDataPath } from "../../config/data-dir.js";
import type { ProfileSnapshot, ProfileSnapshotStorePort } from "../../domain/types.js";

const MAX_STORED_SNAPSHOTS = 500;

function defaultFilePath(): string {
  return resolveDataPath("context", "profiles.json");
}

function normalizeKey(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function compositeIdentity(snapshot: Pick<ProfileSnapshot, "name" | "age" | "bio">): string {
  return `${normalizeKey(snapshot.name)}::${snapshot.age.trim()}::${normalizeKey(snapshot.bio.slice(0, 80))}`;
}

export class ProfileSnapshotStore implements ProfileSnapshotStorePort {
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

  save(snapshot: ProfileSnapshot): void {
    const cleanName = snapshot.name.trim();
    if (!cleanName) {
      return;
    }

    const normalizedSnapshot: ProfileSnapshot = {
      ...snapshot,
      name: cleanName,
    };
    const identity = compositeIdentity(normalizedSnapshot);
    const entries = this.loadAll().filter((item) => compositeIdentity(item) !== identity);
    entries.push(normalizedSnapshot);

    const bounded = entries.slice(-MAX_STORED_SNAPSHOTS);
    this.writeAtomic(bounded);
  }

  findByName(name: string): ProfileSnapshot | null {
    const targetName = normalizeKey(name);
    if (!targetName) {
      return null;
    }

    const matches = this.loadAll().filter((item) => normalizeKey(item.name) === targetName);
    if (matches.length !== 1) {
      // Avoid injecting a homonym's bio/age when multiple distinct profiles share the same first name
      return null;
    }

    return matches[0] ?? null;
  }

  loadAll(): ProfileSnapshot[] {
    if (!fs.existsSync(this.filePath)) {
      return [];
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, "utf-8")) as unknown;
      return Array.isArray(parsed) ? (parsed as ProfileSnapshot[]) : [];
    } catch {
      return [];
    }
  }

  private writeAtomic(entries: ProfileSnapshot[]): void {
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, `${JSON.stringify(entries, null, 2)}\n`, "utf-8");
    fs.renameSync(tmpPath, this.filePath);
  }
}
