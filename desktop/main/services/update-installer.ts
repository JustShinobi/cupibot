import { spawn, type ChildProcess, type SpawnOptions } from "node:child_process";
import { constants as fsConstants } from "node:fs";
import {
  access,
  chmod,
  copyFile,
  mkdtemp,
  open,
  readdir,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { DetectedUpdateTarget, UpdateTargetKind } from "../../shared/updater.js";

export type SpawnProcessFn = (
  command: string,
  args: readonly string[],
  options: SpawnOptions,
) => Pick<ChildProcess, "unref" | "on" | "once" | "removeListener">;

export type RunHelperCommandFn = (
  command: string,
  args: readonly string[],
) => Promise<void>;

export interface ApplyDownloadedUpdateOptions {
  downloadedFilePath: string;
  assetName: string;
  target: DetectedUpdateTarget;
  stagingRootDir: string;
  onQuitForRelaunch: () => void;
  expectedArch?: string;
  pid?: number;
  baseEnv?: NodeJS.ProcessEnv;
  spawnFn?: SpawnProcessFn;
  runCommandFn?: RunHelperCommandFn;
}

const APPIMAGE_EPHEMERAL_ENV_KEYS = ["APPIMAGE", "APPDIR", "ARGV0", "OWD"] as const;
const APPIMAGE_PREFIXED_PATH_KEYS = [
  "PATH",
  "LD_LIBRARY_PATH",
  "XDG_DATA_DIRS",
  "GSETTINGS_SCHEMA_DIR",
  "QT_PLUGIN_PATH",
  "PERLLIB",
] as const;

export function buildCleanAppImageRelaunchEnv(
  baseEnv: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const cleaned: NodeJS.ProcessEnv = { ...baseEnv };
  const oldAppDir = baseEnv.APPDIR?.trim().replace(/\/+$/, "");

  for (const key of APPIMAGE_EPHEMERAL_ENV_KEYS) {
    delete cleaned[key];
  }

  if (oldAppDir) {
    for (const pathKey of APPIMAGE_PREFIXED_PATH_KEYS) {
      const current = cleaned[pathKey];
      if (!current) {
        continue;
      }
      const filtered = current
        .split(":")
        .filter((segment) => segment !== oldAppDir && !segment.startsWith(`${oldAppDir}/`))
        .join(":");
      if (filtered.length > 0) {
        cleaned[pathKey] = filtered;
      } else {
        delete cleaned[pathKey];
      }
    }
  }

  return cleaned;
}

const ELF_EM_X86_64 = 0x003e;
const ELF_EM_AARCH64 = 0x00b7;
const PE_MACHINE_I386 = 0x014c;
const PE_MACHINE_AMD64 = 0x8664;
const PE_MACHINE_ARM64 = 0xaa64;

export async function verifyDownloadedBinarySignature(
  filePath: string,
  assetName: string,
  targetKind: UpdateTargetKind,
  expectedArch: string = process.arch,
): Promise<void> {
  const fileInfo = await stat(filePath);
  if (!fileInfo.isFile() || fileInfo.size < 64) {
    throw new Error(`Downloaded update artifact is empty or truncated: ${assetName}`);
  }

  const handle = await open(filePath, "r");
  const header = Buffer.alloc(64);
  let peHeader: Buffer | null = null;
  try {
    const { bytesRead } = await handle.read(header, 0, 64, 0);
    if (bytesRead < 20) {
      throw new Error(`Downloaded update artifact header is unreadable: ${assetName}`);
    }

    const lowerCheck = assetName.toLowerCase();
    if (
      (targetKind === "win-portable" || targetKind === "win-nsis" || lowerCheck.endsWith(".exe"))
      && header[0] === 0x4d
      && header[1] === 0x5a
      && bytesRead >= 64
    ) {
      const peOffset = header.readUInt32LE(0x3c);
      if (peOffset >= 0x40 && peOffset <= 4096 && peOffset + 6 <= fileInfo.size) {
        const buf = Buffer.alloc(6);
        const peRead = await handle.read(buf, 0, 6, peOffset);
        if (peRead.bytesRead === 6) {
          peHeader = buf;
        }
      }
    }
  } finally {
    await handle.close();
  }

  const lower = assetName.toLowerCase();

  if (targetKind === "linux-appimage" || lower.endsWith(".appimage")) {
    if (header[0] !== 0x7f || header[1] !== 0x45 || header[2] !== 0x4c || header[3] !== 0x46) {
      throw new Error(`Invalid ELF/AppImage header in ${assetName}`);
    }
    const machine = header.readUInt16LE(18);
    if (expectedArch === "x64" && machine !== ELF_EM_X86_64) {
      throw new Error(
        `ELF architecture mismatch in ${assetName}: expected x64 (0x3e), got 0x${machine.toString(16)}`,
      );
    }
    if (expectedArch === "arm64" && machine !== ELF_EM_AARCH64) {
      throw new Error(
        `ELF architecture mismatch in ${assetName}: expected arm64 (0xb7), got 0x${machine.toString(16)}`,
      );
    }
    return;
  }

  if (targetKind === "win-portable" || targetKind === "win-nsis" || lower.endsWith(".exe")) {
    if (header[0] !== 0x4d || header[1] !== 0x5a) {
      throw new Error(`Invalid Windows PE (MZ) header in ${assetName}`);
    }
    if (peHeader) {
      if (peHeader[0] !== 0x50 || peHeader[1] !== 0x45 || peHeader[2] !== 0x00 || peHeader[3] !== 0x00) {
        throw new Error(`Invalid Windows PE COFF signature in ${assetName}`);
      }
      const machine = peHeader.readUInt16LE(4);
      if (
        machine !== PE_MACHINE_I386
        && machine !== PE_MACHINE_AMD64
        && machine !== PE_MACHINE_ARM64
      ) {
        throw new Error(`Unsupported Windows PE machine 0x${machine.toString(16)} in ${assetName}`);
      }
      if (expectedArch === "x64" && machine === PE_MACHINE_ARM64) {
        throw new Error(`Windows PE architecture mismatch in ${assetName}: arm64 binary on x64 host`);
      }
    }
    return;
  }

  if (lower.endsWith(".zip")) {
    if (header[0] !== 0x50 || header[1] !== 0x4b || header[2] !== 0x03 || header[3] !== 0x04) {
      throw new Error(`Invalid ZIP archive header in ${assetName}`);
    }
    return;
  }

  if (lower.endsWith(".dmg")) {
    if (fileInfo.size < 1024) {
      throw new Error(`Invalid macOS DMG size in ${assetName}`);
    }
    return;
  }

  throw new Error(`Unsupported update artifact format: ${assetName}`);
}

function defaultRunCommand(command: string, args: readonly string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, [...args], {
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    });
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });
    child.on("error", (error) => {
      reject(new Error(`${command}: ${error.message}`));
    });
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${command} exited with code ${code}${stderr ? `: ${stderr.trim()}` : ""}`));
    });
  });
}

function defaultSpawnProcess(
  command: string,
  args: readonly string[],
  options: SpawnOptions,
): Pick<ChildProcess, "unref" | "on" | "once" | "removeListener"> {
  return spawn(command, [...args], options);
}

async function spawnDetachedVerified(
  spawnFn: SpawnProcessFn,
  command: string,
  args: readonly string[],
  options: SpawnOptions,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawnFn(command, args, {
      ...options,
      detached: true,
      stdio: "ignore",
    });

    const onError = (error: Error) => {
      child.removeListener("spawn", onSpawn);
      reject(new Error(`Failed to launch update helper (${command}): ${error.message}`));
    };

    const onSpawn = () => {
      child.removeListener("error", onError);
      child.unref();
      resolve();
    };

    child.once("error", onError);
    child.once("spawn", onSpawn);
  });
}

async function fsyncFile(filePath: string): Promise<void> {
  const handle = await open(filePath, "r+");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function assertWritableDirectory(dirPath: string): Promise<void> {
  try {
    await access(dirPath, fsConstants.W_OK);
  } catch {
    throw new Error(`No write permission in target directory: ${dirPath}`);
  }
}

export const LINUX_RELAUNCH_SCRIPT = [
  "i=0",
  'while [ "$i" -lt 120 ] && kill -0 "$CUPIBOT_WAIT_PID" 2>/dev/null; do',
  "  sleep 0.25",
  "  i=$((i + 1))",
  "done",
  'if kill -0 "$CUPIBOT_WAIT_PID" 2>/dev/null; then',
  "  exit 1",
  "fi",
  'exec "$CUPIBOT_REL_TARGET" --updated >/dev/null 2>&1',
].join("\n");

export const WINDOWS_PORTABLE_REPLACE_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "$waitPid = [int]$env:CUPIBOT_WAIT_PID",
  "for ($i = 0; $i -lt 120; $i++) {",
  "  if (-not (Get-Process -Id $waitPid -ErrorAction SilentlyContinue)) { break }",
  "  Start-Sleep -Milliseconds 250",
  "}",
  "if (Get-Process -Id $waitPid -ErrorAction SilentlyContinue) {",
  "  Remove-Item -LiteralPath $env:CUPIBOT_UPDATE_SRC -Force -ErrorAction SilentlyContinue",
  "  exit 1",
  "}",
  "$moved = $false",
  "for ($i = 0; $i -lt 120; $i++) {",
  "  try {",
  "    Move-Item -LiteralPath $env:CUPIBOT_UPDATE_SRC -Destination $env:CUPIBOT_UPDATE_DST -Force",
  "    $moved = $true",
  "    break",
  "  } catch {",
  "    Start-Sleep -Milliseconds 300",
  "  }",
  "}",
  "if ($moved) {",
  "  Start-Process -FilePath $env:CUPIBOT_UPDATE_DST -ArgumentList '--updated'",
  "} else {",
  "  Remove-Item -LiteralPath $env:CUPIBOT_UPDATE_SRC -Force -ErrorAction SilentlyContinue",
  "  exit 1",
  "}",
].join("\n");

export const MAC_BUNDLE_SWAP_SCRIPT = [
  "i=0",
  'while [ "$i" -lt 120 ] && kill -0 "$CUPIBOT_WAIT_PID" 2>/dev/null; do',
  "  sleep 0.25",
  "  i=$((i + 1))",
  "done",
  'if kill -0 "$CUPIBOT_WAIT_PID" 2>/dev/null; then',
  '  rm -rf "$CUPIBOT_UPDATE_STAGE_DIR" 2>/dev/null || true',
  "  exit 1",
  "fi",
  'rm -rf "$CUPIBOT_UPDATE_BACKUP" 2>/dev/null || true',
  'if [ -d "$CUPIBOT_UPDATE_DST" ]; then',
  '  mv "$CUPIBOT_UPDATE_DST" "$CUPIBOT_UPDATE_BACKUP" || exit 1',
  "fi",
  'if mv "$CUPIBOT_UPDATE_SRC" "$CUPIBOT_UPDATE_DST"; then',
  '  rm -rf "$CUPIBOT_UPDATE_BACKUP" "$CUPIBOT_UPDATE_STAGE_DIR" 2>/dev/null || true',
  '  open -n "$CUPIBOT_UPDATE_DST" --args --updated >/dev/null 2>&1',
  "else",
  '  if [ -d "$CUPIBOT_UPDATE_BACKUP" ]; then',
  '    mv "$CUPIBOT_UPDATE_BACKUP" "$CUPIBOT_UPDATE_DST" 2>/dev/null || true',
  "  fi",
  '  rm -rf "$CUPIBOT_UPDATE_STAGE_DIR" 2>/dev/null || true',
  "  exit 1",
  "fi",
].join("\n");

async function findExtractedMacAppBundle(dirPath: string): Promise<string> {
  const entries = await readdir(dirPath, { withFileTypes: true });
  const direct = entries.find((entry) => entry.isDirectory() && entry.name.endsWith(".app"));
  if (direct) {
    return path.join(dirPath, direct.name);
  }
  throw new Error(`No .app bundle found inside extracted update archive (${dirPath})`);
}

async function stageMacAppBundle(
  downloadedFilePath: string,
  assetName: string,
  stageDir: string,
  runCommandFn: RunHelperCommandFn,
): Promise<string> {
  const lower = assetName.toLowerCase();
  if (lower.endsWith(".zip")) {
    const unzipDir = path.join(stageDir, "unzipped");
    await runCommandFn("ditto", ["-x", "-k", downloadedFilePath, unzipDir]);
    const foundApp = await findExtractedMacAppBundle(unzipDir);
    await runCommandFn("xattr", ["-cr", foundApp]).catch(() => undefined);
    return foundApp;
  }

  if (lower.endsWith(".dmg")) {
    const mountDir = await mkdtemp(path.join(os.tmpdir(), "cupibot-dmg-"));
    try {
      await runCommandFn("hdiutil", [
        "attach",
        "-nobrowse",
        "-readonly",
        "-noverify",
        "-mountpoint",
        mountDir,
        downloadedFilePath,
      ]);
      const mountedApp = await findExtractedMacAppBundle(mountDir);
      const stagedApp = path.join(stageDir, path.basename(mountedApp));
      await runCommandFn("ditto", [mountedApp, stagedApp]);
      await runCommandFn("xattr", ["-cr", stagedApp]).catch(() => undefined);
      return stagedApp;
    } finally {
      await runCommandFn("hdiutil", ["detach", mountDir, "-force"]).catch(() => undefined);
      await rm(mountDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  throw new Error(`Unsupported macOS update package: ${assetName}`);
}

export async function applyDownloadedUpdate(
  options: ApplyDownloadedUpdateOptions,
): Promise<void> {
  const {
    downloadedFilePath,
    assetName,
    target,
    onQuitForRelaunch,
    expectedArch = process.arch,
    pid = process.pid,
    baseEnv = process.env,
    spawnFn = defaultSpawnProcess,
    runCommandFn = defaultRunCommand,
  } = options;

  if (!target.canSelfInstall) {
    throw new Error(
      `Self-install is not supported for target "${target.kind}" (${target.unsupportedReason ?? "unknown"})`,
    );
  }

  await verifyDownloadedBinarySignature(downloadedFilePath, assetName, target.kind, expectedArch);

  if (target.kind === "linux-appimage") {
    const appImagePath = target.targetPath;
    if (!appImagePath) {
      throw new Error("APPIMAGE path is missing");
    }
    const targetDir = path.dirname(appImagePath);
    await assertWritableDirectory(targetDir);

    const tempTarget = path.join(targetDir, `.${path.basename(appImagePath)}.update-${pid}.tmp`);
    try {
      await copyFile(downloadedFilePath, tempTarget);
      await chmod(tempTarget, 0o755);
      await fsyncFile(tempTarget);
      await rename(tempTarget, appImagePath);
    } catch (error) {
      await rm(tempTarget, { force: true }).catch(() => undefined);
      throw error;
    }

    const cleanEnv = buildCleanAppImageRelaunchEnv(baseEnv);
    await spawnDetachedVerified(spawnFn, "sh", ["-c", LINUX_RELAUNCH_SCRIPT], {
      cwd: targetDir,
      env: {
        ...cleanEnv,
        CUPIBOT_WAIT_PID: String(pid),
        CUPIBOT_REL_TARGET: appImagePath,
      },
    });

    await rm(downloadedFilePath, { force: true }).catch(() => undefined);
    onQuitForRelaunch();
    return;
  }

  if (target.kind === "win-portable") {
    const portablePath = target.targetPath;
    if (!portablePath) {
      throw new Error("PORTABLE_EXECUTABLE_FILE path is missing");
    }
    const targetDir = path.dirname(portablePath);
    await assertWritableDirectory(targetDir);

    const stagedExe = path.join(targetDir, `.${path.basename(portablePath)}.update-${pid}.tmp`);
    try {
      await copyFile(downloadedFilePath, stagedExe);
      await fsyncFile(stagedExe);
      await spawnDetachedVerified(
        spawnFn,
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", WINDOWS_PORTABLE_REPLACE_SCRIPT],
        {
          cwd: targetDir,
          windowsHide: true,
          env: {
            ...baseEnv,
            CUPIBOT_WAIT_PID: String(pid),
            CUPIBOT_UPDATE_SRC: stagedExe,
            CUPIBOT_UPDATE_DST: portablePath,
          },
        },
      );
    } catch (error) {
      await rm(stagedExe, { force: true }).catch(() => undefined);
      throw error;
    }

    await rm(downloadedFilePath, { force: true }).catch(() => undefined);
    onQuitForRelaunch();
    return;
  }

  if (target.kind === "win-nsis") {
    await spawnDetachedVerified(spawnFn, downloadedFilePath, ["--updated", "--force-run", "/S"], {
      cwd: path.dirname(downloadedFilePath),
      windowsHide: false,
      env: { ...baseEnv },
    });

    onQuitForRelaunch();
    return;
  }

  if (target.kind === "mac-app") {
    const bundlePath = target.targetPath;
    if (!bundlePath) {
      throw new Error("macOS .app bundle path is missing");
    }
    const parentDir = path.dirname(bundlePath);
    await assertWritableDirectory(parentDir);

    const stageDir = await mkdtemp(path.join(parentDir, `.cupibot-update-${pid}-`));
    const backupPath = `${bundlePath}.cupibot-bak-${pid}`;
    try {
      const stagedApp = await stageMacAppBundle(downloadedFilePath, assetName, stageDir, runCommandFn);
      await spawnDetachedVerified(spawnFn, "sh", ["-c", MAC_BUNDLE_SWAP_SCRIPT], {
        cwd: parentDir,
        env: {
          ...baseEnv,
          CUPIBOT_WAIT_PID: String(pid),
          CUPIBOT_UPDATE_SRC: stagedApp,
          CUPIBOT_UPDATE_DST: bundlePath,
          CUPIBOT_UPDATE_BACKUP: backupPath,
          CUPIBOT_UPDATE_STAGE_DIR: stageDir,
        },
      });
    } catch (error) {
      await rm(stageDir, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }

    await rm(downloadedFilePath, { force: true }).catch(() => undefined);
    onQuitForRelaunch();
    return;
  }

  throw new Error(`Unsupported update target: ${target.kind}`);
}


