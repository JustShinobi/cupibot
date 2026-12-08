import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { UpdateService } from "../desktop/main/services/update-service.js";
import type { UpdateState } from "../desktop/shared/updater.js";
import { withTempDir } from "./helpers/temp-dir.js";

function makeElfPayload(label: string): Buffer {
  const header = Buffer.alloc(64, 0);
  header[0] = 0x7f;
  header[1] = 0x45;
  header[2] = 0x4c;
  header[3] = 0x46;
  header.writeUInt16LE(0x003e, 18); // EM_X86_64
  const body = Buffer.from(label.padEnd(128, "_"), "utf8");
  return Buffer.concat([header, body]);
}

function sha256Hex(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

function makeBinaryResponse(buf: Buffer, finalUrl: string): Response {
  const response = new Response(new Uint8Array(buf), {
    status: 200,
    headers: { "content-length": String(buf.length) },
  });
  Object.defineProperty(response, "url", { value: finalUrl });
  return response;
}

describe("UpdateService end-to-end flow", () => {
  it("reports up-to-date when GitHub release matches or is older than currentVersion", async () => {
    await withTempDir("cupibot-upd-uptodate-", async (dir) => {
      const states: UpdateState[] = [];
      const fetchFn = vi.fn(async () =>
        new Response(
          JSON.stringify({
            tag_name: "v1.2.0",
            html_url: "https://github.com/JustShinobi/cupibot/releases/tag/v1.2.0",
            assets: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ) as unknown as typeof fetch;

      const svc = new UpdateService({
        currentVersion: "1.2.0",
        stagingDir: path.join(dir, "staging"),
        detectTarget: () => ({
          kind: "linux-appimage",
          targetPath: path.join(dir, "CupiBot.AppImage"),
          canSelfInstall: true,
          unsupportedReason: null,
        }),
        isSessionRunning: () => false,
        onStateChange: (s) => states.push(s),
        onQuitForRelaunch: vi.fn(),
        fetchFn,
      });

      const finalState = await svc.checkForUpdates();
      expect(finalState.phase).toBe("up-to-date");
      expect(finalState.latestVersion).toBe("1.2.0");
      expect(states.map((s) => s.phase)).toEqual(["checking", "up-to-date"]);
    });
  });

  it("downloads, verifies SHA-256 + ELF header, atomically replaces binary, and triggers relaunch", async () => {
    await withTempDir("cupibot-upd-e2e-", async (dir) => {
      const currentAppImage = path.join(dir, "CupiBot.AppImage");
      await writeFile(currentAppImage, makeElfPayload("OLD_BINARY_1.2.0"));

      const newBinary = makeElfPayload("NEW_BINARY_1.3.0_UPDATED");
      const newHash = sha256Hex(newBinary);
      const assetUrl =
        "https://github.com/JustShinobi/cupibot/releases/download/v1.3.0/CupiBot-1.3.0-linux-x64.AppImage";
      const sumsUrl =
        "https://github.com/JustShinobi/cupibot/releases/download/v1.3.0/SHA256SUMS.txt";

      const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/releases/latest")) {
          return new Response(
            JSON.stringify({
              tag_name: "v1.3.0",
              html_url: "https://github.com/JustShinobi/cupibot/releases/tag/v1.3.0",
              body: "Self-update release",
              assets: [
                {
                  name: "CupiBot-1.3.0-linux-x64.AppImage",
                  browser_download_url: assetUrl,
                  size: newBinary.length,
                  digest: `sha256:${newHash}`,
                },
                {
                  name: "SHA256SUMS.txt",
                  browser_download_url: sumsUrl,
                  size: 96,
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url === sumsUrl) {
          return makeBinaryResponse(
            Buffer.from(`${newHash}  CupiBot-1.3.0-linux-x64.AppImage\n`),
            "https://release-assets.githubusercontent.com/sums",
          );
        }
        if (url === assetUrl) {
          return makeBinaryResponse(
            newBinary,
            "https://release-assets.githubusercontent.com/appimage",
          );
        }
        return new Response("not found", { status: 404 });
      }) as unknown as typeof fetch;

      const states: UpdateState[] = [];
      const applyUpdateFn = vi.fn(async (opts) => {
        const downloaded = await readFile(opts.downloadedFilePath);
        await writeFile(currentAppImage, downloaded);
        opts.onQuitForRelaunch();
      });
      const onQuit = vi.fn();

      const svc = new UpdateService({
        currentVersion: "1.2.0",
        stagingDir: path.join(dir, "staging"),
        detectTarget: () => ({
          kind: "linux-appimage",
          targetPath: currentAppImage,
          canSelfInstall: true,
          unsupportedReason: null,
        }),
        isSessionRunning: () => false,
        onStateChange: (s) => states.push(s),
        onQuitForRelaunch: onQuit,
        applyUpdateFn,
        fetchFn,
        arch: "x64",
        platform: "linux",
      });

      const checkState = await svc.checkForUpdates();
      expect(checkState.phase).toBe("available");
      expect(checkState.latestVersion).toBe("1.3.0");
      expect(checkState.canSelfInstall).toBe(true);

      await svc.downloadAndInstall();

      expect(applyUpdateFn).toHaveBeenCalledTimes(1);
      expect(onQuit).toHaveBeenCalledTimes(1);
      const replacedContent = await readFile(currentAppImage);
      expect(replacedContent.equals(newBinary)).toBe(true);
      expect(states.map((s) => s.phase)).toContain("verifying");
      expect(states.at(-1)?.phase).toBe("installing");
    });
  });

  it("rejects tampered binaries on SHA-256 mismatch and never executes installer", async () => {
    await withTempDir("cupibot-upd-tamper-", async (dir) => {
      const expectedPayload = makeElfPayload("EXPECTED_1.3.0");
      const tamperedPayload = makeElfPayload("TAMPERED_MALICIOUS_1.3.0");
      const expectedHash = sha256Hex(expectedPayload);
      const assetUrl =
        "https://github.com/JustShinobi/cupibot/releases/download/v1.3.0/CupiBot-1.3.0-linux-x64.AppImage";

      const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/releases/latest")) {
          return new Response(
            JSON.stringify({
              tag_name: "v1.3.0",
              html_url: "https://github.com/JustShinobi/cupibot/releases/tag/v1.3.0",
              assets: [
                {
                  name: "CupiBot-1.3.0-linux-x64.AppImage",
                  browser_download_url: assetUrl,
                  size: tamperedPayload.length,
                  digest: `sha256:${expectedHash}`,
                },
              ],
            }),
            { status: 200 },
          );
        }
        return makeBinaryResponse(
          tamperedPayload,
          "https://release-assets.githubusercontent.com/tampered",
        );
      }) as unknown as typeof fetch;

      const applyUpdateFn = vi.fn();
      const svc = new UpdateService({
        currentVersion: "1.2.0",
        stagingDir: path.join(dir, "staging"),
        detectTarget: () => ({
          kind: "linux-appimage",
          targetPath: path.join(dir, "CupiBot.AppImage"),
          canSelfInstall: true,
          unsupportedReason: null,
        }),
        isSessionRunning: () => false,
        onStateChange: () => undefined,
        onQuitForRelaunch: vi.fn(),
        applyUpdateFn,
        fetchFn,
        arch: "x64",
        platform: "linux",
      });

      await expect(svc.downloadAndInstall()).rejects.toThrow(/sha-256 verification failed/i);
      expect(applyUpdateFn).not.toHaveBeenCalled();
      expect(svc.getState().phase).toBe("error");
    });
  });

  it("stages update as ready while a session is active, then installs once the session stops", async () => {
    await withTempDir("cupibot-upd-session-", async (dir) => {
      const payload = makeElfPayload("NEW_1.3.0_SESSION_SAFE");
      const hash = sha256Hex(payload);
      const assetUrl =
        "https://github.com/JustShinobi/cupibot/releases/download/v1.3.0/CupiBot-1.3.0-linux-x64.AppImage";

      let sessionActive = true;
      const applyUpdateFn = vi.fn(async (opts) => {
        opts.onQuitForRelaunch();
      });
      const onQuit = vi.fn();

      const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/releases/latest")) {
          return new Response(
            JSON.stringify({
              tag_name: "v1.3.0",
              html_url: "https://github.com/JustShinobi/cupibot/releases/tag/v1.3.0",
              assets: [
                {
                  name: "CupiBot-1.3.0-linux-x64.AppImage",
                  browser_download_url: assetUrl,
                  size: payload.length,
                  digest: `sha256:${hash}`,
                },
              ],
            }),
            { status: 200 },
          );
        }
        return makeBinaryResponse(payload, "https://release-assets.githubusercontent.com/ok");
      }) as unknown as typeof fetch;

      const svc = new UpdateService({
        currentVersion: "1.2.0",
        stagingDir: path.join(dir, "staging"),
        detectTarget: () => ({
          kind: "linux-appimage",
          targetPath: path.join(dir, "CupiBot.AppImage"),
          canSelfInstall: true,
          unsupportedReason: null,
        }),
        isSessionRunning: () => sessionActive,
        onStateChange: () => undefined,
        onQuitForRelaunch: onQuit,
        applyUpdateFn,
        fetchFn,
        arch: "x64",
        platform: "linux",
      });

      const stagedState = await svc.downloadAndInstall();
      expect(stagedState.phase).toBe("ready");
      expect(applyUpdateFn).not.toHaveBeenCalled();
      expect(onQuit).not.toHaveBeenCalled();

      await expect(svc.installReadyUpdate()).rejects.toThrow(/stop the active automation session/i);

      sessionActive = false;
      await svc.installReadyUpdate();
      expect(applyUpdateFn).toHaveBeenCalledTimes(1);
      expect(onQuit).toHaveBeenCalledTimes(1);
    });
  });

  it("deduplicates concurrent downloadAndInstall calls even when pendingRelease is not yet fetched", async () => {
    await withTempDir("cupibot-upd-concurrent-", async (dir) => {
      const payload = makeElfPayload("CONCURRENT_1.3.0");
      const hash = sha256Hex(payload);
      const assetUrl =
        "https://github.com/JustShinobi/cupibot/releases/download/v1.3.0/CupiBot-1.3.0-linux-x64.AppImage";

      let assetDownloadCount = 0;
      const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/releases/latest")) {
          await new Promise((r) => setTimeout(r, 15));
          return new Response(
            JSON.stringify({
              tag_name: "v1.3.0",
              html_url: "https://github.com/JustShinobi/cupibot/releases/tag/v1.3.0",
              assets: [
                {
                  name: "CupiBot-1.3.0-linux-x64.AppImage",
                  browser_download_url: assetUrl,
                  size: payload.length,
                  digest: `sha256:${hash}`,
                },
              ],
            }),
            { status: 200 },
          );
        }
        assetDownloadCount += 1;
        return makeBinaryResponse(payload, "https://release-assets.githubusercontent.com/ok");
      }) as unknown as typeof fetch;

      const applyUpdateFn = vi.fn(async (opts) => {
        opts.onQuitForRelaunch();
      });

      const svc = new UpdateService({
        currentVersion: "1.2.0",
        stagingDir: path.join(dir, "staging"),
        detectTarget: () => ({
          kind: "linux-appimage",
          targetPath: path.join(dir, "CupiBot.AppImage"),
          canSelfInstall: true,
          unsupportedReason: null,
        }),
        isSessionRunning: () => false,
        onStateChange: () => undefined,
        onQuitForRelaunch: vi.fn(),
        applyUpdateFn,
        fetchFn,
        arch: "x64",
        platform: "linux",
      });

      await Promise.all([svc.downloadAndInstall(), svc.downloadAndInstall()]);
      expect(assetDownloadCount).toBe(1);
      expect(applyUpdateFn).toHaveBeenCalledTimes(1);
    });
  });

  it("re-verifies staged SHA-256 in installReadyUpdate (TOCTOU protection) and aborts oversized streams", async () => {
    await withTempDir("cupibot-upd-toctou-", async (dir) => {
      const payload = makeElfPayload("TOCTOU_CLEAN_1.3.0");
      const hash = sha256Hex(payload);
      const assetUrl =
        "https://github.com/JustShinobi/cupibot/releases/download/v1.3.0/CupiBot-1.3.0-linux-x64.AppImage";

      let sessionActive = true;
      let sendOversized = false;
      const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/releases/latest")) {
          return new Response(
            JSON.stringify({
              tag_name: "v1.3.0",
              html_url: "https://github.com/JustShinobi/cupibot/releases/tag/v1.3.0",
              assets: [
                {
                  name: "CupiBot-1.3.0-linux-x64.AppImage",
                  browser_download_url: assetUrl,
                  size: payload.length,
                  digest: `sha256:${hash}`,
                },
              ],
            }),
            { status: 200 },
          );
        }
        const bodyBuf = sendOversized ? Buffer.concat([payload, Buffer.alloc(64, 9)]) : payload;
        return makeBinaryResponse(bodyBuf, "https://release-assets.githubusercontent.com/ok");
      }) as unknown as typeof fetch;

      const applyUpdateFn = vi.fn();
      const stagingDir = path.join(dir, "staging");
      const svc = new UpdateService({
        currentVersion: "1.2.0",
        stagingDir,
        detectTarget: () => ({
          kind: "linux-appimage",
          targetPath: path.join(dir, "CupiBot.AppImage"),
          canSelfInstall: true,
          unsupportedReason: null,
        }),
        isSessionRunning: () => sessionActive,
        onStateChange: () => undefined,
        onQuitForRelaunch: vi.fn(),
        applyUpdateFn,
        fetchFn,
        arch: "x64",
        platform: "linux",
      });

      await svc.downloadAndInstall();
      expect(svc.getState().phase).toBe("ready");

      // Tamper with staged file on disk while session was running
      const stagedPath = path.join(stagingDir, "v1.3.0", "CupiBot-1.3.0-linux-x64.AppImage");
      await writeFile(stagedPath, makeElfPayload("DISK_TAMPERED_AFTER_VERIFY"));

      sessionActive = false;
      await expect(svc.installReadyUpdate()).rejects.toThrow(/staged update sha-256 integrity check failed/i);
      expect(applyUpdateFn).not.toHaveBeenCalled();

      // Oversized stream must abort immediately in Transform
      sendOversized = true;
      await expect(svc.downloadAndInstall()).rejects.toThrow(/exceeded declared size limit/i);
      expect(applyUpdateFn).not.toHaveBeenCalled();
    });
  });
});
