import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { assertSafeFileName } from "../../shared/path-safety.js";
import {
  DEFAULT_UPDATE_REPO,
  isNewerVersion,
  isTrustedGitHubUrl,
  normalizeSemverTag,
  resolveExpectedSha256,
  resolveUpdateRepoSlug,
  selectReleaseAssetForTarget,
  type DetectedUpdateTarget,
  type GitHubReleaseAssetPayload,
  type GitHubReleasePayload,
  type UpdateState,
} from "../../shared/updater.js";
import {
  applyDownloadedUpdate,
  verifyDownloadedBinarySignature,
  type ApplyDownloadedUpdateOptions,
} from "./update-installer.js";

export interface UpdateServiceOptions {
  currentVersion: string;
  stagingDir: string;
  detectTarget: () => DetectedUpdateTarget;
  isSessionRunning: () => boolean;
  onStateChange: (state: UpdateState) => void;
  onQuitForRelaunch: () => void;
  repoSlug?: string;
  arch?: string;
  platform?: NodeJS.Platform;
  fetchFn?: typeof fetch;
  applyUpdateFn?: (options: ApplyDownloadedUpdateOptions) => Promise<void>;
  checkTimeoutMs?: number;
  streamIdleTimeoutMs?: number;
}

interface PendingReleaseContext {
  version: string;
  asset: GitHubReleaseAssetPayload;
  sha256SumsAsset: GitHubReleaseAssetPayload | null;
}

interface ReadyArtifactContext {
  version: string;
  filePath: string;
  assetName: string;
  expectedSha256: string;
}

const MAX_SHA256SUMS_BYTES = 64 * 1024;
const MAX_UPDATE_ARTIFACT_BYTES = 512 * 1024 * 1024;
const PROGRESS_EMIT_INTERVAL_MS = 100;

async function computeFileSha256(filePath: string): Promise<string> {
  const hasher = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) {
    hasher.update(chunk as Buffer);
  }
  return hasher.digest("hex").toLowerCase();
}

export class UpdateService {
  private readonly currentVersion: string;
  private readonly stagingDir: string;
  private readonly detectTarget: () => DetectedUpdateTarget;
  private readonly isSessionRunning: () => boolean;
  private readonly onStateChange: (state: UpdateState) => void;
  private readonly onQuitForRelaunch: () => void;
  private readonly repoSlug: string;
  private readonly arch: string;
  private readonly platform: NodeJS.Platform;
  private readonly fetchFn: typeof fetch;
  private readonly applyUpdateFn: (options: ApplyDownloadedUpdateOptions) => Promise<void>;
  private readonly checkTimeoutMs: number;
  private readonly streamIdleTimeoutMs: number;

  private state: UpdateState;
  private pendingRelease: PendingReleaseContext | null = null;
  private readyArtifact: ReadyArtifactContext | null = null;
  private checkPromise: Promise<UpdateState> | null = null;
  private downloadPromise: Promise<UpdateState> | null = null;
  private downloadAttemptSeq = 0;

  constructor(options: UpdateServiceOptions) {
    this.currentVersion = normalizeSemverTag(options.currentVersion) ?? options.currentVersion.trim();
    this.stagingDir = options.stagingDir;
    this.detectTarget = options.detectTarget;
    this.isSessionRunning = options.isSessionRunning;
    this.onStateChange = options.onStateChange;
    this.onQuitForRelaunch = options.onQuitForRelaunch;
    this.repoSlug = resolveUpdateRepoSlug(options.repoSlug ?? DEFAULT_UPDATE_REPO);
    this.arch = options.arch ?? process.arch;
    this.platform = options.platform ?? process.platform;
    this.fetchFn = options.fetchFn ?? globalThis.fetch;
    this.applyUpdateFn = options.applyUpdateFn ?? applyDownloadedUpdate;
    this.checkTimeoutMs = options.checkTimeoutMs ?? 15_000;
    this.streamIdleTimeoutMs = options.streamIdleTimeoutMs ?? 30_000;

    const target = this.detectTarget();
    this.state = {
      currentVersion: this.currentVersion,
      latestVersion: null,
      targetKind: target.kind,
      phase: "idle",
      canSelfInstall: target.canSelfInstall,
      unsupportedReason: target.unsupportedReason,
      assetName: null,
      assetSize: null,
      downloadedBytes: 0,
      totalBytes: 0,
      percent: null,
      releaseUrl: null,
      releaseNotes: null,
      publishedAt: null,
      checkedAt: null,
      errorMessage: null,
      silentCheck: false,
    };
  }

  getState(): UpdateState {
    return { ...this.state };
  }

  async cleanupStaging(): Promise<void> {
    if (
      this.state.phase === "downloading"
      || this.state.phase === "verifying"
      || this.state.phase === "ready"
      || this.state.phase === "installing"
    ) {
      return;
    }
    await rm(this.stagingDir, { recursive: true, force: true }).catch(() => undefined);
  }

  private updateState(patch: Partial<UpdateState>): UpdateState {
    this.state = {
      ...this.state,
      ...patch,
    };
    const snapshot = this.getState();
    this.onStateChange(snapshot);
    return snapshot;
  }

  private isActiveTransfer(): boolean {
    return (
      this.downloadPromise !== null
      || this.state.phase === "downloading"
      || this.state.phase === "verifying"
      || this.state.phase === "installing"
    );
  }

  async checkForUpdates(options: { silent?: boolean } = {}): Promise<UpdateState> {
    if (this.checkPromise) {
      return this.checkPromise;
    }
    if (this.isActiveTransfer()) {
      return this.getState();
    }

    const silent = options.silent === true;
    this.checkPromise = this.performCheck(silent);
    try {
      return await this.checkPromise;
    } finally {
      this.checkPromise = null;
    }
  }

  private async performCheck(silent: boolean, allowDuringTransfer = false): Promise<UpdateState> {
    const target = this.detectTarget();
    this.updateState({
      targetKind: target.kind,
      phase: "checking",
      errorMessage: null,
      silentCheck: silent,
    });

    const apiUrl = `https://api.github.com/repos/${this.repoSlug}/releases/latest`;
    const fallbackReleasesUrl = `https://github.com/${this.repoSlug}/releases`;

    try {
      const response = await this.fetchFn(apiUrl, {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": `CupiBot/${this.currentVersion}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
        signal: AbortSignal.timeout(this.checkTimeoutMs),
      });

      if (!allowDuringTransfer && this.isActiveTransfer()) {
        return this.getState();
      }

      const checkedAt = new Date().toISOString();

      if (response.status === 404) {
        this.pendingRelease = null;
        this.readyArtifact = null;
        return this.updateState({
          phase: "up-to-date",
          latestVersion: this.currentVersion,
          canSelfInstall: target.canSelfInstall,
          unsupportedReason: target.unsupportedReason,
          releaseUrl: fallbackReleasesUrl,
          checkedAt,
          errorMessage: null,
        });
      }

      if (!response.ok) {
        throw new Error(`GitHub Releases API returned HTTP ${response.status}`);
      }

      const payload = (await response.json()) as GitHubReleasePayload;
      if (!allowDuringTransfer && this.isActiveTransfer()) {
        return this.getState();
      }

      const latestVersion = typeof payload.tag_name === "string"
        ? normalizeSemverTag(payload.tag_name)
        : null;

      if (!latestVersion || payload.draft === true || payload.prerelease === true) {
        this.pendingRelease = null;
        this.readyArtifact = null;
        return this.updateState({
          phase: "up-to-date",
          latestVersion: this.currentVersion,
          canSelfInstall: target.canSelfInstall,
          unsupportedReason: target.unsupportedReason,
          releaseUrl: fallbackReleasesUrl,
          checkedAt,
          errorMessage: null,
        });
      }

      const releaseUrl =
        typeof payload.html_url === "string" && isTrustedGitHubUrl(payload.html_url)
          ? payload.html_url
          : fallbackReleasesUrl;

      if (!isNewerVersion(this.currentVersion, latestVersion)) {
        this.pendingRelease = null;
        this.readyArtifact = null;
        return this.updateState({
          phase: "up-to-date",
          latestVersion,
          canSelfInstall: target.canSelfInstall,
          unsupportedReason: target.unsupportedReason,
          assetName: null,
          assetSize: null,
          releaseUrl,
          releaseNotes: payload.body ?? null,
          publishedAt: payload.published_at ?? null,
          checkedAt,
          errorMessage: null,
        });
      }

      const assets = Array.isArray(payload.assets) ? payload.assets : [];
      const selectedAsset = selectReleaseAssetForTarget(
        assets,
        target.kind,
        this.arch,
        this.platform,
      );
      const sha256SumsAsset =
        assets.find((item) => {
          const lower = item.name?.toLowerCase() ?? "";
          return (lower === "sha256sums.txt" || lower === "sha256sums") && isTrustedGitHubUrl(item.browser_download_url);
        }) ?? null;

      const canSelfInstall = target.canSelfInstall && selectedAsset !== null;
      const unsupportedReason = !target.canSelfInstall
        ? target.unsupportedReason
        : selectedAsset === null
          ? "missing-platform-asset"
          : null;

      if (selectedAsset && canSelfInstall) {
        this.pendingRelease = {
          version: latestVersion,
          asset: selectedAsset,
          sha256SumsAsset,
        };
      } else {
        this.pendingRelease = null;
      }

      if (!canSelfInstall || (this.readyArtifact && this.readyArtifact.version !== latestVersion)) {
        this.readyArtifact = null;
      }

      if (this.readyArtifact && this.readyArtifact.version === latestVersion) {
        try {
          const existing = await stat(this.readyArtifact.filePath);
          const diskHash = existing.isFile() && existing.size > 0
            ? await computeFileSha256(this.readyArtifact.filePath)
            : null;
          if (!allowDuringTransfer && this.isActiveTransfer()) {
            return this.getState();
          }
          if (diskHash && diskHash === this.readyArtifact.expectedSha256) {
            return this.updateState({
              phase: "ready",
              latestVersion,
              canSelfInstall,
              unsupportedReason,
              assetName: this.readyArtifact.assetName,
              assetSize: existing.size,
              downloadedBytes: existing.size,
              totalBytes: existing.size,
              percent: 100,
              releaseUrl,
              releaseNotes: payload.body ?? null,
              publishedAt: payload.published_at ?? null,
              checkedAt,
              errorMessage: null,
            });
          }
          this.readyArtifact = null;
        } catch {
          this.readyArtifact = null;
        }
      }

      return this.updateState({
        phase: "available",
        latestVersion,
        canSelfInstall,
        unsupportedReason,
        assetName: selectedAsset?.name ?? null,
        assetSize: selectedAsset?.size ?? null,
        downloadedBytes: 0,
        totalBytes: selectedAsset?.size ?? 0,
        percent: null,
        releaseUrl,
        releaseNotes: payload.body ?? null,
        publishedAt: payload.published_at ?? null,
        checkedAt,
        errorMessage: null,
      });
    } catch (error) {
      if (!allowDuringTransfer && this.isActiveTransfer()) {
        return this.getState();
      }
      const detail = error instanceof Error ? error.message : String(error);
      return this.updateState({
        phase: "error",
        checkedAt: new Date().toISOString(),
        errorMessage: detail,
        silentCheck: silent,
      });
    }
  }

  async downloadAndInstall(): Promise<UpdateState> {
    if (this.downloadPromise) {
      return this.downloadPromise;
    }
    if (this.state.phase === "installing") {
      return this.getState();
    }

    this.downloadPromise = this.runDownloadAndInstallLocked();
    try {
      return await this.downloadPromise;
    } finally {
      this.downloadPromise = null;
    }
  }

  private async runDownloadAndInstallLocked(): Promise<UpdateState> {
    if (this.checkPromise) {
      await this.checkPromise.catch(() => undefined);
    }

    if (this.state.phase === "ready" && this.readyArtifact) {
      await this.executeInstallReady();
      return this.getState();
    }

    if (!this.pendingRelease) {
      await this.performCheck(false, true);
    }

    if (!this.pendingRelease) {
      throw new Error("No installable update available for this platform");
    }

    return this.performDownloadAndMaybeInstall(this.pendingRelease);
  }

  private async performDownloadAndMaybeInstall(
    release: PendingReleaseContext,
  ): Promise<UpdateState> {
    let partPath: string | null = null;

    try {
      if (release.asset.size <= 0 || release.asset.size > MAX_UPDATE_ARTIFACT_BYTES) {
        throw new Error(
          `Invalid update binary size (${release.asset.size} bytes; max ${MAX_UPDATE_ARTIFACT_BYTES})`,
        );
      }

      const safeName = assertSafeFileName(release.asset.name);
      const versionDir = path.join(this.stagingDir, `v${release.version}`);
      const seq = ++this.downloadAttemptSeq;
      partPath = path.join(versionDir, `${safeName}.part-${process.pid}-${seq}`);
      const finalPath = path.join(versionDir, safeName);

      await mkdir(versionDir, { recursive: true });

      const sha256SumsText = release.sha256SumsAsset
        ? await this.fetchSha256SumsText(release.sha256SumsAsset)
        : null;
      const expectedSha256 = resolveExpectedSha256(release.asset, sha256SumsText);

      if (!expectedSha256) {
        throw new Error(
          `Missing SHA-256 checksum metadata for ${safeName}. Refusing to execute unverified binary.`,
        );
      }

      this.updateState({
        phase: "downloading",
        downloadedBytes: 0,
        totalBytes: release.asset.size,
        percent: 0,
        errorMessage: null,
        silentCheck: false,
      });

      const actualSha256 = await this.streamArtifactToDisk(release.asset, partPath);

      this.updateState({
        phase: "verifying",
        percent: 100,
      });

      if (actualSha256 !== expectedSha256) {
        throw new Error(
          `SHA-256 verification failed for ${safeName} (expected ${expectedSha256}, got ${actualSha256})`,
        );
      }

      const target = this.detectTarget();
      await verifyDownloadedBinarySignature(partPath, safeName, target.kind, this.arch);
      await rm(finalPath, { force: true }).catch(() => undefined);
      await rename(partPath, finalPath);

      this.readyArtifact = {
        version: release.version,
        filePath: finalPath,
        assetName: safeName,
        expectedSha256,
      };

      const readyState = this.updateState({
        phase: "ready",
        downloadedBytes: release.asset.size || this.state.downloadedBytes,
        totalBytes: release.asset.size || this.state.totalBytes,
        percent: 100,
        errorMessage: null,
      });

      if (this.isSessionRunning()) {
        return readyState;
      }

      await this.executeInstallReady();
      return this.getState();
    } catch (error) {
      if (partPath) {
        await rm(partPath, { force: true }).catch(() => undefined);
      }
      const detail = error instanceof Error ? error.message : String(error);
      this.updateState({
        phase: "error",
        errorMessage: detail,
        silentCheck: false,
      });
      throw error;
    }
  }

  async installReadyUpdate(): Promise<void> {
    if (this.state.phase === "installing") {
      return;
    }
    if (this.downloadPromise) {
      await this.downloadPromise;
      return;
    }

    this.downloadPromise = (async () => {
      await this.executeInstallReady();
      return this.getState();
    })();
    try {
      await this.downloadPromise;
    } finally {
      this.downloadPromise = null;
    }
  }

  private async executeInstallReady(): Promise<void> {
    if (this.state.phase === "installing") {
      return;
    }
    if (!this.readyArtifact) {
      throw new Error("No verified update artifact is staged for installation");
    }
    if (this.isSessionRunning()) {
      throw new Error("Stop the active automation session before installing the update");
    }

    const target = this.detectTarget();
    const artifact = this.readyArtifact;

    this.updateState({
      phase: "installing",
      errorMessage: null,
      silentCheck: false,
    });

    try {
      const diskSha256 = await computeFileSha256(artifact.filePath);
      if (diskSha256 !== artifact.expectedSha256) {
        this.readyArtifact = null;
        await rm(artifact.filePath, { force: true }).catch(() => undefined);
        throw new Error(
          `Staged update SHA-256 integrity check failed for ${artifact.assetName} (expected ${artifact.expectedSha256}, got ${diskSha256})`,
        );
      }

      await this.applyUpdateFn({
        downloadedFilePath: artifact.filePath,
        assetName: artifact.assetName,
        target,
        stagingRootDir: this.stagingDir,
        expectedArch: this.arch,
        onQuitForRelaunch: this.onQuitForRelaunch,
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.updateState({
        phase: "error",
        errorMessage: detail,
        silentCheck: false,
      });
      throw error;
    }
  }

  private async fetchSha256SumsText(asset: GitHubReleaseAssetPayload): Promise<string | null> {
    if (!isTrustedGitHubUrl(asset.browser_download_url) || asset.size > MAX_SHA256SUMS_BYTES) {
      return null;
    }
    const response = await this.fetchFn(asset.browser_download_url, {
      headers: { "User-Agent": `CupiBot/${this.currentVersion}` },
      redirect: "follow",
      signal: AbortSignal.timeout(this.checkTimeoutMs),
    });
    if (!response.ok || !response.body) {
      return null;
    }
    if (response.url && !isTrustedGitHubUrl(response.url)) {
      throw new Error(`Untrusted redirect host for SHA256SUMS: ${response.url}`);
    }

    const chunks: Buffer[] = [];
    let total = 0;
    const reader = Readable.fromWeb(
      response.body as import("node:stream/web").ReadableStream,
    );
    for await (const chunk of reader) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
      total += buf.length;
      if (total > MAX_SHA256SUMS_BYTES) {
        reader.destroy();
        return null;
      }
      chunks.push(buf);
    }
    return Buffer.concat(chunks, total).toString("utf-8");
  }

  private async streamArtifactToDisk(
    asset: GitHubReleaseAssetPayload,
    destPath: string,
  ): Promise<string> {
    if (!isTrustedGitHubUrl(asset.browser_download_url)) {
      throw new Error(`Untrusted download URL: ${asset.browser_download_url}`);
    }
    if (asset.size <= 0 || asset.size > MAX_UPDATE_ARTIFACT_BYTES) {
      throw new Error(
        `Invalid update binary size (${asset.size} bytes; max ${MAX_UPDATE_ARTIFACT_BYTES})`,
      );
    }

    const abortController = new AbortController();
    let idleTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      abortController.abort(new Error("Update download timed out waiting for server response"));
    }, this.streamIdleTimeoutMs);

    const refreshIdleTimer = () => {
      if (idleTimer) {
        clearTimeout(idleTimer);
      }
      idleTimer = setTimeout(() => {
        abortController.abort(new Error("Update download stalled (no bytes received for 30s)"));
      }, this.streamIdleTimeoutMs);
    };

    try {
      const response = await this.fetchFn(asset.browser_download_url, {
        headers: {
          Accept: "application/octet-stream",
          "User-Agent": `CupiBot/${this.currentVersion}`,
        },
        redirect: "follow",
        signal: abortController.signal,
      });

      if (!response.ok || !response.body) {
        throw new Error(`Download failed with HTTP ${response.status}`);
      }
      if (response.url && !isTrustedGitHubUrl(response.url)) {
        throw new Error(`Refusing untrusted redirect target: ${response.url}`);
      }

      refreshIdleTimer();

      const headerLength = Number(response.headers.get("content-length") ?? 0);
      const expectedBytes = asset.size > 0 ? asset.size : headerLength;
      const maxAllowedBytes = Math.min(
        MAX_UPDATE_ARTIFACT_BYTES,
        expectedBytes > 0 ? expectedBytes : MAX_UPDATE_ARTIFACT_BYTES,
      );
      const hasher = createHash("sha256");
      let received = 0;
      let lastEmitAt = 0;

      const progressTransform = new Transform({
        transform: (chunk: Buffer, _encoding, callback) => {
          refreshIdleTimer();
          received += chunk.length;
          if (received > maxAllowedBytes) {
            callback(
              new Error(
                `Update stream exceeded declared size limit (${received} > ${maxAllowedBytes} bytes)`,
              ),
            );
            return;
          }
          hasher.update(chunk);

          const now = Date.now();
          if (now - lastEmitAt >= PROGRESS_EMIT_INTERVAL_MS || (expectedBytes > 0 && received >= expectedBytes)) {
            lastEmitAt = now;
            const percent = expectedBytes > 0
              ? Math.min(100, Math.round((received / expectedBytes) * 100))
              : null;
            this.updateState({
              phase: "downloading",
              downloadedBytes: received,
              totalBytes: expectedBytes,
              percent,
            });
          }
          callback(null, chunk);
        },
      });

      const nodeReadable = Readable.fromWeb(
        response.body as import("node:stream/web").ReadableStream,
      );
      await pipeline(nodeReadable, progressTransform, createWriteStream(destPath));

      if (asset.size > 0 && received !== asset.size) {
        throw new Error(
          `Incomplete download for ${asset.name}: expected ${asset.size} bytes, received ${received}`,
        );
      }

      this.updateState({
        phase: "downloading",
        downloadedBytes: received,
        totalBytes: expectedBytes || received,
        percent: 100,
      });

      return hasher.digest("hex").toLowerCase();
    } finally {
      if (idleTimer) {
        clearTimeout(idleTimer);
      }
    }
  }
}

