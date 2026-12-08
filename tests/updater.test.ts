import { EventEmitter } from "node:events";
import { chmod, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { isReservedRuntimeEnvKey } from "../src/config/env.js";
import {
  compareSemver,
  detectUpdateTarget,
  isNewerVersion,
  isTrustedGitHubUrl,
  normalizeSemverTag,
  parseSha256Sums,
  resolveExpectedSha256,
  resolveUpdateRepoSlug,
  selectReleaseAssetForTarget,
  type GitHubReleaseAssetPayload,
} from "../desktop/shared/updater.js";
import {
  applyDownloadedUpdate,
  buildCleanAppImageRelaunchEnv,
  verifyDownloadedBinarySignature,
  type SpawnProcessFn,
} from "../desktop/main/services/update-installer.js";
import { withTempDir } from "./helpers/temp-dir.js";

function createFakeSpawn(options: { failWith?: Error } = {}) {
  const calls: Array<{ command: string; args: readonly string[]; options: unknown }> = [];
  const spawnFn: SpawnProcessFn = (command, args, spawnOptions) => {
    calls.push({ command, args, options: spawnOptions });
    const emitter = new EventEmitter() as EventEmitter & { unref: () => void };
    emitter.unref = vi.fn();
    queueMicrotask(() => {
      if (options.failWith) {
        emitter.emit("error", options.failWith);
      } else {
        emitter.emit("spawn");
      }
    });
    return emitter;
  };
  return { spawnFn, calls };
}

function makeElfHeader(arch: "x64" | "arm64", label = "ELF_PAYLOAD"): Buffer {
  const header = Buffer.alloc(64, 0);
  header[0] = 0x7f;
  header[1] = 0x45;
  header[2] = 0x4c;
  header[3] = 0x46;
  header.writeUInt16LE(arch === "arm64" ? 0x00b7 : 0x003e, 18);
  return Buffer.concat([header, Buffer.from(label.padEnd(64, "_"), "utf8")]);
}

describe("SemVer & GitHub security helpers", () => {
  it("normalizes and compares SemVer tags including prereleases", () => {
    expect(normalizeSemverTag("v1.2.0")).toBe("1.2.0");
    expect(normalizeSemverTag("1.3.0-rc.1+build.9")).toBe("1.3.0-rc.1");
    expect(normalizeSemverTag("not-a-semver")).toBeNull();

    expect(compareSemver("1.2.0", "v1.2.0")).toBe(0);
    expect(isNewerVersion("1.2.0", "v1.2.1")).toBe(true);
    expect(isNewerVersion("1.2.0", "v1.2.0")).toBe(false);
    expect(isNewerVersion("1.2.0", "v1.1.9")).toBe(false);
    expect(isNewerVersion("1.3.0-rc.1", "1.3.0")).toBe(true);
    expect(isNewerVersion("1.3.0", "1.3.0-rc.2")).toBe(false);
  });

  it("validates repository slugs and enforces HTTPS GitHub host allowlist", () => {
    expect(resolveUpdateRepoSlug()).toBe("JustShinobi/cupibot");
    expect(resolveUpdateRepoSlug("JustShinobi/cupibot")).toBe("JustShinobi/cupibot");
    expect(() => resolveUpdateRepoSlug("../evil/repo")).toThrow(/invalid github repository slug/i);
    expect(() => resolveUpdateRepoSlug("https://evil.com/a/b")).toThrow(/invalid github repository slug/i);

    expect(isTrustedGitHubUrl("https://github.com/JustShinobi/cupibot/releases/download/v1.3.0/app.exe")).toBe(true);
    expect(isTrustedGitHubUrl("https://release-assets.githubusercontent.com/asset/123")).toBe(true);
    expect(isTrustedGitHubUrl("http://github.com/JustShinobi/cupibot/releases/download/v1.3.0/app.exe")).toBe(false);
    expect(isTrustedGitHubUrl("https://github.com.evil.example/app.exe")).toBe(false);
    expect(isTrustedGitHubUrl("file:///etc/passwd")).toBe(false);

    expect(isReservedRuntimeEnvKey("CUPIBOT_UPDATE_REPO")).toBe(true);
    expect(isReservedRuntimeEnvKey("appimage")).toBe(true);
    expect(isReservedRuntimeEnvKey("PORTABLE_EXECUTABLE_FILE")).toBe(true);
    expect(isReservedRuntimeEnvKey("NODE_OPTIONS")).toBe(true);
    expect(isReservedRuntimeEnvKey("LD_PRELOAD")).toBe(true);
    expect(isReservedRuntimeEnvKey("GEMINI_API_KEY")).toBe(false);
  });
});

describe("detectUpdateTarget & selectReleaseAssetForTarget", () => {
  const sampleAssets: GitHubReleaseAssetPayload[] = [
    {
      name: "CupiBot-1.3.0-linux-x64.AppImage",
      browser_download_url: "https://github.com/JustShinobi/cupibot/releases/download/v1.3.0/CupiBot-1.3.0-linux-x64.AppImage",
      size: 146_000_000,
    },
    {
      name: "CupiBot-1.3.0-win-portable-x64.exe",
      browser_download_url: "https://github.com/JustShinobi/cupibot/releases/download/v1.3.0/CupiBot-1.3.0-win-portable-x64.exe",
      size: 104_000_000,
    },
    {
      name: "CupiBot-1.3.0-win-x64.exe",
      browser_download_url: "https://github.com/JustShinobi/cupibot/releases/download/v1.3.0/CupiBot-1.3.0-win-x64.exe",
      size: 105_000_000,
    },
    {
      name: "CupiBot-1.3.0-mac-arm64.dmg",
      browser_download_url: "https://github.com/JustShinobi/cupibot/releases/download/v1.3.0/CupiBot-1.3.0-mac-arm64.dmg",
      size: 139_000_000,
    },
    {
      name: "CupiBot-1.3.0-mac-x64.dmg",
      browser_download_url: "https://github.com/JustShinobi/cupibot/releases/download/v1.3.0/CupiBot-1.3.0-mac-x64.dmg",
      size: 141_000_000,
    },
    {
      name: "SHA256SUMS.txt",
      browser_download_url: "https://github.com/JustShinobi/cupibot/releases/download/v1.3.0/SHA256SUMS.txt",
      size: 256,
    },
  ];

  it("distinguishes Linux AppImage, Windows Portable, Windows NSIS, macOS App, and Dev targets", () => {
    expect(
      detectUpdateTarget({ isPackaged: false, platform: "linux", execPath: "/usr/bin/electron" }),
    ).toEqual({ kind: "dev", targetPath: null, canSelfInstall: false, unsupportedReason: "dev-mode" });

    expect(
      detectUpdateTarget({
        isPackaged: true,
        platform: "linux",
        execPath: "/tmp/.mount_Cupi/cupibot",
        appImagePath: "/home/user/Apps/CupiBot.AppImage",
      }),
    ).toEqual({
      kind: "linux-appimage",
      targetPath: "/home/user/Apps/CupiBot.AppImage",
      canSelfInstall: true,
      unsupportedReason: null,
    });

    expect(
      detectUpdateTarget({
        isPackaged: true,
        platform: "win32",
        execPath: "C:\\Temp\\app\\CupiBot.exe",
        portableExePath: "D:\\Portable\\CupiBot-1.2.0-win-portable.exe",
      }).kind,
    ).toBe("win-portable");

    expect(
      detectUpdateTarget({
        isPackaged: true,
        platform: "win32",
        execPath: "C:\\Users\\Me\\AppData\\Local\\Programs\\cupibot\\CupiBot.exe",
      }).kind,
    ).toBe("win-nsis");

    expect(
      detectUpdateTarget({
        isPackaged: true,
        platform: "darwin",
        execPath: "/Applications/CupiBot.app/Contents/MacOS/CupiBot",
      }),
    ).toEqual({
      kind: "mac-app",
      targetPath: "/Applications/CupiBot.app",
      canSelfInstall: true,
      unsupportedReason: null,
    });

    expect(
      detectUpdateTarget({
        isPackaged: true,
        platform: "darwin",
        execPath: "/Volumes/CupiBot 1.2.0/CupiBot.app/Contents/MacOS/CupiBot",
      }).unsupportedReason,
    ).toBe("read-only-volume");

    expect(
      detectUpdateTarget({
        isPackaged: true,
        platform: "darwin",
        execPath: "/private/var/folders/ab/cd/T/AppTranslocation/UUID-1/d/CupiBot.app/Contents/MacOS/CupiBot",
      }).unsupportedReason,
    ).toBe("read-only-volume");
  });

  it("enforces fail-closed architecture matching without confusing win-portable and win-nsis", () => {
    expect(selectReleaseAssetForTarget(sampleAssets, "linux-appimage", "x64")?.name)
      .toBe("CupiBot-1.3.0-linux-x64.AppImage");
    expect(selectReleaseAssetForTarget(sampleAssets, "linux-appimage", "arm64")).toBeNull();
    expect(selectReleaseAssetForTarget(sampleAssets, "win-portable", "x64")?.name)
      .toBe("CupiBot-1.3.0-win-portable-x64.exe");
    expect(selectReleaseAssetForTarget(sampleAssets, "win-nsis", "x64")?.name)
      .toBe("CupiBot-1.3.0-win-x64.exe");
    expect(selectReleaseAssetForTarget(sampleAssets, "mac-app", "arm64")?.name)
      .toBe("CupiBot-1.3.0-mac-arm64.dmg");
    expect(selectReleaseAssetForTarget(sampleAssets, "mac-app", "x64")?.name)
      .toBe("CupiBot-1.3.0-mac-x64.dmg");

    const untaggedAsset: GitHubReleaseAssetPayload[] = [
      {
        name: "CupiBot-1.3.0-mac.dmg",
        browser_download_url: "https://github.com/JustShinobi/cupibot/releases/download/v1.3.0/CupiBot-1.3.0-mac.dmg",
        size: 139_000_000,
      },
    ];
    expect(selectReleaseAssetForTarget(untaggedAsset, "mac-app", "x64")).toBeNull();
  });

  it("parses SHA256SUMS.txt and cross-checks against GitHub asset digest", () => {
    const hashA = "65be446d1df72f7c451a36cc9f518d8609af0b523480a6a3537822f068565362";
    const hashB = "b1b16a32d8f5fdf664034cabff8d36bd0806d077d701885f49c61536e5823f55";
    const sums = `${hashA}  CupiBot-1.3.0-linux-x64.AppImage\n${hashB} *./CupiBot-1.3.0-win-portable-x64.exe\n`;

    const parsed = parseSha256Sums(sums);
    expect(parsed.get("CupiBot-1.3.0-linux-x64.AppImage")).toBe(hashA);
    expect(parsed.get("CupiBot-1.3.0-win-portable-x64.exe")).toBe(hashB);

    const assetWithMatchingDigest: GitHubReleaseAssetPayload = {
      ...sampleAssets[0],
      digest: `sha256:${hashA}`,
    };
    expect(resolveExpectedSha256(assetWithMatchingDigest, sums)).toBe(hashA);

    const assetWithConflictingDigest: GitHubReleaseAssetPayload = {
      ...sampleAssets[0],
      digest: `sha256:${hashB}`,
    };
    expect(() => resolveExpectedSha256(assetWithConflictingDigest, sums)).toThrow(/mismatch/i);
  });
});

describe("update-installer binary verification, atomic swap, and relaunch helpers", () => {
  it("strips ephemeral FUSE env vars and APPDIR-prefixed segments from PATH/LD_LIBRARY_PATH", () => {
    const clean = buildCleanAppImageRelaunchEnv({
      PATH: "/tmp/.mount_Cupixyz/usr/bin:/usr/local/bin:/usr/bin",
      LD_LIBRARY_PATH: "/tmp/.mount_Cupixyz/usr/lib:/tmp/.mount_Cupixyz/lib",
      XDG_DATA_DIRS: "/tmp/.mount_Cupixyz/usr/share:/usr/share",
      HOME: "/home/user",
      APPIMAGE: "/old/CupiBot.AppImage",
      APPDIR: "/tmp/.mount_Cupixyz",
      ARGV0: "./CupiBot.AppImage",
      OWD: "/home/user",
    });

    expect(clean.PATH).toBe("/usr/local/bin:/usr/bin");
    expect(clean.LD_LIBRARY_PATH).toBeUndefined();
    expect(clean.XDG_DATA_DIRS).toBe("/usr/share");
    expect(clean.HOME).toBe("/home/user");
    expect(clean.APPIMAGE).toBeUndefined();
    expect(clean.APPDIR).toBeUndefined();
    expect(clean.ARGV0).toBeUndefined();
    expect(clean.OWD).toBeUndefined();
  });

  it("verifies ELF machine architecture + PE headers and rejects mismatched/corrupted downloads", async () => {
    await withTempDir("cupibot-sig-", async (dir) => {
      const validElfX64 = path.join(dir, "valid-x64.AppImage");
      await writeFile(validElfX64, makeElfHeader("x64"));
      await expect(
        verifyDownloadedBinarySignature(validElfX64, "CupiBot-1.3.0-linux-x64.AppImage", "linux-appimage", "x64"),
      ).resolves.toBeUndefined();

      await expect(
        verifyDownloadedBinarySignature(validElfX64, "CupiBot-1.3.0-linux-x64.AppImage", "linux-appimage", "arm64"),
      ).rejects.toThrow(/elf architecture mismatch/i);

      const validPe = path.join(dir, "valid.exe");
      await writeFile(validPe, Buffer.concat([Buffer.from("MZ"), Buffer.alloc(120, 0)]));
      await expect(
        verifyDownloadedBinarySignature(validPe, "CupiBot-1.3.0-win-portable-x64.exe", "win-portable", "x64"),
      ).resolves.toBeUndefined();

      const htmlError = path.join(dir, "corrupt.AppImage");
      await writeFile(htmlError, Buffer.from("<html><body>502 Bad Gateway from proxy</body></html>".padEnd(100)));
      await expect(
        verifyDownloadedBinarySignature(htmlError, "CupiBot-1.3.0-linux-x64.AppImage", "linux-appimage", "x64"),
      ).rejects.toThrow(/invalid elf\/appimage header/i);
    });
  });

  it("atomically replaces Linux AppImage in-place with 0755 permissions and spawns detached relauncher", async () => {
    await withTempDir("cupibot-linux-swap-", async (dir) => {
      const targetAppImage = path.join(dir, "CupiBot.AppImage");
      const downloaded = path.join(dir, "staged.AppImage");
      const oldBytes = makeElfHeader("x64", "OLD");
      const newBytes = makeElfHeader("x64", "NEW");

      await writeFile(targetAppImage, oldBytes);
      await chmod(targetAppImage, 0o755);
      await writeFile(downloaded, newBytes);

      const { spawnFn, calls } = createFakeSpawn();
      const onQuit = vi.fn();

      await applyDownloadedUpdate({
        downloadedFilePath: downloaded,
        assetName: "CupiBot-1.3.0-linux-x64.AppImage",
        target: {
          kind: "linux-appimage",
          targetPath: targetAppImage,
          canSelfInstall: true,
          unsupportedReason: null,
        },
        stagingRootDir: dir,
        expectedArch: "x64",
        onQuitForRelaunch: onQuit,
        pid: 4242,
        baseEnv: { PATH: "/tmp/.mount_old/usr/bin:/usr/bin", APPIMAGE: targetAppImage, APPDIR: "/tmp/.mount_old" },
        spawnFn,
      });

      const finalContent = await readFile(targetAppImage);
      expect(finalContent.equals(newBytes)).toBe(true);
      const info = await stat(targetAppImage);
      expect(info.mode & 0o111).not.toBe(0);

      expect(calls).toHaveLength(1);
      expect(calls[0]?.command).toBe("sh");
      const spawnEnv = (calls[0]?.options as { env: NodeJS.ProcessEnv }).env;
      expect(spawnEnv.CUPIBOT_WAIT_PID).toBe("4242");
      expect(spawnEnv.CUPIBOT_REL_TARGET).toBe(targetAppImage);
      expect(spawnEnv.APPDIR).toBeUndefined();
      expect(spawnEnv.PATH).toBe("/usr/bin");
      expect(onQuit).toHaveBeenCalledTimes(1);
    });
  });

  it("stages Windows Portable exe safely and cleans up staged tmp while preserving download on spawn failure", async () => {
    await withTempDir("cupibot-win-portable-", async (dir) => {
      const portableTarget = path.join(dir, "CupiBot [Portable] $1.exe");
      const downloaded = path.join(dir, "downloaded-portable.exe");
      const peBytes = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(62, 0), Buffer.from("WIN_NEW".padEnd(64))]);

      await writeFile(portableTarget, Buffer.concat([Buffer.from("MZ"), Buffer.alloc(120, 0)]));
      await writeFile(downloaded, peBytes);

      const failSpawn = createFakeSpawn({ failWith: new Error("ENOENT") });
      await expect(
        applyDownloadedUpdate({
          downloadedFilePath: downloaded,
          assetName: "CupiBot-1.3.0-win-portable-x64.exe",
          target: {
            kind: "win-portable",
            targetPath: portableTarget,
            canSelfInstall: true,
            unsupportedReason: null,
          },
          stagingRootDir: dir,
          expectedArch: "x64",
          onQuitForRelaunch: vi.fn(),
          pid: 7777,
          spawnFn: failSpawn.spawnFn,
        }),
      ).rejects.toThrow(/failed to launch update helper/i);

      expect((await stat(downloaded)).isFile()).toBe(true);
      const remainingTmp = (await readdir(dir)).filter((f) => f.includes(".update-7777.tmp"));
      expect(remainingTmp).toHaveLength(0);

      const { spawnFn, calls } = createFakeSpawn();
      const onQuit = vi.fn();
      await applyDownloadedUpdate({
        downloadedFilePath: downloaded,
        assetName: "CupiBot-1.3.0-win-portable-x64.exe",
        target: {
          kind: "win-portable",
          targetPath: portableTarget,
          canSelfInstall: true,
          unsupportedReason: null,
        },
        stagingRootDir: dir,
        expectedArch: "x64",
        onQuitForRelaunch: onQuit,
        pid: 7777,
        spawnFn,
      });

      expect(calls).toHaveLength(1);
      expect(calls[0]?.command).toBe("powershell.exe");
      const spawnEnv = (calls[0]?.options as { env: NodeJS.ProcessEnv }).env;
      expect(spawnEnv.CUPIBOT_UPDATE_DST).toBe(portableTarget);
      const stagedContent = await readFile(String(spawnEnv.CUPIBOT_UPDATE_SRC));
      expect(stagedContent.equals(peBytes)).toBe(true);
      expect(onQuit).toHaveBeenCalledTimes(1);
    });
  });

  it("extracts macOS .dmg / .zip bundles via ditto/hdiutil, spawns swap helper, and cleans stageDir on failure", async () => {
    await withTempDir("cupibot-mac-app-", async (dir) => {
      const appsDir = path.join(dir, "Applications");
      const targetApp = path.join(appsDir, "CupiBot.app");
      await mkdir(targetApp, { recursive: true });

      const dmgFile = path.join(dir, "CupiBot-1.3.0-mac-arm64.dmg");
      await writeFile(dmgFile, Buffer.alloc(2048, 0xaa));

      const helperCommands: Array<{ cmd: string; args: readonly string[] }> = [];
      const runCommandFn = vi.fn(async (cmd: string, args: readonly string[]) => {
        helperCommands.push({ cmd, args });
        if (cmd === "hdiutil" && args[0] === "attach") {
          const mountIdx = args.indexOf("-mountpoint");
          const mountDir = args[mountIdx + 1] ?? "";
          await mkdir(path.join(mountDir, "CupiBot.app"), { recursive: true });
        } else if (cmd === "ditto" && args.length === 2) {
          await mkdir(args[1] ?? "", { recursive: true });
        }
      });

      const failSpawn = createFakeSpawn({ failWith: new Error("EACCES") });
      await expect(
        applyDownloadedUpdate({
          downloadedFilePath: dmgFile,
          assetName: "CupiBot-1.3.0-mac-arm64.dmg",
          target: {
            kind: "mac-app",
            targetPath: targetApp,
            canSelfInstall: true,
            unsupportedReason: null,
          },
          stagingRootDir: dir,
          expectedArch: "arm64",
          onQuitForRelaunch: vi.fn(),
          pid: 8888,
          spawnFn: failSpawn.spawnFn,
          runCommandFn,
        }),
      ).rejects.toThrow(/failed to launch update helper/i);

      expect((await stat(dmgFile)).isFile()).toBe(true);
      expect((await readdir(appsDir)).filter((name) => name.startsWith(".cupibot-update-8888-"))).toHaveLength(0);

      const okSpawn = createFakeSpawn();
      const onQuit = vi.fn();
      await applyDownloadedUpdate({
        downloadedFilePath: dmgFile,
        assetName: "CupiBot-1.3.0-mac-arm64.dmg",
        target: {
          kind: "mac-app",
          targetPath: targetApp,
          canSelfInstall: true,
          unsupportedReason: null,
        },
        stagingRootDir: dir,
        expectedArch: "arm64",
        onQuitForRelaunch: onQuit,
        pid: 8888,
        spawnFn: okSpawn.spawnFn,
        runCommandFn,
      });

      expect(helperCommands.some((c) => c.cmd === "hdiutil" && c.args[0] === "attach")).toBe(true);
      expect(helperCommands.some((c) => c.cmd === "hdiutil" && c.args[0] === "detach")).toBe(true);
      expect(helperCommands.some((c) => c.cmd === "xattr")).toBe(true);
      const spawnEnv = (okSpawn.calls[0]?.options as { env: NodeJS.ProcessEnv }).env;
      expect(spawnEnv.CUPIBOT_UPDATE_DST).toBe(targetApp);
      expect(String(spawnEnv.CUPIBOT_UPDATE_SRC)).toContain("CupiBot.app");
      expect(onQuit).toHaveBeenCalledTimes(1);
    });
  });

  it("launches NSIS installer with --updated --force-run /S and aborts quit if helper fails to spawn", async () => {
    await withTempDir("cupibot-win-nsis-", async (dir) => {
      const installer = path.join(dir, "CupiBot-1.3.0-win.exe");
      await writeFile(installer, Buffer.concat([Buffer.from("MZ"), Buffer.alloc(80, 3)]));

      const okSpawn = createFakeSpawn();
      const onQuitOk = vi.fn();
      await applyDownloadedUpdate({
        downloadedFilePath: installer,
        assetName: "CupiBot-1.3.0-win.exe",
        target: {
          kind: "win-nsis",
          targetPath: "C:\\Program Files\\CupiBot\\CupiBot.exe",
          canSelfInstall: true,
          unsupportedReason: null,
        },
        stagingRootDir: dir,
        onQuitForRelaunch: onQuitOk,
        spawnFn: okSpawn.spawnFn,
      });
      expect(okSpawn.calls[0]?.args).toEqual(["--updated", "--force-run", "/S"]);
      expect(onQuitOk).toHaveBeenCalledTimes(1);

      const failSpawn = createFakeSpawn({ failWith: new Error("ENOENT") });
      const onQuitFail = vi.fn();
      await expect(
        applyDownloadedUpdate({
          downloadedFilePath: installer,
          assetName: "CupiBot-1.3.0-win.exe",
          target: {
            kind: "win-nsis",
            targetPath: "C:\\Program Files\\CupiBot\\CupiBot.exe",
            canSelfInstall: true,
            unsupportedReason: null,
          },
          stagingRootDir: dir,
          onQuitForRelaunch: onQuitFail,
          spawnFn: failSpawn.spawnFn,
        }),
      ).rejects.toThrow(/failed to launch update helper/i);
      expect(onQuitFail).not.toHaveBeenCalled();
    });
  });
});
