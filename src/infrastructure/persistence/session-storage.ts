import fs from "node:fs";
import path from "node:path";
import type { Platform } from "../../domain/types.js";
import { resolveDataPath } from "../../config/data-dir.js";

const USER_DATA_DIR_NAME = "user-data";
const SESSION_STATE_FILE = "session-state.json";

interface StoredSessionState {
  verified: boolean;
  updatedAt: string;
}

export function assertValidPlatform(platform: unknown): Platform {
  if (platform === "tinder" || platform === "bumble") {
    return platform;
  }
  throw new Error(`Invalid platform: ${String(platform)}`);
}

export function resolveBrowserSessionDir(platform: Platform): string {
  const safePlatform = assertValidPlatform(platform);
  return resolveDataPath(USER_DATA_DIR_NAME, safePlatform);
}

export function browserSessionExists(platform: Platform): boolean {
  const profileDir = path.join(resolveBrowserSessionDir(platform), "Default");

  return fs.existsSync(profileDir);
}

export function markBrowserSessionVerified(platform: Platform, verified: boolean): void {
  const dir = resolveUserDataDir(platform);
  const statePath = path.join(dir, SESSION_STATE_FILE);
  const payload: StoredSessionState = {
    verified,
    updatedAt: new Date().toISOString(),
  };

  fs.writeFileSync(statePath, `${JSON.stringify(payload, null, 2)}\n`, "utf-8");
}

export function isBrowserSessionAuthenticated(platform: Platform): boolean {
  if (!browserSessionExists(platform)) {
    return false;
  }

  const statePath = path.join(resolveBrowserSessionDir(platform), SESSION_STATE_FILE);
  if (!fs.existsSync(statePath)) {
    return true;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(statePath, "utf-8")) as Partial<StoredSessionState>;
    return parsed.verified !== false;
  } catch {
    return true;
  }
}

export function resolveUserDataDir(platform: Platform): string {
  const dir = resolveBrowserSessionDir(platform);

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  return dir;
}
