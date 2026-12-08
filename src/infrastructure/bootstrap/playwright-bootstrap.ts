import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);

export function isChromiumInstalled(): boolean {
  try {
    const executablePath = chromium.executablePath();

    return fs.existsSync(executablePath);
  } catch {
    return false;
  }
}

export async function installChromium(): Promise<void> {
  const playwrightRoot = path.dirname(require.resolve("playwright/package.json"));
  const cliPath = path.join(playwrightRoot, "cli.js");

  await runNodeScript(cliPath, ["install", "chromium"]);
}

export function nodeSubprocessEnv(
  baseEnv: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  if (!process.versions.electron) {
    return baseEnv;
  }

  return {
    ...baseEnv,
    ELECTRON_RUN_AS_NODE: "1",
  };
}

function runNodeScript(
  scriptPath: string,
  args: string[],
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      stdio: ["ignore", "pipe", "pipe"],
      env: nodeSubprocessEnv(),
    });

    let lastLine = "";
    const forward = (chunk: Buffer | string) => {
      const lines = chunk
        .toString()
        .split(/[\r\n]+/)
        .map((line) => line.replace(/\x1B\[[0-9;?]*[A-Za-z]/g, "").trim())
        .filter(Boolean);
      for (const line of lines) {
        if (line !== lastLine) {
          lastLine = line;
          console.log(`[Bootstrap] ${line}`);
        }
      }
    };

    child.stdout?.on("data", forward);
    child.stderr?.on("data", forward);

    child.on("error", (error) => {
      reject(new Error(`spawn ${scriptPath}: ${error.message}`));
    });

    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`${path.basename(scriptPath)} ${args.join(" ")} exited with code ${code}`));
    });
  });
}
