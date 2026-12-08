import { chromium, type BrowserContext, type Page } from "playwright";
import type { BrowserManagerPort, Platform } from "../../domain/types.js";
import { resolveUserDataDir } from "../persistence/session-storage.js";

const BASE_WIDTH = 1280;
const BASE_HEIGHT = 800;
const VIEWPORT_JITTER = 20;

export function buildPlatformUserAgent(
  osPlatform: NodeJS.Platform = process.platform,
  chromeMajor = "136",
): string {
  const osToken = osPlatform === "win32"
    ? "Windows NT 10.0; Win64; x64"
    : osPlatform === "darwin"
      ? "Macintosh; Intel Mac OS X 10_15_7"
      : "X11; Linux x86_64";

  return `Mozilla/5.0 (${osToken}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeMajor}.0.0.0 Safari/537.36`;
}

export class BrowserManager implements BrowserManagerPort {
  private context: BrowserContext | null = null;

  constructor(
    private readonly headless: boolean,
    private readonly platform: Platform,
  ) {}

  async launch(): Promise<{ context: BrowserContext; page: Page }> {
    const userDataDir = resolveUserDataDir(this.platform);

    const viewport = {
      width: BASE_WIDTH + Math.floor(Math.random() * VIEWPORT_JITTER * 2) - VIEWPORT_JITTER,
      height: BASE_HEIGHT + Math.floor(Math.random() * VIEWPORT_JITTER * 2) - VIEWPORT_JITTER,
    };

    const context = await chromium.launchPersistentContext(userDataDir, {
      headless: this.headless,
      viewport,
      ...(this.headless ? { userAgent: buildPlatformUserAgent() } : {}),
      args: [
        "--disable-blink-features=AutomationControlled",
        "--no-first-run",
        "--no-default-browser-check",
      ],
      ignoreDefaultArgs: ["--enable-automation"],
    });

    this.context = context;

    const pages = context.pages();
    const page = pages.length > 0 ? pages[0] : await context.newPage();

    await this.applyStealthScripts(page);

    return { context, page };
  }

  async close(): Promise<void> {
    if (this.context) {
      await this.context.close();
      this.context = null;
    }
  }

  /**
   * Masks automation markers without injecting malformed navigator.plugins arrays.
   */
  private async applyStealthScripts(page: Page): Promise<void> {
    await page.addInitScript(`
      Object.defineProperty(navigator, 'webdriver', { get: () => false });

      const originalQuery = window.navigator.permissions.query.bind(window.navigator.permissions);
      window.navigator.permissions.query = (params) =>
        params.name === 'notifications'
          ? Promise.resolve({ state: Notification.permission })
          : originalQuery(params);
    `);
  }
}
