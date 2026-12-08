import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SELECTORS as TINDER_SELECTORS } from "../src/infrastructure/browser/tinder/selectors.js";
import { CHAT_SELECTORS as TINDER_CHAT_SELECTORS } from "../src/infrastructure/browser/tinder/chat-selectors.js";
import { SELECTORS as BUMBLE_SELECTORS } from "../src/infrastructure/browser/bumble/selectors.js";
import { CHAT_SELECTORS as BUMBLE_CHAT_SELECTORS } from "../src/infrastructure/browser/bumble/chat-selectors.js";

const require = createRequire(import.meta.url);
const playwrightCoreDir = path.dirname(require.resolve("playwright-core/package.json"));
const { parseSelector } = require(
  path.join(playwrightCoreDir, "lib/utils/isomorphic/selectorParser.js"),
) as {
  parseSelector: (selector: string) => unknown;
};

describe("Playwright selector grammar validation", () => {
  it.each([
    ["Tinder SELECTORS", TINDER_SELECTORS],
    ["Tinder CHAT_SELECTORS", TINDER_CHAT_SELECTORS],
    ["Bumble SELECTORS", BUMBLE_SELECTORS],
    ["Bumble CHAT_SELECTORS", BUMBLE_CHAT_SELECTORS],
  ])("parses every selector in %s without InvalidSelectorError", (_group, map) => {
    for (const [key, selector] of Object.entries(map)) {
      expect(
        () => parseSelector(selector),
        `invalid Playwright selector at ${_group}.${key}: ${selector}`,
      ).not.toThrow();
    }
  });
});
