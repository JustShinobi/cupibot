export type UpdateTargetKind =
  | "linux-appimage"
  | "win-portable"
  | "win-nsis"
  | "mac-app"
  | "dev"
  | "unsupported";

export type UpdateUnsupportedReason =
  | "dev-mode"
  | "unsupported-package"
  | "read-only-volume"
  | "missing-platform-asset";

export type UpdatePhase =
  | "idle"
  | "checking"
  | "up-to-date"
  | "available"
  | "downloading"
  | "verifying"
  | "ready"
  | "installing"
  | "error";

export interface UpdateState {
  currentVersion: string;
  latestVersion: string | null;
  targetKind: UpdateTargetKind;
  phase: UpdatePhase;
  canSelfInstall: boolean;
  unsupportedReason: UpdateUnsupportedReason | null;
  assetName: string | null;
  assetSize: number | null;
  downloadedBytes: number;
  totalBytes: number;
  percent: number | null;
  releaseUrl: string | null;
  releaseNotes: string | null;
  publishedAt: string | null;
  checkedAt: string | null;
  errorMessage: string | null;
  silentCheck: boolean;
}

export interface GitHubReleaseAssetPayload {
  name: string;
  browser_download_url: string;
  size: number;
  digest?: string | null;
  content_type?: string;
}

export interface GitHubReleasePayload {
  tag_name: string;
  name?: string | null;
  html_url: string;
  body?: string | null;
  draft?: boolean;
  prerelease?: boolean;
  published_at?: string | null;
  assets: GitHubReleaseAssetPayload[];
}

export interface DetectedUpdateTarget {
  kind: UpdateTargetKind;
  targetPath: string | null;
  canSelfInstall: boolean;
  unsupportedReason: UpdateUnsupportedReason | null;
}

export const DEFAULT_UPDATE_REPO = "JustShinobi/cupibot";

const REPO_SLUG_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

const TRUSTED_GITHUB_HOSTS = new Set([
  "github.com",
  "api.github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "github-releases.githubusercontent.com",
  "codeload.github.com",
]);

export function resolveUpdateRepoSlug(rawOverride?: string): string {
  const candidate = rawOverride?.trim();
  if (!candidate) {
    return DEFAULT_UPDATE_REPO;
  }
  if (!REPO_SLUG_PATTERN.test(candidate) || candidate.includes("..")) {
    throw new Error(`Invalid GitHub repository slug: ${candidate}`);
  }
  return candidate;
}

export function isTrustedGitHubUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" && TRUSTED_GITHUB_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

const SEMVER_PATTERN =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

export function parseSemver(raw: string): ParsedSemver | null {
  const trimmed = raw.trim();
  const match = SEMVER_PATTERN.exec(trimmed);
  if (!match) {
    return null;
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split(".") : [],
  };
}

export function normalizeSemverTag(raw: string): string | null {
  const parsed = parseSemver(raw);
  if (!parsed) {
    return null;
  }
  const base = `${parsed.major}.${parsed.minor}.${parsed.patch}`;
  return parsed.prerelease.length > 0 ? `${base}-${parsed.prerelease.join(".")}` : base;
}

function comparePrereleaseIdentifiers(a: string, b: string): number {
  const aNum = /^\d+$/.test(a);
  const bNum = /^\d+$/.test(b);
  if (aNum && bNum) {
    return Number(a) - Number(b);
  }
  if (aNum) {
    return -1;
  }
  if (bNum) {
    return 1;
  }
  return a.localeCompare(b);
}

export function compareSemver(aRaw: string, bRaw: string): number | null {
  const a = parseSemver(aRaw);
  const b = parseSemver(bRaw);
  if (!a || !b) {
    return null;
  }
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;

  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0;
  if (a.prerelease.length === 0) return 1;
  if (b.prerelease.length === 0) return -1;

  const maxLen = Math.max(a.prerelease.length, b.prerelease.length);
  for (let i = 0; i < maxLen; i += 1) {
    const aId = a.prerelease[i];
    const bId = b.prerelease[i];
    if (aId === undefined) return -1;
    if (bId === undefined) return 1;
    const diff = comparePrereleaseIdentifiers(aId, bId);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function isNewerVersion(currentVersion: string, candidateTag: string): boolean {
  const diff = compareSemver(candidateTag, currentVersion);
  return diff !== null && diff > 0;
}

export interface DetectUpdateTargetInput {
  isPackaged: boolean;
  platform: NodeJS.Platform;
  execPath: string;
  appImagePath?: string | undefined;
  portableExePath?: string | undefined;
}

export function resolveMacAppBundlePath(execPath: string): string | null {
  const normalized = execPath.replace(/\\/g, "/");
  const marker = ".app/Contents/MacOS/";
  const idx = normalized.indexOf(marker);
  if (idx <= 0) {
    return null;
  }
  return normalized.slice(0, idx + 4);
}

export function detectUpdateTarget(input: DetectUpdateTargetInput): DetectedUpdateTarget {
  if (!input.isPackaged) {
    return {
      kind: "dev",
      targetPath: null,
      canSelfInstall: false,
      unsupportedReason: "dev-mode",
    };
  }

  if (input.platform === "linux") {
    const appImage = input.appImagePath?.trim();
    if (appImage) {
      return {
        kind: "linux-appimage",
        targetPath: appImage,
        canSelfInstall: true,
        unsupportedReason: null,
      };
    }
    return {
      kind: "unsupported",
      targetPath: input.execPath,
      canSelfInstall: false,
      unsupportedReason: "unsupported-package",
    };
  }

  if (input.platform === "win32") {
    const portableExe = input.portableExePath?.trim();
    if (portableExe) {
      return {
        kind: "win-portable",
        targetPath: portableExe,
        canSelfInstall: true,
        unsupportedReason: null,
      };
    }
    return {
      kind: "win-nsis",
      targetPath: input.execPath,
      canSelfInstall: true,
      unsupportedReason: null,
    };
  }

  if (input.platform === "darwin") {
    const bundlePath = resolveMacAppBundlePath(input.execPath);
    if (!bundlePath) {
      return {
        kind: "unsupported",
        targetPath: input.execPath,
        canSelfInstall: false,
        unsupportedReason: "unsupported-package",
      };
    }
    if (bundlePath.startsWith("/Volumes/") || bundlePath.includes("/AppTranslocation/")) {
      return {
        kind: "mac-app",
        targetPath: bundlePath,
        canSelfInstall: false,
        unsupportedReason: "read-only-volume",
      };
    }
    return {
      kind: "mac-app",
      targetPath: bundlePath,
      canSelfInstall: true,
      unsupportedReason: null,
    };
  }

  return {
    kind: "unsupported",
    targetPath: input.execPath,
    canSelfInstall: false,
    unsupportedReason: "unsupported-package",
  };
}

function matchesArchitecture(assetNameLower: string, arch: string): { exact: boolean; compatible: boolean } {
  const hasArm64 = /(?:^|[-_.])(arm64|aarch64)(?:[-_.]|$)/.test(assetNameLower);
  const hasX64 = /(?:^|[-_.])(x64|x86_64|amd64)(?:[-_.]|$)/.test(assetNameLower);
  const hasUniversal = /(?:^|[-_.])universal(?:[-_.]|$)/.test(assetNameLower);

  if (arch === "arm64") {
    if (hasArm64 && !hasX64) return { exact: true, compatible: true };
    if (hasUniversal) return { exact: false, compatible: true };
    return { exact: false, compatible: false };
  }

  if (arch === "x64") {
    if (hasX64 && !hasArm64) return { exact: true, compatible: true };
    if (hasUniversal) return { exact: false, compatible: true };
    return { exact: false, compatible: false };
  }

  return { exact: false, compatible: false };
}

export function selectReleaseAssetForTarget(
  assets: readonly GitHubReleaseAssetPayload[],
  targetKind: UpdateTargetKind,
  arch: string = process.arch,
  fallbackPlatform: NodeJS.Platform = process.platform,
): GitHubReleaseAssetPayload | null {
  const effectiveKind: UpdateTargetKind =
    targetKind === "dev" || targetKind === "unsupported"
      ? fallbackPlatform === "win32"
        ? "win-nsis"
        : fallbackPlatform === "darwin"
          ? "mac-app"
          : "linux-appimage"
      : targetKind;

  const candidates = assets.filter((asset) => {
    if (!asset.name || !isTrustedGitHubUrl(asset.browser_download_url)) {
      return false;
    }
    const lower = asset.name.toLowerCase();
    if (lower.endsWith(".blockmap") || lower.endsWith(".yml") || lower.endsWith(".txt") || lower.endsWith(".sha256")) {
      return false;
    }

    const archCheck = matchesArchitecture(lower, arch);
    if (!archCheck.compatible) {
      return false;
    }

    switch (effectiveKind) {
      case "linux-appimage":
        return lower.endsWith(".appimage");
      case "win-portable":
        return lower.endsWith(".exe") && lower.includes("portable");
      case "win-nsis":
        return lower.endsWith(".exe") && !lower.includes("portable");
      case "mac-app":
        return (
          lower.endsWith(".dmg")
          || (lower.endsWith(".zip") && (lower.includes("mac") || lower.includes("darwin")))
        );
      default:
        return false;
    }
  });

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => {
    const aLower = a.name.toLowerCase();
    const bLower = b.name.toLowerCase();
    const aExact = matchesArchitecture(aLower, arch).exact ? 1 : 0;
    const bExact = matchesArchitecture(bLower, arch).exact ? 1 : 0;
    if (aExact !== bExact) {
      return bExact - aExact;
    }
    if (effectiveKind === "mac-app") {
      const aZip = aLower.endsWith(".zip") ? 1 : 0;
      const bZip = bLower.endsWith(".zip") ? 1 : 0;
      if (aZip !== bZip) {
        return bZip - aZip;
      }
    }
    return a.name.localeCompare(b.name);
  });

  return candidates[0] ?? null;
}

const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/i;

export function parseSha256Sums(content: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const match = /^([a-fA-F0-9]{64})\s+\*?(.+)$/.exec(line);
    if (!match) {
      continue;
    }
    const hash = match[1].toLowerCase();
    const fileName = match[2].trim().replace(/^(\.\/)+/, "").split(/[\\/]/).pop();
    if (fileName && SHA256_HEX_PATTERN.test(hash)) {
      result.set(fileName, hash);
    }
  }
  return result;
}

export function extractAssetDigestSha256(asset: GitHubReleaseAssetPayload): string | null {
  const raw = asset.digest?.trim();
  if (!raw) {
    return null;
  }
  const match = /^sha256:([a-fA-F0-9]{64})$/.exec(raw);
  return match ? match[1].toLowerCase() : null;
}

export function resolveExpectedSha256(
  asset: GitHubReleaseAssetPayload,
  sha256SumsContent: string | null,
): string | null {
  const fromDigest = extractAssetDigestSha256(asset);
  const fromSums = sha256SumsContent ? (parseSha256Sums(sha256SumsContent).get(asset.name) ?? null) : null;

  if (fromDigest && fromSums && fromDigest !== fromSums) {
    throw new Error(
      `SHA-256 mismatch between GitHub asset digest (${fromDigest}) and SHA256SUMS.txt (${fromSums}) for ${asset.name}`,
    );
  }

  return fromSums ?? fromDigest;
}


